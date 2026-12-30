# Resuvio-AI

Compare a resume with a job description, tailor the draft and export a PDF. Run the React editor and Express API locally or [open the hosted app](https://resuvio-ai.vercel.app/).

[![CI](https://github.com/piyushh62/Resuvio-AI/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/piyushh62/Resuvio-AI/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-175c57)](LICENSE)

[Product tour](docs/tour.mp4) · [Local setup](docs/getting-started.md) · [Contribute](CONTRIBUTING.md) · [Discussions](https://github.com/piyushh62/Resuvio-AI/discussions)

[![Resuvio resume editor and live preview. Open the video tour.](docs/tour.jpg)](docs/tour.mp4)

## Try it in a minute

1. Open the [keyword checker](https://resuvio-ai.vercel.app/) and choose **Try an example**. Select **react** to see the matching lines in both texts, then **node.js** to inspect a missing term. No account is needed for this step.
2. Sign in and choose **Build New Resume**. Start from scratch or bring in an existing resume. Edit the draft alongside the preview.
3. Choose **Save as PDF**. Check the exported text and layout before sending it to an employer.

The [recorded walkthrough](docs/tour.mp4) uses a fictional candidate and simulated sign-in. The local export service generates the PDF.

## What you can build

| Task | Where to start |
| --- | --- |
| Analyze a resume | Select a PDF, DOCX or saved draft in Analyze. A successful analysis uses one credit. Reopen the result for free or review suggestions in a separate Builder copy. |
| Adapt a resume to a role | Compare the job description and resume, then review suggested edits for accuracy. |
| Revise a draft | Edit sections in the builder, preview changes and return to saved workspaces. |
| Write a cover letter | Select a resume and use the target role to guide a first draft. |

AI suggestions can be wrong. Keep only claims you can support. Use fictional details when testing. Some hosted features have usage limits.

## Run the frontend checks

Use Node.js 22.12+ on the 22.x line and npm. These checks work without a Firebase service account or payment credentials.

```sh
git clone https://github.com/piyushh62/Resuvio-AI.git
cd Resuvio-AI/frontend
npm ci
npm run lint
npm run typecheck
npm test
npm run build
node scripts/check-bundle.mjs
```

For an interactive app, follow the [Firebase and backend setup](docs/getting-started.md). To run the sign-in and PDF download tests without cloud credentials, see [browser tests](CONTRIBUTING.md#browser-tests).

## Work on Resuvio

The [React and TypeScript frontend](frontend/src) talks to an [Express API](backend/src) that verifies Firebase identity tokens, saves workspaces in Firestore and handles model requests and exports.

- [Contributor guide](CONTRIBUTING.md) covers the first change, test commands and review process.
- [Report a bug or suggest a feature](https://github.com/piyushh62/Resuvio-AI/issues/new/choose). Use synthetic examples and redact personal information.
- [Report security concerns privately](SECURITY.md). Never post credentials or real resumes in issues.

[MIT license](LICENSE) · [Code of conduct](CODE_OF_CONDUCT.md) · [Support](SUPPORT.md)
