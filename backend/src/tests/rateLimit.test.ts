import express from 'express';
import request from 'supertest';
import { apiLimit, authLimit, processingLimit } from '../middleware/rateLimit';

describe('API request limits', () => {
    it('shares the auth budget across routes without blocking other operations', async () => {
        const app = express();
        const handle = jest.fn((_req: express.Request, res: express.Response) => {
            res.sendStatus(204);
        });
        app.post('/login', authLimit, handle);
        app.post('/signup', authLimit, handle);
        app.get('/usage', apiLimit, handle);
        app.post('/process', processingLimit, handle);
        for (let i = 0; i < 10; i++) {
            await request(app).post('/login').expect(204);
        }
        await request(app).post('/signup').expect(429)
            .expect('Retry-After', /^\d+$/)
            .expect({ error: 'Too many requests. Please try again later.' });
        expect(handle).toHaveBeenCalledTimes(10);
        await request(app).get('/usage').expect(204).expect('RateLimit', /limit=120/);
        await request(app).post('/process').expect(204).expect('RateLimit', /limit=20/);
    });
});
