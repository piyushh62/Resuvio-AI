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
    if (pathname === '/api/builder/workspaces') return route.fulfill({ json: { workspaces: [] } });
    if (pathname === '/api/cover-letter') return route.fulfill({ json: { coverLetters: [] } });
    if (pathname === '/api/tips') return route.fulfill({ json: { tips: [] } });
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

test('manual document title survives name changes', async ({ page }) => {
  await login(page, password);
  await page.getByRole('link', { name: /Build New Resume/ }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toHaveAccessibleDescription(/change the template/);
  await dialog.getByRole('button').first().click();
  await expect(dialog).toHaveAccessibleDescription(/Start fresh/);
  await page.getByText('Start from scratch').click();
  const title = page.getByLabel('Document title');
  await page.getByLabel('Full Name', { exact: true }).fill('Alex');
  await expect(title).toHaveValue('Alex');
  await title.fill('Frontend CV');
  await page.getByLabel('Full Name', { exact: true }).fill('Alex Example');
  await expect(title).toHaveValue('Frontend CV');
  await page.route('**/api/builder/export', route => route.fulfill({
    status: 503, headers: { 'Retry-After': '5' }, json: { message: 'PDF renderer busy' },
  }));
  await page.getByRole('button', { name: 'Save as PDF' }).click();
  await expect(page.getByText('PDF export is busy. Try again in 5 seconds.').first()).toBeVisible();
  await expect(title).toHaveValue('Frontend CV');
});

test('mobile profile and persistent appearance settings', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' });
  await login(page, password);
  await expect(page).toHaveURL(/\/dashboard$/);
  const account = page.getByRole('button', { name: 'Account menu' });
  const dialog = page.getByRole('dialog');
  for (const name of ['My Profile', 'Settings']) {
    await account.click();
    await page.getByRole('menuitem', { name }).click();
    await expect(dialog).toHaveAccessibleName(name);
    if (name === 'My Profile') await expect(dialog).toContainText(email);
    else {
      await dialog.getByRole('button', { name: 'Switch to dark mode' }).click();
      await expect(page.locator('html')).toHaveClass(/dark/);
    }
    await expect(dialog).toBeInViewport();
    await page.screenshot({ path: testInfo.outputPath(name.replace(' ', '-') + '.png'), animations: 'disabled' });
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await expect(account).toBeFocused();
  }
  await page.reload();
  await expect(account).toBeVisible();
  await expect(page.locator('html')).toHaveClass(/dark/);
});

for (const signedIn of [false, true]) {
  test('route inventory ' + (signedIn ? 'signed in' : 'signed out'), async ({ page }) => {
    test.setTimeout(180000);
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    if (signedIn) {
      await login(page, password);
      await expect(page).toHaveURL(/\/dashboard$/);
    }
    await page.goto('/blog');
    const articles = page.locator('a[href^="/blog/"]');
    await expect(articles.first()).toBeVisible();
    const paths = await articles.evaluateAll(links => [...new Set(links.map(a => a.pathname))]);
    expect(paths.length).toBeGreaterThanOrEqual(8);
    for (const path of ['/', '/pricing', '/contact', '/privacy', '/terms', '/cookies', '/refund-policy', ...paths]) {
      await page.goto(path);
      await expect(page.locator('h1').first()).toBeVisible();
      await expect(page.locator('h1').first()).not.toHaveText('404');
      await expect(page).toHaveURL(path);
    }
    await page.goto('/unknown-qa-route');
    await expect(page.getByRole('heading', { name: '404' })).toBeVisible();
    for (const path of ['/login', '/signup']) {
      await page.goto(path);
      await expect(page).toHaveURL(signedIn ? '/dashboard' : path);
      await expect(signedIn ? page.getByRole('button', { name: 'Account menu' }) : page.locator('form').first()).toBeVisible();
    }
    const pages = {
      '': /Quick Actions/, analyze: /ATS Score/, builder: /Choose a template/,
      'job-match': /Job Match Analysis/, 'cover-letter': /Cover Letter Generator/,
      'my-documents': /My Documents/, help: /Help & Tips/,
    };
    for (const [name, heading] of Object.entries(pages)) {
      const destination = name ? '/dashboard/' + name : '/dashboard';
      const entries = ['analyze', 'builder', 'job-match'].includes(name) ? [destination, '/' + name] : [destination];
      for (const path of entries) {
        await page.goto(path);
        await expect(page).toHaveURL(signedIn ? destination : '/login');
        await expect(page.getByRole('heading', { name: signedIn ? heading : /Welcome Back/ }).first()).toBeVisible();
      }
    }
    expect(errors).toEqual([]);
  });
}

