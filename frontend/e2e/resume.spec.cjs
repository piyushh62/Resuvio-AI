const { test, expect } = require('@playwright/test');
const { execFileSync } = require('node:child_process');
const { readFileSync } = require('node:fs');
const { createRequire } = require('node:module');
const backend = createRequire(require.resolve('../../backend/package.json'));
const express = backend('express');
const { exportResume } = backend('./dist/controllers/export.controller');
const { authenticateToken } = backend('./dist/middleware/auth.middleware');
const admin = backend('firebase-admin');

const email = 'candidate@example.test';
const password = 'Example-Only-123';
const now = Math.floor(Date.now() / 1000);
const claims = { sub: 'candidate', iat: now, auth_time: now, exp: now + 3600 };
const idToken = 'test.' + Buffer.from(JSON.stringify(claims)).toString('base64url') + '.test';
const user = { localId: claims.sub, email, emailVerified: true };
let server;

test.beforeAll(async () => {
  // Replace only Firebase verification in this isolated Node process.
  const auth = admin.initializeApp({ projectId: 'test' }).auth();
  auth.verifyIdToken = async token => {
    if (token !== idToken) throw new Error('Unexpected test token');
    return { uid: claims.sub };
  };
  const app = express();
  app.use(express.json({ limit: '50mb' }));
  app.post('/api/builder/export', authenticateToken, exportResume);
  await new Promise(resolve => { server = app.listen(0, '127.0.0.1', resolve); });
});

test.afterAll(async () => {
  server?.close();
  await admin.app().delete();
});

test.beforeEach(async ({ page }) => {
  await page.route('**/*', async route => {
    const request = route.request();
    const { hostname, pathname } = new URL(request.url());
    if (hostname === 'identitytoolkit.googleapis.com') {
      if (pathname.endsWith(':signInWithPassword')) {
        const input = request.postDataJSON();
        if (input.email !== email || input.password !== password) {
          return route.fulfill({ status: 400, json: { error: { message: 'INVALID_LOGIN_CREDENTIALS' } } });
        }
        return route.fulfill({ json: { ...user, idToken, refreshToken: 'test', expiresIn: '3600' } });
      }
      if (pathname.endsWith(':lookup')) return route.fulfill({ json: { users: [user] } });
    }
    if (hostname === 'securetoken.googleapis.com') {
      return route.fulfill({ json: { access_token: idToken, refresh_token: 'test', expires_in: '3600' } });
    }
    if (hostname !== '127.0.0.1') return route.abort();
    if (pathname === '/api/builder/export') {
      const response = await route.fetch({ url: 'http://127.0.0.1:' + server.address().port + pathname });
      return route.fulfill({ response });
    }
    if (pathname === '/api/credits/usage') {
      return route.fulfill({ json: {
        plan: 'seeker',
        usage: { pdfDownload: { label: 'PDF Downloads', used: 2, limit: 3, remaining: 1 } },
      } });
    }
    if (pathname === '/api/resumes') return route.fulfill({ json: { resumes: [] } });
    if (pathname === '/api/builder/generated') return route.fulfill({ json: { generatedResumes: [] } });
    if (pathname === '/api/activity/recent') return route.fulfill({ json: [] });
    return route.continue();
  });
});

test('export rejects an anonymous request', async ({ request }) => {
  const response = await request.post('http://127.0.0.1:' + server.address().port + '/api/builder/export', {
    data: { format: 'pdf', html: '<p>Anonymous</p>' },
  });
  expect(response.status()).toBe(401);
});

async function login(page, secret) {
  await page.goto('/dashboard/builder');
  await expect(page).toHaveURL(/\/login$/);
  await page.getByPlaceholder('example@mail.com').fill(email);
  await page.getByPlaceholder('Enter your password').fill(secret);
  await page.locator('form button[type=submit]').click();
}

test('invalid credentials keep the builder protected', async ({ page }) => {
  await login(page, 'wrong');
  await expect(page.getByText('Invalid email or password.').first()).toBeVisible();
  await expect(page).toHaveURL(/\/login$/);
});

test('sign in, start a resume and download a PDF with the entered name', async ({ page }) => {
  await login(page, password);
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(page.getByText('PDF Downloads', { exact: true })).toBeVisible();
  await expect(page.getByText('1 remaining', { exact: true })).toBeVisible();
  await page.getByRole('link', { name: /Build New Resume/ }).click();
  await expect(page).toHaveURL(/\/dashboard\/builder$/);
  await page.getByRole('dialog').getByRole('button').first().click();
  await page.getByText('Start from scratch').click();
  await page.getByRole('textbox', { name: 'Full Name' }).fill('Asha Patel');
  const downloaded = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Save as PDF' }).click();
  const pdf = await downloaded;
  expect(pdf.suggestedFilename()).toBe('Asha_Patel.pdf');
  const path = await pdf.path();
  expect(readFileSync(path).subarray(0, 5).toString()).toBe('%PDF-');
  const text = execFileSync('pdftotext', [path, '-'], { encoding: 'utf8' });
  expect(text.replace(/\s/g, '')).toMatch(/AshaPatel/i);
});

