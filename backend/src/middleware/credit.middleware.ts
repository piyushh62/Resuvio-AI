import { Request as ExpressRequest, Response, NextFunction } from 'express';
import admin from 'firebase-admin';
import { effectivePlan, CREDIT_LIMITS } from '../models/credit.model';

interface CustomRequest extends ExpressRequest {
    user?: admin.auth.DecodedIdToken;
    userPlan?: string;
}

const db = admin.firestore();

/**
 * Middleware to check if a user has enough credits for a specific feature.
 * Usage: checkCredits('resumeAnalysis')
 * If credits are exhausted, returns 429 with upgrade prompt.
 */
export const checkCredits = (feature: string) => {
    return async (req: CustomRequest, res: Response, next: NextFunction): Promise<void> => {
        const userId = req.user?.uid;
        if (!userId) {
            res.status(401).json({ message: 'Unauthorized' });
            return;
        }

        try {
            const creditRef = db.collection('credits').doc(`${userId}_${feature}`);
            const result = await db.runTransaction(async tx => {
                const user = await tx.get(db.collection('users').doc(userId));
                const plan = effectivePlan(user.data());
                const limit = CREDIT_LIMITS[plan][feature];
                if (limit === undefined) throw new Error('Unknown credit feature');
                const credit = (await tx.get(creditRef)).data();
                const now = new Date();
                const reset = !credit?.resetDate || credit.resetDate.toMillis() <= now.getTime();
                const used = reset ? 0 : credit.used;
                if (used >= limit) return { plan, limit, used, allowed: false };
                const resetDate = reset
                    ? admin.firestore.Timestamp.fromDate(new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1)))
                    : credit.resetDate;
                tx.set(creditRef, { userId, feature, used: used + 1, limit, plan, resetDate }, { merge: true });
                return { plan, allowed: true };
            });
            if (!result.allowed) {
                res.status(429).json({
                    message: 'Monthly limit reached for this feature.',
                    feature, used: result.used, limit: result.limit, plan: result.plan, upgradeUrl: '/pricing',
                });
                return;
            }
            req.userPlan = result.plan;
            next();
        } catch (error: unknown) {
            const msg = error instanceof Error ? error.message : 'Unknown error';
            console.error('[credits]: Error checking credits:', msg);
            res.status(500).json({ message: 'Error checking credits' });
        }
    };
};
