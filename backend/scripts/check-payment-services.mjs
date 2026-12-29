import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

async function checkBackend() {
  const base = 'https://resuvio-ai.onrender.com';
  const origin = 'https://resuvio-ai.vercel.app';
  const probes = [
    ['/', 200], ['/api/credits/limits', 200],
    ['/api/credits/usage', 401], ['/api/payments/status', 401],
    ['/api/payments/create-order', 401, 'POST'], ['/api/payments/verify', 401, 'POST'],
  ];
  for (const [path, expected, method = 'GET'] of probes) {
    const response = await fetch(base + path, {
      method, redirect: 'error', signal: AbortSignal.timeout(90000),
      headers: { Origin: origin, 'Content-Type': 'application/json' },
      body: method === 'POST' ? '{}' : undefined,
    });
    assert.equal(response.status, expected, path);
    assert.equal(response.headers.get('access-control-allow-origin'), origin, path);
    if (path === '/api/credits/limits') {
      const { limits } = await response.json();
      assert.equal(limits.seeker.pdfDownload.limit, 3);
      assert.equal(limits.hustler.jobMatch.limit, 20);
      assert.equal(limits.closer.aiAssist.limit, 999);
    } else if (expected === 401) {
      assert.match((await response.json()).message, /Unauthorized/i);
    } else {
      assert.match(await response.text(), /Backend is running/);
    }
    console.log(method, path, response.status);
  }
}

async function checkSandbox() {
  const { RAZORPAY_TEST_KEY_ID: id, RAZORPAY_TEST_KEY_SECRET: secret } = process.env;
  if (!/^rzp_test_[a-zA-Z0-9]+$/.test(id ?? '') || !secret?.trim()) {
    throw new Error('Configure a Razorpay test key pair. Live keys are refused.');
  }
  const receipt = 'ci_' + randomUUID();
  const amount = 7900;
  async function orderRequest(path, body) {
    const response = await fetch('https://api.razorpay.com/v1/orders' + path, {
      method: body ? 'POST' : 'GET', redirect: 'error', signal: AbortSignal.timeout(20000),
      headers: {
        Authorization: 'Basic ' + Buffer.from(id + ':' + secret).toString('base64'),
        'Content-Type': 'application/json',
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    if (!response.ok) throw new Error('Test order API returned HTTP ' + response.status);
    return response.json();
  }
  const order = await orderRequest('', { receipt, amount, currency: 'INR' });
  assert.match(order.id, /^order_[A-Za-z0-9]+$/);
  const fetched = await orderRequest('/' + order.id);
  assert.equal(fetched.id, order.id);
  assert.equal(fetched.receipt, receipt);
  assert.equal(fetched.amount, amount);
  assert.equal(fetched.currency, 'INR');
  assert.equal(fetched.status, 'created');
  assert.equal(fetched.amount_paid, 0);
  console.log('Created and retrieved an unpaid INR 79 test order.');
}

const mode = process.argv[2];
if (mode === 'backend') await checkBackend();
else if (mode === 'sandbox') await checkSandbox();
else throw new Error('Choose backend or sandbox.');
