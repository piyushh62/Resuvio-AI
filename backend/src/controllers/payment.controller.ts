import { Request as ExpressRequest, Response } from 'express';
import admin from 'firebase-admin';
import crypto from 'crypto';
import { effectivePlan } from '../models/credit.model';

interface CustomRequest extends ExpressRequest {
    user?: admin.auth.DecodedIdToken;
}

const db = admin.firestore();

// Plan prices in paise (Razorpay uses smallest currency unit)
const PLAN_PRICES: Record<string, number> = {
    hustler: 7900,   // ₹79 = 7900 paise
    closer: 17900,   // ₹179 = 17900 paise
};

const PLAN_NAMES: Record<string, string> = {
    hustler: 'Hustler Plan',
    closer: 'Closer Plan',
};

/**
 * POST /api/payments/create-order
 * Creates a Razorpay order for the given plan.
 * Body: { plan: 'hustler' | 'closer' }
 */
export const createOrder = async (req: CustomRequest, res: Response): Promise<void> => {
    const userId = req.user?.uid;
    if (!userId) {
        res.status(401).json({ message: 'Unauthorized' });
        return;
    }

    const { plan } = req.body ?? {};

    if (plan !== 'hustler' && plan !== 'closer') {
        res.status(400).json({ message: 'Invalid plan. Choose from: hustler, closer' });
        return;
    }

    try {
        if (!process.env.RAZORPAY_KEY_ID || !process.env.RAZORPAY_KEY_SECRET) {
            res.status(503).json({ message: 'Payments are not configured' });
            return;
        }
        const Razorpay = (await import('razorpay')).default;

        const razorpay = new Razorpay({
            key_id: process.env.RAZORPAY_KEY_ID || '',
            key_secret: process.env.RAZORPAY_KEY_SECRET || '',
        });

        const options = {
            amount: PLAN_PRICES[plan],
            currency: 'INR',
            receipt: `res_${crypto.randomBytes(16).toString('hex')}`,
            notes: {
                userId,
                plan,
            },
        };

        const order = await razorpay.orders.create(options);

        // Store pending order in Firestore
        await db.collection('payments').doc(order.id).set({
            userId,
            plan,
            orderId: order.id,
            amount: order.amount,
            currency: order.currency,
            status: 'created',
            createdAt: admin.firestore.Timestamp.now(),
        });

        res.status(200).json({
            orderId: order.id,
            amount: order.amount,
            currency: order.currency,
            plan,
            planName: PLAN_NAMES[plan],
            keyId: process.env.RAZORPAY_KEY_ID || '',
        });

    } catch (error: unknown) {
        const msg = error instanceof Error ? error.message : 'Unknown error';
        console.error('[payments]: Error creating order:', msg);
        res.status(500).json({ message: 'Failed to create payment order' });
    }
};

/**
 * POST /api/payments/verify
 * Verifies Razorpay payment signature and activates the plan.
 * Body: { razorpay_order_id, razorpay_payment_id, razorpay_signature }
 */
