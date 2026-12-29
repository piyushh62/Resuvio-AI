# Login and resume download tests

Run from the repository root with Node 22.12+ and npm. On Ubuntu, install Poppler for the PDF text assertion.

```sh
sudo apt-get install -y poppler-utils
PUPPETEER_SKIP_DOWNLOAD=true npm --prefix backend ci
npm --prefix backend run build
npm --prefix frontend ci
cd frontend/e2e
npm ci
npx playwright install --with-deps chromium
npm test
```

Playwright builds a production-mode frontend using synthetic Firebase settings and starts a local preview on port 4173. Use a clean checkout because the build writes to frontend/dist and backend/dist. Keep generated files out of your commit.

The test uses the Firebase client SDK with intercepted identity responses, an isolated Admin token verifier and empty dashboard fixtures. No production account, API key or Firestore access is required. A loopback Express server runs the compiled authentication middleware and PDF export controller. Chromium downloads the PDF and pdftotext checks its contents.

The required Backend check runs these tests after compiling the server. For an existing compatible Chrome installation, set PUPPETEER_EXECUTABLE_PATH to its absolute executable path before running npm test.
