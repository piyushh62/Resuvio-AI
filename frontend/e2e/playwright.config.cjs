const { defineConfig, chromium } = require('@playwright/test');

const baseURL = 'http://127.0.0.1:4173';
process.env.PUPPETEER_EXECUTABLE_PATH ||= chromium.executablePath();

module.exports = defineConfig({
  timeout: 60000,
  expect: { timeout: 12000 },
  use: {
    baseURL,
    actionTimeout: 8000,
    launchOptions: { executablePath: process.env.PUPPETEER_EXECUTABLE_PATH },
  },
  webServer: {
    timeout: 120000,
    command: 'npm --prefix .. run build && npm --prefix .. run preview -- --host 127.0.0.1 --port 4173 --strictPort',
    url: baseURL,
    env: {
      VITE_FIREBASE_API_KEY: 'test-only',
      VITE_FIREBASE_AUTH_DOMAIN: 'test.invalid',
      VITE_FIREBASE_PROJECT_ID: 'test',
      VITE_FIREBASE_APP_ID: 'test',
      VITE_API_BASE_URL: baseURL,
    },
  },
});
