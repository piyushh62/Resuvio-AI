# Run Resuvio locally

For a first contribution you can [run the browser suite](../CONTRIBUTING.md#browser-tests) with test data. The steps below connect the app to your own development services.

## Install

Use Git, Node.js 22.12 or later in the 22.x line, and npm. Run these commands from the repository root after cloning.

```sh
npm --prefix frontend ci
npm --prefix backend ci
cp frontend/.env.example frontend/.env.local
cp backend/.env.example backend/.env
```

Copy the templates only on first setup. Preserve existing local settings. Use a separate development Firebase project with Email/Password sign-in enabled, a Firestore database and a registered web app. Check that localhost is authorized for sign-in.

## Configure the two processes

| File | Setting | Value |
| --- | --- | --- |
| frontend/.env.local | VITE_API_BASE_URL | http://localhost:3001 without a trailing /api |
| frontend/.env.local | VITE_FIREBASE_* | Copy the six web app settings from Firebase into the corresponding example fields. |
| backend/.env | PORT | 3001 |
| backend/.env | FRONTEND_URL | http://localhost:8080 |
| backend/.env | GOOGLE_APPLICATION_CREDENTIALS | Absolute path to a development service account JSON file stored outside this checkout |
| backend/.env | GEMINI_API_KEY | Development API key for AI features |

Use the same project on both sides. The backend also accepts FIREBASE_SERVICE_ACCOUNT_JSON or FIREBASE_SERVICE_ACCOUNT_BASE64 instead of a file. Configure only one. Never put admin credentials or model keys in VITE_ variables. Leave Razorpay settings empty unless testing checkout with sandbox credentials.

## Start

Run each command from the repository root in a separate terminal.

```sh
npm --prefix backend run dev
```

```sh
npm --prefix frontend run dev
```

Open [the API root](http://localhost:3001/) to check that Express started. Open [the app](http://localhost:8080/) and try the sample keyword comparison. Then create a development account and test the builder with invented data.

## Troubleshooting

- If Firebase initialization stops the server, check that the backend can read the configured file and that no other credential variable overrides it.
- If requests fail in the browser, match FRONTEND_URL to the exact browser origin, including the port. Restart both processes after changing variables.
- If PDF generation fails, verify that Puppeteer can launch Chrome. Install its browser from the backend directory with `npx puppeteer browsers install chrome`.
- Before committing, inspect `git status --short`. Keep environment files, generated build output and personal resumes out of commits.

[Back to the overview](../README.md) · [Run the checks](../CONTRIBUTING.md)
