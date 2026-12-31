import builder from '../routes/builder.routes';
jest.mock('../controllers/export.controller', () => ({ exportResume: jest.fn() }));
import express from 'express';
import request from 'supertest';
import resumes from '../routes/resume.routes';

jest.mock('../services/ai.service', () => ({ generateJson: (prompt: string) => mockAI(prompt), generateContent: (prompt: string) => mockAI(prompt) }));
jest.mock('pdf-parse', () => jest.fn(async () => ({ text: 'A synthetic resume' })));
jest.mock('firebase-admin', () => ({
    auth: () => ({ verifyIdToken: async (uid: string) => ({ uid }) }),
    firestore: {
        Timestamp: { fromDate: (date: Date) => ({ toMillis: () => date.getTime() }) },
        FieldValue: { serverTimestamp: () => 'now' },
    },
}));
jest.mock('../config/firebase.config', () => ({
    db: {
        collection: (name: string) => mockCollection(name),
        runTransaction: (fn: (tx: typeof mockTx) => Promise<unknown>) => {
            const call = mockQueue.then(() => fn(mockTx));
            mockQueue = call.then(() => undefined, () => undefined);
            return call;
        },
    },
}));

type Ref = { path: string };
type Data = Record<string, unknown>;
let mockQueue = Promise.resolve();
const mockAI = jest.fn();
const records = new Map<string, Data>();
function mockCollection(name: string) {
    return { doc: (id = 'new') => {
        const path = name + '/' + id;
        return { id, path, get: () => mockTx.get({ path }), collection: (sub: string) => mockCollection(path + '/' + sub) };
    } };
}
const mockTx = {
    get: async ({ path }: Ref) => ({ data: () => records.get(path) }),
    set: ({ path }: Ref, data: Data) => records.set(path, data),
    update: ({ path }: Ref, data: Data) => records.set(path, { ...records.get(path), ...data }),
};

const app = express();
app.use(express.json());
app.use('/resumes', resumes);
const job = '/resumes/jobs/12345678-1234-4321-8321-123456789abc';
const source = { kind: 'workspace', id: 'original' };
const original = 'resumeWorkspaces/original';
const budget = 'credits/test_resumeAnalysis';
const score = JSON.stringify({
    overallScore: 80, categoryScores: { formatting: 80, impact: 80, keywords: 80, content: 80 },
    strengths: ['Clear'], suggestions: ['Clarify the project scope'],
});
const start = () => request(app).post(job).set('Authorization', 'Bearer test').send({ source });

beforeEach(() => {
    records.clear();
    records.set(original, { userId: 'test', workspaceData: { title: 'Original', summary: 'React' } });
    mockAI.mockReset().mockResolvedValue(score);
});

it('commits once, reopens for free and creates only one separate review draft', async () => {
    await start().expect(200);
    await start().expect(200);
    const saved = await request(app).get(job).set('Authorization', 'Bearer test').expect(200);
    expect(saved.body.analysis.overallScore).toBe(80);
    for (let i = 0; i < 2; i++) await request(app).post(job + '/copy').set('Authorization', 'Bearer test').expect(200);
    expect(records.get(original)?.workspaceData).toEqual({ title: 'Original', summary: 'React' });
    expect(records.get('resumeWorkspaces/new')?.workspaceData).toMatchObject({ summary: 'React', reviewSuggestions: ['Clarify the project scope'] });
    expect(records.get(budget)?.used).toBe(1);
    expect(mockAI).toHaveBeenCalledTimes(1);
});

it('keeps a parsed upload on model failure and retries only analysis', async () => {
    const upload = await request(app).post('/resumes/upload').set('Authorization', 'Bearer test')
        .field('analysisKey', job.split('/').pop()!).attach('resumeFile', Buffer.from('fixture'), 'sample.pdf').expect(201);
    expect(upload.body.resumeId).toBe('new');
    mockAI.mockResolvedValueOnce('invalid');
    await request(app).post(job).set('Authorization', 'Bearer test').expect(502);
    expect(records.has(budget)).toBe(false);
    await request(app).post(job).set('Authorization', 'Bearer test').expect(200);
    expect(records.get(budget)?.used).toBe(1);
    expect(records.get('resumes/new')?.analysis).toMatchObject({ overallScore: 80 });
});

it('isolates owners and rejects an exhausted plan before inference', async () => {
    await request(app).post(job).set('Authorization', 'Bearer other').send({ source }).expect(404);
    records.set(budget, { used: 3, resetDate: { toMillis: () => Date.now() + 60000 } });
    await start().expect(429);
    await request(app).get(job).set('Authorization', 'Bearer other').expect(404);
    await request(app).get(job).expect(401);
    expect(mockAI).not.toHaveBeenCalled();
});

