import express from 'express';
import request from 'supertest';
import { checkCredits } from '../middleware/credit.middleware';
import builder from '../routes/builder.routes';
import resumes from '../routes/resume.routes';
import match from '../routes/match.routes';
import letters from '../routes/coverLetter.routes';
import { CREDIT_LIMITS } from '../models/credit.model';

jest.mock('../config/firebase.config', () => ({ db: {} }));
jest.mock('../controllers/export.controller', () => ({
    exportResume: (_req: express.Request, res: express.Response) => res.sendStatus(200),
}));
jest.mock('firebase-admin', () => ({
    auth: () => ({ verifyIdToken: async (uid: string) => ({ uid }) }),
    firestore: Object.assign(() => ({
        collection: (name: string) => ({ doc: (id: string) => name + '/' + id }),
        runTransaction: (fn: (tx: typeof mockTx) => Promise<unknown>) => {
            const result = mockQueue.then(() => fn(mockTx));
            mockQueue = result.then(() => undefined, () => undefined);
            return result;
        },
    }), { Timestamp: { fromDate: (date: Date) => ({ toMillis: () => date.getTime() }) } }),
}));

// Serialize callbacks to model Firestore's transaction isolation.
let mockQueue = Promise.resolve();
type RecordData = Record<string, unknown>;
const records = new Map<string, RecordData>();
const mockTx = {
    get: async (key: string) => ({ data: () => records.get(key) }),
    set: (key: string, value: RecordData) => records.set(key, value),
    update: (key: string, value: RecordData) => records.set(key, { ...records.get(key), ...value }),
};
const app = express();
app.use(express.json());
app.use('/builder', builder);
app.use('/resumes', resumes);
app.use('/match', match);
app.use('/cover-letter', letters);
let release: () => void;
let entered: () => void;
app.post('/work', (req, _res, next) => {
    Object.assign(req, { user: { uid: 'alice' } });
    next();
}, checkCredits('jobMatch'), async (req, res) => {
    if (req.body.disconnect) {
        res.destroy();
        return;
    }
    if (req.body.wait) {
        entered();
        await new Promise<void>(resolve => { release = resolve; });
    }
    res.sendStatus(req.body.status ?? 200);
});

const key = 'credits/alice_jobMatch';
const future = { toMillis: () => Date.now() + 60000 };
const seed = (used: number) => records.set(key, { used, resetDate: future });
const work = (body = {}) => request(app).post('/work').send(body);
beforeEach(() => { records.clear(); });

it.each([
    ['/resumes/id/analyze', 'resumeAnalysis'],
    ['/builder/workspace/id/analyze', 'resumeAnalysis'],
    ['/builder/assist', 'aiAssist'],
    ['/builder/generate', 'aiAssist'],
    ['/builder/export', 'pdfDownload'],
    ['/builder/download/id', 'pdfDownload'],
    ['/match/resume-job', 'jobMatch'],
    ['/cover-letter/generate', 'coverLetter'],
])('enforces the advertised limit on %s', async (path, feature) => {
    const used = CREDIT_LIMITS.seeker[feature];
    records.set('credits/alice_' + feature, { used, resetDate: future });
    const call = path.includes('/download/') ? request(app).get(path) : request(app).post(path).send({ format: 'pdf' });
    const { body } = await call.set('Authorization', 'Bearer alice').expect(429);
    expect(body).toMatchObject({ feature, used, limit: used, plan: 'seeker' });
});

it('authenticates first and keeps DOCX outside the PDF allowance', async () => {
    await request(app).post('/builder/export').send({ format: 'pdf' }).expect(401);
    await request(app).post('/builder/export').set('Authorization', 'Bearer alice').send({ format: 'docx' }).expect(200);
    expect(records.size).toBe(0);
});

it.each([400, 403, 404, 500, 503])('releases a reservation after HTTP %i', async status => {
    seed(2);
    await work({ status }).expect(status);
    await mockQueue;
    expect(records.get(key)).toMatchObject({ used: 2, pending: {} });
    await work().expect(200);
    await mockQueue;
    expect(records.get(key)?.used).toBe(3);
});

it('releases a credit when the response closes before completion', async () => {
    seed(2);
    await expect(work({ disconnect: true })).rejects.toThrow();
    await mockQueue;
    expect(records.get(key)).toMatchObject({ used: 2, pending: {} });
    await work().expect(200);
});

it('only allows one concurrent request to reserve the last credit', async () => {
    seed(2);
    const started = new Promise<void>(resolve => { entered = resolve; });
    const first = work({ wait: true }).expect(200).then(response => response.status);
    await started;
    try {
        const { body } = await work().expect(429);
        expect(body).toMatchObject({ used: 2, pending: 1 });
    } finally {
        release();
        await first;
    }
    await mockQueue;
    expect(records.get(key)).toMatchObject({ used: 3, pending: {} });
});

it('ignores late completions after the monthly reset', async () => {
    const started = new Promise<void>(resolve => { entered = resolve; });
    const first = work({ wait: true }).then(response => response.status);
    await started;
    records.set(key, { ...records.get(key), resetDate: { toMillis: () => 1 } });
    try {
        await work().expect(200);
    } finally {
        release();
        await first;
    }
    await mockQueue;
    expect(records.get(key)?.used).toBe(1);
});

it('frees abandoned reservations and keeps users isolated', async () => {
    records.set(key, { used: 2, resetDate: future, pending: { old: 1 } });
    await work().expect(200);
    await mockQueue;
    expect(records.get(key)).toMatchObject({ used: 3, pending: {} });
    await request(app).post('/match/resume-job').set('Authorization', 'Bearer bob').send({}).expect(400);
    await mockQueue;
    expect(records.get('credits/bob_jobMatch')?.used).toBe(0);
});

it('respects upgrades immediately and unlimited usage beyond the display sentinel', async () => {
    seed(3);
    records.set('users/alice', { plan: 'hustler', planExpiresAt: future });
    await work().expect(200);
    await mockQueue;
    expect(records.get(key)).toMatchObject({ used: 4, limit: 20 });
    seed(999);
    records.set('users/alice', { plan: 'closer', planExpiresAt: future });
    await work().expect(200);
    await mockQueue;
    expect(records.get(key)?.used).toBe(1000);
});
