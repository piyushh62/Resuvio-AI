import express from 'express';
import request from 'supertest';
import { authenticateToken } from '../middleware/auth.middleware';
import { apiLimit } from '../middleware/rateLimit';

const mockVerify = jest.fn();
jest.mock('firebase-admin', () => ({ auth: () => ({ verifyIdToken: mockVerify }) }));

const app = express();
app.get('/protected', apiLimit, authenticateToken, (_req, res) => { res.sendStatus(204); });

it.each([
    [new Error('private diagnostic'), 'Token verification failed'],
    ['unexpected rejection', 'Token verification failed'],
    [Object.assign(new Error('private diagnostic'), { code: 'auth/id-token-expired' }), 'Token expired'],
] as const)('returns a safe 401 for %p', async (cause, reason) => {
    mockVerify.mockRejectedValueOnce(cause);
    await request(app).get('/protected').set('Authorization', 'Bearer fixture')
        .expect('RateLimit', /limit=\d+/)
        .expect(401, { message: 'Unauthorized: ' + reason });
});