test('one selection starts analysis, retry keeps the upload and refresh reopens for free', async ({ page }, testInfo) => {
  let uploads = 0;
  const attempts = [];
  const analysis = {
    overallScore: 78, categoryScores: { formatting: 80, content: 80, keywords: 70, impact: 82 },
    strengths: ['Clear React experience'], suggestions: ['Clarify the dashboard scope'],
    analysisTimestamp: '2026-12-30T09:00:00Z',
  };
  await page.route('**/api/resumes/upload', route => {
    uploads++;
    return route.fulfill({ json: { resumeId: 'example' } });
  });
  await page.route('**/api/resumes/jobs/**', route => {
    const request = route.request();
    if (request.url().endsWith('/copy')) return route.fulfill({ json: { resumeId: 'copy' } });
    if (request.method() === 'POST') {
      attempts.push(request.url());
      if (attempts.length === 1) return route.fulfill({ status: 502, json: { message: 'Analysis interrupted' } });
    }
    return route.fulfill({ json: { state: 'complete', analysis } });
  });
  await page.route('**/api/builder/workspace/copy', route => route.fulfill({ json: {
    workspaceData: { title: 'Review copy', summary: 'Built a dashboard', reviewSuggestions: analysis.suggestions },
  } }));
  await page.setViewportSize({ width: 390, height: 844 });
  await login(page, password);
  await expect(page).toHaveURL(/\/dashboard$/);
  await page.goto('/dashboard/analyze');
  await expect(page.getByText(/One credit per successful analysis/)).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath('Analysis-start.png'), animations: 'disabled' });
  const file = page.locator('input[type=file]');
  await file.setInputFiles({ name: 'invalid.txt', mimeType: 'text/plain', buffer: Buffer.from('test') });
  await expect(page.getByRole('alert')).toContainText('non-empty PDF');
  expect(uploads).toBe(0);
  await file.setInputFiles({ name: 'example.pdf', mimeType: 'application/pdf', buffer: Buffer.from('synthetic') });
  await page.getByRole('button', { name: 'Retry this step' }).click();
  await expect(page.getByText('Clear React experience')).toBeVisible();
  await page.reload();
  await expect(page.getByText('Clear React experience')).toBeVisible();
  expect(uploads).toBe(1);
  expect(attempts).toEqual([attempts[0], attempts[0]]);
  await page.screenshot({ path: testInfo.outputPath('Analysis-result.png'), animations: 'disabled' });
  await page.getByRole('button', { name: 'Apply improvements in a copy' }).click();
  await expect(page).toHaveURL(/builder\?id=copy/);
  await expect(page.getByText('Clarify the dashboard scope')).toBeVisible();
});

test('saved draft selection starts a single cancellable job and does not upload', async ({ page }) => {
  const methods = [];
  await page.route('**/api/builder/workspaces', route => route.fulfill({ json: { workspaces: [{ id: 'example', title: 'Example draft' }] } }));
  await page.route('**/api/resumes/jobs/**', route => {
    const method = route.request().method();
    methods.push(method);
    return route.fulfill({ json: { state: method === 'DELETE' ? 'cancelled' : 'analyzing' } });
  });
  await login(page, password);
  await expect(page).toHaveURL(/\/dashboard$/);
  await page.goto('/dashboard/analyze');
  await page.getByLabel('Saved resume', { exact: true }).selectOption('0');
  await expect(page.getByText('Analysis in progress…')).toBeVisible();
  await page.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(page.getByText('Cancelled. No analysis credit used.')).toBeVisible();
  expect(methods.filter(m => m === 'POST')).toHaveLength(1);
  expect(methods).toContain('DELETE');
});

