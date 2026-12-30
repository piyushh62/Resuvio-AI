# Contributing to Resuvio-AI

Start with a small change you can verify. Please follow the [code of conduct](CODE_OF_CONDUCT.md). Send sensitive reports through the [security policy](SECURITY.md).

## First pull request

1. Search [issues](https://github.com/piyushh62/Resuvio-AI/issues) and [open pull requests](https://github.com/piyushh62/Resuvio-AI/pulls) for the same problem. Discuss larger changes before implementation.
2. Fork the repository, clone your fork and create a branch from the latest upstream main.

```sh
git clone https://github.com/YOUR-USERNAME/Resuvio-AI.git
cd Resuvio-AI
git remote add upstream https://github.com/piyushh62/Resuvio-AI.git
git fetch upstream
git switch -c fix/short-description upstream/main
```

3. Reproduce the problem with synthetic input. Add a regression test for a behavior change. Follow the existing TypeScript patterns and keep the change focused.
4. Run the relevant checks below. Review the staged diff with `git diff --cached`. Stage specific paths to avoid committing build output or personal configuration.
5. Commit with a descriptive subject such as `fix: preserve line breaks in the PDF summary`. Push with `git push -u origin HEAD` and open a PR against `piyushh62/Resuvio-AI:main`. Include the result before and after, test commands and any checks you skipped.

## Find the right files

| Change | Start here | How to check |
| --- | --- | --- |
| Form behavior and navigation | [Pages](frontend/src/pages) and [components](frontend/src/components) | Frontend tests and a keyboard walkthrough |
| API behavior | [Routes](backend/src/routes), [middleware](backend/src/middleware) and [controllers](backend/src/controllers) | Add cases in [backend tests](backend/src/tests) |
| PDF output | [Export controller](backend/src/controllers/export.controller.ts) | Verify downloaded text in [Playwright](frontend/e2e/resume.spec.cjs) |
| Setup instructions | [Getting started](docs/getting-started.md) | Try the commands from a clean checkout |

## Local checks

Run from the repository root using Node.js 22.12+ on the 22.x line. Each package has its own lockfile. For docs changes check relative links and preview Markdown. For application changes run the checks for the packages you touched.

```sh
npm --prefix frontend ci
npm --prefix frontend run lint
npm --prefix frontend run typecheck
npm --prefix frontend test
npm --prefix frontend run build
(cd frontend && node scripts/check-bundle.mjs)
```

```sh
npm --prefix backend ci
npm --prefix backend run lint
npm --prefix backend test
npm --prefix backend run build
```

For changes under backend/functions, run `npm ci`, `npm run lint` and `npm run build` in that directory too.

## Browser tests

Install frontend and backend dependencies and build the backend as above. Install Poppler for the `pdftotext` command (Ubuntu uses `poppler-utils`, macOS uses `brew install poppler`). Then run:

```sh
cd frontend/e2e
npm ci
npx playwright install --with-deps chromium
npm test
```

Leave port 4173 free. Playwright builds the frontend and starts a local preview. The suite simulates Firebase sign-in and checkout, runs the local PDF export handler and checks the resulting text. No live payment or production account is needed. For interactive development see [local setup](docs/getting-started.md).

## Review checklist

- Include redacted screenshots for visible changes and describe keyboard behavior.
- Keep request validation, authentication and credit checks on the server. Cover rejection paths as well as success.
- Never include access tokens, service accounts, real resumes or payment details in fixtures or logs.
- Update setup instructions when configuration changes. Check the Frontend and Backend jobs on your PR.

## Dependency updates and releases

Dependabot checks the app, Firebase Functions, browser tests and Actions each Monday at 09:00 Asia/Kolkata. Review npm major migrations separately. Dependency PRs use the regular CI checks.

The frontend build checks the total gzip size of entry scripts and module preloads. Run `npm run build` and then `node scripts/check-bundle.mjs` in `frontend` to check the 200 KiB limit. Third-party checkout scripts are excluded and load only on demand.

For a stable release, a maintainer pushes a new tag such as `v1.2.3` on a reviewed commit in `main`. The tag triggers the same frontend and backend checks as a PR. After both pass, CI verifies main ancestry and creates a GitHub Release with generated notes. Existing releases are left untouched. A branch push, a PR or a prerelease tag cannot publish a stable release. This workflow does not deploy Firebase or publish npm packages.
