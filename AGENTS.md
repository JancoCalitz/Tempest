# Agent instructions — Tempest

The product direction and full roadmap live in [TEMPEST_PROJECT_PLAN.md](TEMPEST_PROJECT_PLAN.md). Read it before making changes. This file captures the working rules; if the two ever conflict, ask the owner.

## How to work

- Inspect the relevant files before editing. Never overwrite, delete or rename something without understanding its purpose.
- Work in small, reviewable steps within the current roadmap phase. Do not implement future phases early.
- After each change run `npm run typecheck`, `npm run lint`, `npm test` and `npm run build`, and fix regressions you caused. Never commit if any of them fail.
- On Windows, run the tests from a path with an upper-case drive letter (`C:\…`). From `c:\…` Vitest 5 fails every file with "failed to find the current suite", "failed to find the runner" or "reading 'config'".
- The CesiumJS globe needs real WebGL, so it is mocked in unit tests. Check globe changes in a real browser.
- Do not claim a feature works unless it is implemented and tested.
- If a requirement is ambiguous or a provider/API has changed, explain it and propose the safest option before choosing.
- Keep dependencies purposeful; never add two libraries that solve the same problem.

## Git

- Commit identity for this repo: `Janco Calitz <calitzjanco@gmail.com>` (set in local git config). No AI co-author trailers or attribution of any kind.
- Every commit gets its own branch (`feat/…`, `fix/…`, `chore/…`, `docs/…`). Flow: branch from `main` → commit → push the branch → `git merge --no-ff` into `main` → push `main`.
- At the end of each phase, stop and summarise what was done, name the next phase, and wait for approval.

## Secrets

- Never commit `.env` or any token. Only `.env.example` (with blank values) is tracked.
- The Cesium ion token is read from `import.meta.env.VITE_CESIUM_ION_TOKEN` and injected in CI from the `CESIUM_ION_TOKEN` repository secret. Never hard-code or log it.

## Data honesty

- Distinguish observations, model forecasts, nowcasts, derived risk and official warnings. Label source, issue/valid time and coverage.
- Never fake radar or weather imagery. Never treat missing data as zero.
- Show "Weather data by Open-Meteo.com" (linked) wherever Open-Meteo data appears.

## Design

- Dark, instrument-like UI built on the tokens in `src/styles/tokens.css`. CSS Modules only.
- Avoid generic "AI" UI: no purple/indigo gradients, glows, glassmorphism, nested cards, emoji icons, eyebrow-label spam or marketing copy.
- Every interactive component needs hover, focus-visible and disabled states; every data view needs loading, empty and error states.
- Respect `prefers-reduced-motion`; never communicate meaning by colour alone.
