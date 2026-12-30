# Production health

[Production health runs](https://github.com/piyushh62/Resuvio-AI/actions/workflows/production.yml) check the public site on pushes to main, hourly at minute 17 UTC and on manual runs from main. A push can reach Actions before hosting finishes deployment. Run the workflow again after deployment to check the new version.

Each service runs independently and retries once after ten seconds. The check allows 90 seconds per request for a cold start. It uses public GET requests without secrets, accounts or orders. It does not measure uptime between runs or verify a successful payment.

| Failed job | First checks |
| --- | --- |
| Frontend | Check the latest Vercel deployment and whether the HTML references an available JavaScript bundle. An HTML fallback for the bundle fails the check. |
| Backend | Check Render startup logs, the public credit limits response and CORS for the deployed frontend. Confirm that protected endpoints still reject anonymous requests and return rate limit headers. |
| Anonymous request returns 200 | Treat as a potential incident. Restrict the affected route, inspect access logs and follow [SECURITY.md](../SECURITY.md). Avoid posting responses publicly. |

The failure signal is a red GitHub Actions run. No email, SMS or external incident service is configured by this workflow.

## Reproduce with Node.js 22

From the repository root run the offline tests, then the public checks as needed.

```sh
node --test scripts/production.test.mjs
node scripts/production.mjs frontend
node scripts/production.mjs backend
```

## Tracked files

CI runs `git ls-files -z | node scripts/check-tracked.mjs` against the current index. It checks common environment and Firebase credential filenames, frontend build output, PEM private key markers and Google API key patterns. Keep public web configuration in hosting settings and use placeholders in examples. This check cannot assess historical exposure or revoke credentials. Review GitHub code and secret scanning alerts separately.
