# Repository Guidelines

## Project Structure & Module Organization
`src/` contains the React/TypeScript client and reusable UI components; `server/` contains the Bun API and its colocated tests (`*.test.ts`). Shared code lives in `lib/`, Solidity contracts and Foundry tests in `contracts/`, and static assets in `public/`. Use `docs/` for architecture and product notes, `scripts/` for verification and repository tooling, and `deploy/` for deployment configuration.

## Build, Test, and Development
Use Node.js 22.23.2 and Bun 1.4.2. Run `npm ci` to install the locked dependencies. `npm run start` starts the Vite client, API, and Arc indexer for local development. `npm run test` runs the Bun server test suite; `npm run contracts:test` runs Foundry contract tests. Before proposing changes, run `npm run verify`; it runs the repository guard, lint, TypeScript check, server tests, and production build.

## Coding Style & Naming
Follow the surrounding TypeScript/React style; no formatter script is defined. Run `npm run lint` (Oxlint) and keep UI copy explicit in both Turkish and English. Preserve responsive layouts and established wallet-signing and payment-state boundaries. Name server tests after the feature, for example `server/paymentReceipt.test.ts`.

## Testing Guidelines
Add or update focused tests with behavior changes. Financial-flow tests should cover amount precision, duplicate native/ERC-20 evidence, failed or unknown outcomes, recipient/network identity, and account isolation. Tests use isolated databases and mocked providers; do not use production data or perform live wallet signing in CI.

## Commits and Pull Requests
Recent commits use short imperative summaries (for example, “Add …”); scoped Conventional Commit prefixes also appear, such as `feat(terminal): …`. Keep commits focused. A pull request should explain the behavior change, list verification commands and results, link relevant context, and include screenshots for visible UI changes. Update documentation when behavior or operational boundaries change.

## Security & Configuration
Start from `env.example` and keep secrets in local environment files. Never commit credentials, `.env` files, databases, deployment archives, or private operational notes. Do not enable external integrations, webhooks, or real-money actions as part of tests.