export const verifyPayment = async (req: CustomRequest, res: Response): Promise<void> => {
    const userId = req.user?.uid;
    if (!userId) {
        res.status(401).json({ message: 'Unauthorized' });
        return;
    }

    const { razorpay_order_id, razorpay_payment_id, razorpay_signature } = req.body ?? {};

    if (typeof razorpay_order_id !== 'string' || !/^order_[a-zA-Z0-9]+$/.test(razorpay_order_id) ||
        typeof razorpay_payment_id !== 'string' || !/^pay_[a-zA-Z0-9]+$/.test(razorpay_payment_id) ||
        typeof razorpay_signature !== 'string' || !/^[a-f0-9]{64}$/.test(razorpay_signature)) {
        res.status(400).json({ message: 'Missing payment verification fields' });
        return;
    }

    try {
        // Verify signature
        const secret = process.env.RAZORPAY_KEY_SECRET || '';
        const keyId = process.env.RAZORPAY_KEY_ID;
        if (!secret || !keyId) {
            res.status(503).json({ message: 'Payments are not configured' });
            return;
        }

        const expectedSignature = crypto
            .createHmac('sha256', secret)
            .update(`${razorpay_order_id}|${razorpay_payment_id}`)
            .digest('hex');

        if (!crypto.timingSafeEqual(Buffer.from(expectedSignature), Buffer.from(razorpay_signature))) {
            res.status(400).json({ message: 'Payment verification failed: invalid signature' });
            return;
        }

        const ref = db.collection('payments').doc(razorpay_order_id);
        // Keep network calls outside Firestore's retryable transaction.
        const existing = (await ref.get()).data();
        if (!existing || existing.userId !== userId) {
            res.status(existing ? 403 : 404).json({ message: 'Order unavailable' });
            return;
        }
        if (existing.status === 'verified' && existing.paymentId === razorpay_payment_id) {
            res.status(200).json({ message: 'Payment already verified', plan: existing.plan });
            return;
        }

        const Razorpay = (await import('razorpay')).default;
        const client = new Razorpay({ key_id: keyId, key_secret: secret });
        const payment = await client.payments.fetch(razorpay_payment_id).catch(() => null);
        if (!payment) {
            res.status(503).json({ message: 'Payment provider unavailable', code: 'VERIFY_RETRY' });
            return;
        }
        if (payment.id !== razorpay_payment_id || payment.order_id !== razorpay_order_id ||
            payment.currency !== 'INR' || Number(payment.amount) !== Number(existing.amount) ||
            Number(payment.amount_refunded ?? 0) !== 0) {
            res.status(409).json({ message: 'Payment details do not match the order' });
            return;
        }
        if (payment.status === 'authorized' || payment.status === 'created') {
            res.status(409).json({ message: 'Waiting for payment capture', code: 'VERIFY_RETRY' });
            return;
        }
        if (payment.status !== 'captured' || !payment.captured) {
            res.status(409).json({ message: 'Payment has not been captured' });
            return;
        }

        const result = await db.runTransaction(async tx => {
            const order = (await tx.get(ref)).data();
            if (!order) return { status: 404, message: 'Order not found' };
            if (order.userId !== userId) return { status: 403, message: 'Order belongs to another user' };
            const { plan } = order;
            if (order.status === 'verified' && order.paymentId === razorpay_payment_id) {
                return { status: 200, message: 'Payment already verified', plan };
            }
            if (order.status !== 'created' || (plan !== 'hustler' && plan !== 'closer') ||
                order.currency !== payment.currency || Number(order.amount) !== Number(payment.amount) ||
                Number(order.amount) !== PLAN_PRICES[plan]) {
                return { status: 409, message: 'Invalid order state' };
            }

            const now = admin.firestore.Timestamp.now();
            const expiry = now.toDate();
            const day = expiry.getUTCDate();
            expiry.setUTCMonth(expiry.getUTCMonth() + 2, 0);
            expiry.setUTCDate(Math.min(day, expiry.getUTCDate()));
            tx.update(ref, { paymentId: razorpay_payment_id, status: 'verified', verifiedAt: now });
            tx.set(db.collection('users').doc(userId), {
                plan, subscribedAt: now, planExpiresAt: admin.firestore.Timestamp.fromDate(expiry),
            }, { merge: true });
            return { status: 200, message: 'Payment verified successfully', plan };
        });
        const { status, ...body } = result;
        res.status(status).json(body);

    } catch (error: unknown) {
        const msg = error instanceof Error ? error.message : 'Unknown error';
        console.error('[payments]: Error verifying payment:', msg);
        res.status(500).json({ message: 'Payment verification failed' });
    }
};

/**
 * GET /api/payments/status
 * Returns the current subscription status for the user.
 */
export const getPaymentStatus = async (req: CustomRequest, res: Response): Promise<void> => {
    const userId = req.user?.uid;
    if (!userId) {
        res.status(401).json({ message: 'Unauthorized' });
        return;
    }

    try {
        const userDoc = await db.collection('users').doc(userId).get();
        const userData = userDoc.data();
        const plan = effectivePlan(userData);

        res.status(200).json({
            plan,
            planName: PLAN_NAMES[plan] || 'Seeker (Free)',
            subscribedAt: userData?.subscribedAt || null,
            expiresAt: userData?.planExpiresAt || null,
        });

    } catch (error: unknown) {
        const msg = error instanceof Error ? error.message : 'Unknown error';
        console.error('[payments]: Error fetching status:', msg);
        res.status(500).json({ message: 'Error fetching payment status' });
    }
};
