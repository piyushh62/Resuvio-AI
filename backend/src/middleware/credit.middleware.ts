import { randomUUID } from 'node:crypto';
import { Request as ExpressRequest, Response, NextFunction } from 'express';
import admin from 'firebase-admin';
import { effectivePlan, CREDIT_LIMITS, FEATURE_LABELS, UNLIMITED } from '../models/credit.model';

interface CustomRequest extends ExpressRequest {
    user?: admin.auth.DecodedIdToken;
    userPlan?: string;
}

// A crashed worker must not hold a monthly credit indefinitely.
const HOLD_MS = 15 * 60 * 1000;

export const checkCredits = (feature: 'resumeAnalysis' | 'jobMatch' | 'coverLetter' | 'aiAssist' | 'pdfDownload') => {
    return async (req: CustomRequest, res: Response, next: NextFunction): Promise<void> => {
        const userId = req.user?.uid;
        if (!userId) {
            res.status(401).json({ message: 'Unauthorized' });
            return;
        }

        try {
            const db = admin.firestore();
            const creditRef = db.collection('credits').doc(`${userId}_${feature}`);
            const reservation = randomUUID();
            const result = await db.runTransaction(async tx => {
                const user = await tx.get(db.collection('users').doc(userId));
                const plan = effectivePlan(user.data());
                const limit = CREDIT_LIMITS[plan][feature];
                const credit = (await tx.get(creditRef)).data();
                const now = new Date();
                const reset = !credit?.resetDate || credit.resetDate.toMillis() <= now.getTime();
                const used = reset ? 0 : credit.used;
                const pending: Record<string, number> = reset ? {} : credit.pending ?? {};
                for (const id of Object.keys(pending)) {
                    if (pending[id] <= now.getTime()) delete pending[id];
                }
                const held = Object.keys(pending).length;
                if (limit !== UNLIMITED && used + held >= limit) {
                    return { plan, limit, used, held, allowed: false as const };
                }
                const resetDate = reset
                    ? admin.firestore.Timestamp.fromDate(new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1)))
                    : credit.resetDate;
                pending[reservation] = now.getTime() + HOLD_MS;
                const record = { userId, feature, used, limit, plan, resetDate, pending };
                // Replace the whole pending field so expired entries are actually removed.
                tx.set(creditRef, record, { mergeFields: Object.keys(record) });
                return { plan, allowed: true as const };
            });
            if (!result.allowed) {
                res.status(429).json({
                    message: result.used >= result.limit
                        ? `Monthly limit reached for ${FEATURE_LABELS[feature]}. Upgrade your plan or try next month.`
                        : 'Your remaining credits are in use. Retry when the current request finishes.',
                    feature, used: result.used, pending: result.held, limit: result.limit,
                    plan: result.plan, upgradeUrl: '/pricing',
                });
                return;
            }

            let settled = false;
            const settle = (success: boolean) => {
                if (settled) return;
                settled = true;
                void db.runTransaction(async tx => {
                    const credit = (await tx.get(creditRef)).data();
                    // A new month or an earlier settlement may have removed this reservation.
                    if (!credit?.pending?.[reservation]) return;
                    const pending = { ...credit.pending };
                    delete pending[reservation];
                    tx.update(creditRef, { pending, used: credit.used + (success ? 1 : 0) });
                }).catch(error => console.error('[credits]: Failed to settle reservation', error));
            };
            if (res.destroyed) {
                settle(false);
                return;
            }
            res.once('finish', () => settle(res.statusCode >= 200 && res.statusCode < 300));
            res.once('close', () => settle(false));
            req.userPlan = result.plan;
            next();
        } catch (error: unknown) {
            const msg = error instanceof Error ? error.message : 'Unknown error';
            console.error('[credits]: Error checking credits:', msg);
            res.status(500).json({ message: 'Error checking credits' });
        }
    };
};
