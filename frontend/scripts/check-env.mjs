// Check hosting settings before Vite loads any local .env files.
// The current Auth-only client can omit VITE_FIREBASE_APP_ID.
const required = [
  'VITE_API_BASE_URL',
  'VITE_FIREBASE_API_KEY',
  'VITE_FIREBASE_AUTH_DOMAIN',
  'VITE_FIREBASE_PROJECT_ID',
];
const missing = required.filter(name => !process.env[name]?.trim());
if (missing.length) {
  throw new Error('Missing deployment variables: ' + missing.join(', '));
}