test('drop a DOCX and reload a pending job without starting it again', async ({ page }) => {
  let starts = 0;
  let uploads = 0;
  let key;
  await page.route('**/api/resumes/upload', route => {
    uploads++;
    return route.fulfill({ json: { resumeId: 'fixture' } });
  });
  await page.route('**/api/resumes/jobs/**', route => {
    const request = route.request();
    if (request.method() === 'POST') {
      starts++;
      key = request.url();
      return route.fulfill({ status: 202, json: { state: 'analyzing' } });
    }
    expect(request.url()).toBe(key);
    return route.fulfill({ json: { state: 'complete', analysis: {
      overallScore: 73, categoryScores: { formatting: 70, impact: 70, keywords: 75, content: 77 },
      strengths: ['Specific examples'], suggestions: ['Group related tools'],
    } } });
  });
  await login(page, password);
  await expect(page).toHaveURL(/\/dashboard$/);
  await page.goto('/dashboard/analyze');
  const transfer = await page.evaluateHandle(() => {
    const data = new DataTransfer();
    data.items.add(new File(['synthetic'], 'example.docx', {
      type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    }));
    return data;
  });
  await page.getByText('Drop a resume or choose a file').dispatchEvent('drop', { dataTransfer: transfer });
  await expect(page.getByText('Analysis in progress…')).toBeVisible();
  await page.reload();
  await expect(page.getByText('Specific examples')).toBeVisible();
  expect(starts).toBe(1);
  expect(uploads).toBe(1);
});

const example = {
  title: 'Studio CV', personal: { headline: 'React frontend developer' },
  experience: [{ company: 'Example Studio', jobTitle: '', location: '', employmentType: '', dates: '2022 to 2026',
    description: 'built a dashboard for 500 users\nreduced load time by 30%\nwrote 80 Jest tests' }],
  skills: [{ category: '', items: 'React, TypeScript, REST APIs' }],
};
const description = 'Build a one-page resume for a React frontend developer. I worked at Example Studio from 2022 to 2026, built a dashboard for 500 users, reduced load time by 30%, and wrote 80 Jest tests. I use React, TypeScript and REST APIs.';

test('prompt draft opens after reload, reviews and undoes edits on a phone', async ({ page }, testInfo) => {
  let drafts = 0;
  await page.route('**/api/builder/draft', route => {
    const body = route.request().postDataJSON();
    expect(body.key).toHaveLength(36);
    if (body.facts) return route.fulfill({ json: { suggestion: 'React frontend developer' } });
    drafts++;
    expect(body.prompt).toBe(description);
    return route.fulfill({ json: { resumeId: 'studio' } });
  });
  await page.route('**/api/builder/workspace/studio', route => route.fulfill({ json: { workspaceData: example } }));
  await login(page, password);
  await page.getByRole('link', { name: /Build New Resume/ }).click();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByLabel('Describe your resume').fill(description);
  await page.screenshot({ path: testInfo.outputPath('Builder-start.png') });
  await page.getByText('Create draft').click();
  await expect(page.getByLabel('Document title')).toHaveValue('Studio CV');
  await page.reload();
  await expect(page.getByLabel('Document title')).toHaveValue('Studio CV');
  expect(drafts).toBe(1);
  const button = name => page.getByRole('button', { name, exact: true });
  await button('AI edit').click();
  await page.getByLabel('Edit instruction').fill('emphasize React');
  await page.getByText(/Review summary/).click();
  await button('Apply changes').click();
  await expect(page.locator('#resume-summary')).toHaveValue('React frontend developer');
  await button('Undo').click();
  await expect(page.locator('#resume-summary')).toHaveValue('');
  await button('Redo').click();
  await expect(page.locator('#resume-summary')).toHaveValue('React frontend developer');
  await button('AI edit').click();
  await page.getByLabel('Edit instruction').fill('make it one page');
  await page.getByText(/Review layout/).click();
  await button('Apply layout').click();
  for (const width of [320, 360, 390, 430, 768]) {
    await page.setViewportSize({ width, height: 844 });
    for (const tab of ['Edit', 'Preview']) {
      await button(tab).click();
      await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
      await expect(button('DOCX')).toBeInViewport();
      if (tab === 'Preview') {
        await expect.poll(() => page.locator('.print-page').evaluate(p => p.getBoundingClientRect().right)).toBeLessThanOrEqual(width);
        if (width === 390) await page.screenshot({ path: testInfo.outputPath('Builder-preview.png') });
      }
    }
  }
});