test('public keyword comparison loads neither the dashboard nor checkout', async ({ page }) => {
  const scripts = [];
  page.on('request', req => {
    if (req.resourceType() === 'script') scripts.push(req.url());
  });
  await page.goto('/');
  await page.getByRole('button', { name: 'Try an example' }).click();
  await expect(page.getByText('Found (2)', { exact: true })).toBeVisible();
  expect(scripts.some(url => /DashboardLayout-|checkout\.razorpay\.com/.test(url))).toBe(false);
});

test('delayed capture retries the same checkout without creating a second order', async ({ page }) => {
  let orders = 0;
  let checks = 0;
  let downloads = 0;
  await page.route('https://checkout.razorpay.com/v1/checkout.js', route => {
    downloads++;
    if (downloads === 1) return route.abort();
    return route.fulfill({ contentType: 'text/javascript', body: `window.Razorpay = class {
      constructor(options) { this.options = options; }
      open() {
        this.options.handler({
          razorpay_order_id: this.options.order_id,
          razorpay_payment_id: 'pay_fake',
          razorpay_signature: 'fixture',
        });
      }
    };` });
  });
  await page.route('**/api/payments/create-order', route => {
    orders++;
    return route.fulfill({ json: { keyId: 'rzp_test_fixture', orderId: 'order_fake', amount: 7900, currency: 'INR' } });
  });
  await page.route('**/api/payments/verify', route => {
    expect(route.request().postDataJSON().razorpay_order_id).toBe('order_fake');
    checks++;
    return checks === 1
      ? route.fulfill({ status: 409, json: { code: 'VERIFY_RETRY' } })
      : route.fulfill({ json: { plan: 'hustler' } });
  });
  await login(page, password);
  await expect(page).toHaveURL(/\/dashboard$/);
  await page.goto('/pricing');
  await expect(page.getByRole('button', { name: 'Upgrade to Hustler' })).toBeVisible();
  expect(downloads).toBe(0);
  await page.getByRole('button', { name: 'Upgrade to Hustler' }).click();
  await expect(page.getByText('Checkout could not load. Check your connection and try again.').first()).toBeVisible();
  expect(orders).toBe(0);
  await page.getByRole('button', { name: 'Upgrade to Hustler' }).click();
  await expect(page.getByText('pay_fake')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Upgrade to Closer' })).toBeDisabled();
  await page.getByRole('button', { name: 'Check payment again' }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  expect(downloads).toBe(2);
  expect(orders).toBe(1);
  expect(checks).toBe(2);
});

test('mobile navigation and billing controls support the keyboard', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  const menu = page.getByRole('button', { name: 'Navigation menu' });
  await menu.press('Enter');
  await expect(menu).toHaveAttribute('aria-expanded', 'true');
  await expect(page.getByRole('button', { name: 'Close menu' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(menu).toBeFocused();
  await expect(menu).toHaveAttribute('aria-expanded', 'false');
  const billing = page.getByRole('switch', { name: 'Yearly billing' });
  await expect(billing).not.toBeChecked();
  await billing.press('Space');
  await expect(billing).toBeChecked();
});

test('review AI numbers before changing a resume', async ({ page }) => {
  await page.route('**/api/builder/assist', route => route.fulfill({ json: { suggestion: 'Reduced latency by 35%.' } }));
  await login(page, password);
  await page.getByRole('link', { name: /Build New Resume/ }).click();
  await page.getByRole('dialog').getByRole('button').first().click();
  await page.getByText('Start from scratch').click();
  await page.getByText('Summary', { exact: true }).first().click();
  const summary = page.getByRole('textbox', { name: 'Professional Summary' });
  await summary.fill('Improved latency.');
  const assist = page.getByRole('button', { name: 'AI Assist' });
  await assist.click();
  await page.getByRole('button', { name: 'Keep original' }).click();
  await expect(summary).toHaveValue('Improved latency.');
  await assist.click();
  const apply = page.getByRole('button', { name: 'Apply changes' });
  await expect(apply).toBeDisabled();
  await page.getByLabel('I verified these numbers').check();
  await expect(apply).toBeEnabled();
  const draft = page.getByLabel('AI suggestion');
  await draft.fill('Reduced latency by 40%.');
  await expect(apply).toBeDisabled();
  await draft.fill('Reduced application latency.');
  await apply.click();
  await expect(summary).toHaveValue('Reduced application latency.');
});

test('compare a keyword in context and clear stale excerpts on edit', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await page.getByRole('button', { name: 'Try an example' }).click();
  const compare = page.locator('#compare');
  const context = compare.getByRole('region', { name: 'Keyword context' });
  await compare.getByRole('button', { name: 'react', exact: true }).press('Enter');
  await expect(context.locator('mark')).toHaveText(['React', 'React']);
  await compare.getByRole('button', { name: 'node.js' }).click();
  await expect(context.getByText(/No exact match/)).toBeVisible();
  await compare.getByLabel('Resume text').fill('Built APIs with Node.js');
  await expect(context).toHaveCount(0);
  await compare.getByRole('button', { name: 'node.js' }).click();
  await expect(context.locator('mark')).toHaveText(['Node.js', 'Node.js']);
  await compare.getByRole('button', { name: 'Clear both' }).click();
  await expect(context).toHaveCount(0);
});
