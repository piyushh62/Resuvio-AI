import { authenticateToken } from '../middleware/auth.middleware';
jest.mock('firebase-admin', () => ({ auth: () => ({ verifyIdToken: async (uid: string) => ({ uid }) }) }));
import express from 'express';
import request from 'supertest';
import { apiLimit, authLimit, processingLimit, verificationLimit } from '../middleware/rateLimit';

describe('API request limits', () => {
    it('shares the auth budget across routes without blocking other operations', async () => {
        const app = express();
        const handle = jest.fn((_req: express.Request, res: express.Response) => {
            res.sendStatus(204);
        });
        app.post('/login', authLimit, handle);
        app.post('/signup', authLimit, handle);
        app.get('/usage', apiLimit, handle);
        app.post('/process', verificationLimit, authenticateToken, processingLimit, handle);
        for (let i = 0; i < 10; i++) {
            await request(app).post('/login').expect(204);
        }
        await request(app).post('/signup').expect(429)
            .expect('Retry-After', /^\d+$/)
            .expect({ error: 'Too many requests. Please try again later.' });
        expect(handle).toHaveBeenCalledTimes(10);
        await request(app).get('/usage').expect(204).expect('RateLimit', /limit=120/);
        await request(app).post('/process').set('Authorization', 'Bearer test').expect(204).expect('RateLimit', /limit=20/);
    });
});

it('isolates anonymous traffic and shares the processing budget by verified UID', async () => {
    const app = express();
    app.post(['/one', '/two'], verificationLimit, authenticateToken, processingLimit, (_req, res) => { res.sendStatus(204); });
    for (let i = 0; i < 20; i++) {
        await request(app).post('/one').expect(401);
        await request(app).post('/one').set('Authorization', 'Bearer alice').expect(204);
    }
    await request(app).post('/two').expect(429);
    await request(app).post('/two').set('Authorization', 'Bearer alice').expect(429);
    await request(app).post('/two').set('Authorization', 'Bearer bob').expect(204);
});

it('rejects excess requests before verification even when callers rotate accounts', async () => {
    const app = express();
    app.set('trust proxy', 'loopback');
    const verify = jest.fn((_req: express.Request, res: express.Response) => { res.sendStatus(204); });
    app.post('/verify', verificationLimit, verify);
    for (let i = 0; i < 120; i++) {
        await request(app).post('/verify').set('X-Forwarded-For', '192.0.2.1').set('Authorization', 'Bearer user-' + i).expect(204);
    }
    await request(app).post('/verify').set('X-Forwarded-For', '192.0.2.1').set('Authorization', 'Bearer another').expect(429);
    expect(verify).toHaveBeenCalledTimes(120);
});
