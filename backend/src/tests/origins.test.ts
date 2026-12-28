import cors from 'cors';
import express from 'express';
import request from 'supertest';
import { allowedOrigins } from '../config/origins';

const primary = 'https://resuvio-ai.vercel.app';
const preview = 'https://example.amplify.app';
const app = express().use(cors({ origin: allowedOrigins(primary, ' '+preview+'/,'+primary), credentials: true }));

it.each([primary, preview])('allows preflight from %s', async origin => {
    await request(app).options('/api').set('Origin', origin)
        .expect(204).expect('Access-Control-Allow-Origin', origin);
});
it('does not allow another Amplify tenant', async () => {
    const response = await request(app).options('/api').set('Origin', 'https://other.amplify.app');
    expect(response.headers['access-control-allow-origin']).toBeUndefined();
});
it('fails closed without configuration', () => expect(allowedOrigins()).toEqual([]));
it.each(['https://*.amplify.app', 'https://example.com/path', 'null'])('rejects %s', origin => {
    expect(() => allowedOrigins(origin)).toThrow();
});
