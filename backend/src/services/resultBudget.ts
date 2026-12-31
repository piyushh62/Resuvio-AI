import admin from 'firebase-admin';
import { db } from '../config/firebase.config';
import { CREDIT_LIMITS, effectivePlan, UNLIMITED } from '../models/credit.model';

export class Problem extends Error {
    constructor(readonly status: number, message: string) { super(message); }
}

// Check both before inference and at commit. Include holds from the older analysis routes.
export async function budget(tx: admin.firestore.Transaction, uid: string, feature: 'aiAssist' | 'resumeAnalysis' = 'resumeAnalysis') {
    const ref = db.collection('credits').doc(uid + '_' + feature);
    const plan = effectivePlan((await tx.get(db.collection('users').doc(uid))).data());
    const limit = CREDIT_LIMITS[plan][feature];
    const credit = (await tx.get(ref)).data();
    const now = new Date();
    const reset = !credit?.resetDate || credit.resetDate.toMillis() <= now.getTime();
    const resetDate = reset ? admin.firestore.Timestamp.fromDate(
        new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1))
    ) : credit.resetDate;
    const used = reset ? 0 : credit.used ?? 0;
    const pending = reset ? {} : credit.pending ?? {};
    const held = Object.values(pending).filter(expiry => Number(expiry) > now.getTime()).length;
    if (limit !== UNLIMITED && used + held >= limit) throw new Problem(429, feature === 'aiAssist' ? 'No AI credits available.' : 'No analysis credits available.');
    return { ref, record: { userId: uid, feature, used: used + 1, pending, resetDate, limit, plan } };
}
