// The suites mock firebase-admin. Never use developer credentials in unit tests.
delete process.env.GOOGLE_APPLICATION_CREDENTIALS;
delete process.env.FIREBASE_SERVICE_ACCOUNT_BASE64;
process.env.FIREBASE_SERVICE_ACCOUNT_JSON = '{}';
