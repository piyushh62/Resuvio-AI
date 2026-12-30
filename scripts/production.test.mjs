import { test } from 'node:test';
import assert from 'node:assert/strict';
import { probe } from './production.mjs';

const origin = 'https://resuvio-ai.vercel.app';
const api = 'https://resuvio-ai.onrender.com';
const headers = { 'access-control-allow-origin': origin, ratelimit: 'limit=120' };
const limits = { limits: { seeker: { pdfDownload: { limit: 3 } } } };

test('frontend checks the actual entry asset and rejects HTML fallback', async () => {
  const html = '<div id="root"></div><script type="module" src="/assets/index-a_b.js"></script>';
  const page = () => new Response(html, { headers: { 'content-type': 'text/html' } });
  await probe('frontend', async url => {
    if (url === origin + '/') return page();
    assert.equal(url, origin + '/assets/index-a_b.js');
    return new Response('start()', { headers: { 'content-type': 'text/javascript' } });
  });
  await assert.rejects(probe('frontend', page), /content type/);
  await assert.rejects(probe('frontend', () => new Response('', { status: 503 })), /503/);
});

test('backend reads limits and requires authentication for both private endpoints', async () => {
  const seen = [];
  await probe('backend', async (url, options) => {
    seen.push(url);
    assert.deepEqual(options.headers, { Origin: origin });
    assert.equal(options.method ?? 'GET', 'GET');
    assert.equal(options.redirect, 'error');
    return url.endsWith('/limits') ? Response.json(limits, { headers })
      : Response.json({ message: 'Unauthorized' }, { status: 401, headers });
  });
  assert.deepEqual(seen, ['/api/credits/limits', '/api/credits/usage', '/api/payments/status'].map(p => api + p));
});

test('rejects missing throttling, incorrect CORS, malformed limits and anonymous success', async () => {
  const check = (body, h) => probe('backend', () => Response.json(body, { headers: h }));
  await assert.rejects(check(limits, {}), /rate limit/);
  await assert.rejects(check(limits, { ...headers, 'access-control-allow-origin': '*' }), /CORS/);
  await assert.rejects(check({}, headers), /limits/);
  await assert.rejects(check(limits, headers), /expected 401/);
});