test('search and duplicate an existing resume without editing its source', async ({ page }) => {
  await page.route('**/api/builder/workspaces', route => route.fulfill({ json: { workspaces: [
    { id: 'a', title: 'Studio CV', updatedAt: { _seconds: now } }, { id: 'b', title: 'Other CV' },
  ] } }));
  await page.route('**/api/builder/workspace/a/duplicate', route => route.fulfill({ json: { resumeId: 'copy' } }));
  await page.route('**/api/builder/workspace/copy', route => route.fulfill({ json: { workspaceData: { ...example, title: 'Copy' } } }));
  await login(page, password);
  await page.getByRole('link', { name: /Build New Resume/ }).click();
  await page.getByRole('button', { name: 'My resumes' }).click();
  await page.getByLabel('Search resumes').fill('studio');
  await expect(page.getByText('Other CV')).toHaveCount(0);
  await page.getByText('Duplicate', { exact: true }).click();
  await expect(page.getByLabel('Document title')).toHaveValue('Copy');
  await expect(page).toHaveURL(/id=copy/);
});

for (const templateId of ['modern', 'sidebar', 'executive', 'ats']) {
  test('real PDF and DOCX exports for ' + templateId, async ({ page }) => {
    await page.route('**/api/builder/workspace/sample', route => route.fulfill({ json: { workspaceData: { ...example, templateId } } }));
    await login(page, password);
    await expect(page).toHaveURL(/\/dashboard$/);
    await page.goto('/dashboard/builder?id=sample');
    await expect(page.getByLabel('Document title')).toHaveValue('Studio CV');
    for (const paper of ['A4', 'Letter']) {
      await page.getByLabel('Paper size').selectOption(paper);
      const event = page.waitForEvent('download', { timeout: 20000 });
      await page.getByRole('button', { name: 'Save as PDF' }).click();
      const path = await (await event).path();
      const info = execFileSync('pdfinfo', [path], { encoding: 'utf8' });
      expect(info).toMatch(paper === 'A4' ? /\(A4\)/ : /612 x 792/);
      expect(info).toMatch(/Pages:\s+1\b/);
      const text = execFileSync('pdftotext', [path, '-'], { encoding: 'utf8' }).replace(/\s/g, '');
      for (const token of ['ExampleStudio', '500users', '30%', '80Jesttests', 'TypeScript']) expect(text).toContain(token);
      expect(text).not.toMatch(/Kubernetes|undefined|Untitled/);
    }
    const event = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Save as DOCX' }).click();
    const xml = execFileSync('unzip', ['-p', await (await event).path(), 'word/document.xml'], { encoding: 'utf8' });
    expect(xml).toContain('Example Studio');
    expect(xml).toContain('80 Jest tests');
    expect(xml).not.toMatch(/>Name<|undefined|Kubernetes/);
  });
}

test('long resume retains every line across PDF page breaks', async ({ page }) => {
  const lines = Array.from({ length: 120 }, (_, i) => 'Studio deliverable ' + (1000 + i));
  await page.route('**/api/builder/workspace/long', route => route.fulfill({ json: {
    workspaceData: { ...example, templateId: 'sidebar', experience: [{ ...example.experience[0], description: lines.join('\n') }] },
  } }));
  await login(page, password);
  await expect(page).toHaveURL(/\/dashboard$/);
  await page.goto('/dashboard/builder?id=long');
  await expect(page.getByLabel('Document title')).toHaveValue('Studio CV');
  const event = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Save as PDF' }).click();
  const path = await (await event).path();
  const text = execFileSync('pdftotext', [path, '-'], { encoding: 'utf8' }).replace(/\s/g, '');
  for (const line of lines) expect(text).toContain(line.replace(/\s/g, ''));
});
