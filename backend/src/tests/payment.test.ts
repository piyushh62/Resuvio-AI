import crypto from 'crypto';
import express from 'express';
import request from 'supertest';
import { createOrder, verifyPayment } from '../controllers/payment.controller';
import { effectivePlan } from '../models/credit.model';
import { checkCredits } from '../middleware/credit.middleware';

const mockTx = { get: jest.fn(), set: jest.fn(), update: jest.fn() };
jest.mock('firebase-admin', () => ({
    firestore: Object.assign(() => ({
        collection: (name: string) => ({ doc: (id: string) => name + '/' + id }),
        runTransaction: (fn: (tx: typeof mockTx) => unknown) => fn(mockTx),
    }), { Timestamp: {
        now: () => ({ toDate: () => new Date('2027-01-31T10:00:00Z') }),
        fromDate: (date: Date) => date,
    } }),
}));

const app = express();
app.use(express.json(), (req, _res, next) => {
    Object.assign(req, { user: { uid: 'alice' } });
    next();
});
app.post('/verify', verifyPayment);
app.post('/order', createOrder);
app.post('/match', checkCredits('jobMatch'), (_req, res) => res.sendStatus(204));

const payment = {
    razorpay_order_id: 'order_123',
    razorpay_payment_id: 'pay_123',
    razorpay_signature: crypto.createHmac('sha256', 'test').update('order_123|pay_123').digest('hex'),
};
const order = { userId: 'alice', plan: 'hustler', status: 'created', amount: 7900, currency: 'INR' };
const original = process.env.RAZORPAY_KEY_SECRET;
beforeEach(() => {
    jest.resetAllMocks();
    process.env.RAZORPAY_KEY_SECRET = 'test';
});
afterEach(() => {
    if (original === undefined) delete process.env.RAZORPAY_KEY_SECRET;
    else process.env.RAZORPAY_KEY_SECRET = original;
});

it('requires payment configuration for both endpoints', async () => {
    delete process.env.RAZORPAY_KEY_SECRET;
    await request(app).post('/order').send({ plan: 'closer' }).expect(503);
    await request(app).post('/verify').send(payment).expect(503);
    expect(mockTx.get).not.toHaveBeenCalled();
});

it('rejects unknown plans', async () => {
    await request(app).post('/order').send({ plan: 'constructor' }).expect(400);
});

it('rejects incorrect signatures before reading an order', async () => {
    await request(app).post('/verify').send({ ...payment, razorpay_signature: '0'.repeat(64) }).expect(400);
    expect(mockTx.get).not.toHaveBeenCalled();
});

it.each([
    [{ ...order, userId: 'bob' }, 403],
    [{ ...order, amount: 1 }, 409],
    [{ ...order, status: 'verified', paymentId: 'pay_123' }, 200],
    [undefined, 404],
] as const)('avoids writes for %j', async (data, status) => {
    mockTx.get.mockResolvedValue({ data: () => data });
    await request(app).post('/verify').send(payment).expect(status);
    expect(mockTx.update).not.toHaveBeenCalled();
    expect(mockTx.set).not.toHaveBeenCalled();
});

it('records verification and grants one calendar month in the same transaction', async () => {
    mockTx.get.mockResolvedValue({ data: () => order });
    await request(app).post('/verify').send(payment).expect(200);
    expect(mockTx.update).toHaveBeenCalledWith('payments/order_123', expect.objectContaining({ status: 'verified' }));
    expect(mockTx.set).toHaveBeenCalledWith('users/alice', expect.objectContaining({
        plan: 'hustler', planExpiresAt: new Date('2027-02-28T10:00:00Z'),
    }), { merge: true });
});

it('uses free limits after expiry even when the stored quota is higher', async () => {
    mockTx.get.mockResolvedValueOnce({ data: () => ({ plan: 'closer', planExpiresAt: { toMillis: () => 1 } }) })
        .mockResolvedValueOnce({ data: () => ({ used: 3, limit: 999, resetDate: { toMillis: () => Date.now() + 60000 } }) });
    await request(app).post('/match').expect(429);
    expect(mockTx.set).not.toHaveBeenCalled();
});

it('recognizes an active paid plan', () => {
    expect(effectivePlan({ plan: 'closer', planExpiresAt: { toMillis: () => Date.now() + 60000 } })).toBe('closer');
});
