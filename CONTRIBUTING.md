# Contributing to ShipProof

Thanks for helping make release checks safer. Small, focused pull requests are very welcome.

## Setup

```bash
git clone https://github.com/mohmad-dev/shipproof.git
cd shipproof
npm install
npm test
npm run build
```

Node.js 18 or newer is required. ShipProof has zero runtime dependencies — please keep it that way; new checks should use only the Node.js standard library.

## Good places to start

- Add a new audit check (git, manifest, docs, security, or ci) with tests for both the passing and failing case.
- Improve a finding message so it tells the user exactly how to fix the problem.
- Add a usage example (GitLab CI, pre-commit, monorepo) to the README.
- Look for issues labeled `good first issue`.

## Pull request rules

- One change per pull request, with a clear title and a short explanation of why.
- Every behavior change needs a test. Run `npm test` and `npm run build` before pushing; CI must be green.
- Keep receipts deterministic: the same repository state must produce the same `receiptHash`.
- Never paste real secrets, tokens, or `.env` contents into issues, tests, or fixtures. Use obviously fake values (for example `sk_live_FAKE...`) and make sure findings stay redacted (`****`).
- By contributing you agree your work is licensed under the MIT License.

Questions or ideas are welcome as issues — describing the release problem you hit helps more than a feature name alone.