it('coalesces pending work and discards a cancelled result', async () => {
    let release!: (value: string) => void;
    let entered!: () => void;
    const ready = new Promise<void>(resolve => { entered = resolve; });
    mockAI.mockImplementationOnce(() => new Promise<string>(resolve => { release = resolve; entered(); }));
    const first = start().then(response => response.status);
    await ready;
    await start().expect(202);
    await request(app).delete(job).set('Authorization', 'Bearer test').expect(200);
    release(score);
    expect(await first).toBe(409);
    expect(mockAI).toHaveBeenCalledTimes(1);
    expect(records.has(budget)).toBe(false);
    expect(records.get(original)?.analysis).toBeUndefined();
});

it('rechecks remaining credits at commit and reuses staged output', async () => {
    mockAI.mockImplementationOnce(async () => {
        records.set(budget, { used: 3, resetDate: { toMillis: () => Date.now() + 60000 } });
        return score;
    });
    await start().expect(429);
    expect(records.get(original)?.analysis).toBeUndefined();
    records.delete(budget);
    await start().expect(200);
    expect(mockAI).toHaveBeenCalledTimes(1);
    expect(records.get(budget)?.used).toBe(1);
});

it('rejects changed source IDs and cross-account reads, cancellation and copies', async () => {
    await start().expect(200);
    await request(app).post(job).set('Authorization', 'Bearer test')
        .send({ source: { kind: 'workspace', id: 'different' } }).expect(409);
    await request(app).get(job).set('Authorization', 'Bearer other').expect(404);
    await request(app).post(job + '/copy').set('Authorization', 'Bearer other').expect(409);
    await request(app).delete(job).set('Authorization', 'Bearer other').expect(200);
    const own = await request(app).get(job).set('Authorization', 'Bearer test').expect(200);
    expect(own.body.state).toBe('complete');
    expect(records.get(budget)?.used).toBe(1);
});

it('rejects a stale analysis if the user edited the draft during inference', async () => {
    mockAI.mockImplementationOnce(async () => {
        records.set(original, { userId: 'test', workspaceData: { summary: 'Edited' } });
        return score;
    });
    await start().expect(409);
    expect(records.get(original)?.analysis).toBeUndefined();
    expect(records.has(budget)).toBe(false);
});

it('shares an IP ceiling across starting and copying jobs before authentication', async () => {
    const isolated = express();
    isolated.set('trust proxy', 'loopback');
    isolated.use('/resumes', resumes);
    const send = (suffix: string) => request(isolated).post('/resumes/jobs/invalid' + suffix)
        .set('X-Forwarded-For', '192.0.2.37');
    for (let i = 0; i < 120; i++) {
        await send(i % 2 ? '/copy' : '').set('Authorization', 'Bearer account-' + i).expect(400);
    }
    await send('').expect(429);
    await send('/copy').expect(429);
    expect(mockAI).not.toHaveBeenCalled();
}, 15000);

app.use('/builder', builder);
const create = (fields = {}, uid = 'candidate') => request(app).post('/builder/draft')
    .set('Authorization', 'Bearer ' + uid).send({
        key: '12345678-1234-4321-8321-123456789abc', prompt: 'React developer at Example Studio using JavaScript', ...fields,
    });

it('saves one grounded draft per key even for racing requests', async () => {
    mockAI.mockResolvedValue({ headline: 'React developer', name: 'Invented', skills: ['React', 'Kubernetes', 'Java'],
        experience: [{ company: 'Example Studio', dates: '2020', description: ['500 users'] }] });
    const [a, b] = await Promise.all([create().expect(200), create().expect(200)]);
    expect(a.body).toEqual(b.body);
    expect(records.get('resumeWorkspaces/new')).toMatchObject({ userId: 'candidate', workspaceData: {
        personal: { name: '' }, skills: [{ items: 'React' }], experience: [{ company: 'Example Studio', dates: '', description: '' }],
    } });
    await create({ prompt: 'Another resume' }).expect(409);
    expect(records.get('credits/candidate_aiAssist')?.used).toBe(1);
});

it('rejects unauthenticated, unsupported and exhausted requests without billing', async () => {
    await request(app).post('/builder/draft').expect(401);
    mockAI.mockResolvedValue({ skills: ['unsupported'] });
    await create().expect(422);
    await create({ key: 'bad' }).expect(400);
    expect(records.has('credits/candidate_aiAssist')).toBe(false);
    records.set('credits/candidate_aiAssist', { used: 5, resetDate: { toMillis: () => Date.now() + 60000 } });
    await create().expect(429);
    expect(mockAI).toHaveBeenCalledTimes(1);
});

it('limits chat output to evidence and replays results only within an account', async () => {
    const fields = { facts: ['React', 'TypeScript'] };
    mockAI.mockResolvedValueOnce({ indices: [5] }).mockResolvedValue({ indices: [1, 0] });
    await create(fields).expect(422);
    await create(fields).expect(200, { suggestion: 'TypeScript\nReact' });
    await create(fields).expect(200);
    mockAI.mockResolvedValue({ indices: [0] });
    await create(fields, 'second').expect(200, { suggestion: 'React' });
    expect(mockAI).toHaveBeenCalledTimes(3);
    expect(records.get('credits/candidate_aiAssist')?.used).toBe(1);
});
