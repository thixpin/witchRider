# AGENTS.md

Guidance for coding agents (Codex, Claude Code and others) working in this repository.

## Project

WitchRider: a browser-only 3D arcade broom-flying game for desktop. Players fly with the keyboard or, optionally, with a webcam and a broom-shaped prop while seated. Static site on Cloudflare Pages at https://witchrider.thixpin.me.

Stack (planned): strict TypeScript, Vite, Three.js (WebGL2), MediaPipe Tasks Vision Pose Landmarker (model and WASM served locally), Vitest, Playwright, ESLint, Wrangler, GitHub Actions.

## Source of truth

This project uses GitHub Spec Kit. Read these before changing anything:

| File | What it holds |
|---|---|
| `.specify/memory/constitution.md` | Non-negotiable principles (privacy, seated safety, deterministic tests, accessibility, maintainability) |
| `specs/001-witchrider-mvp/spec.md` | User stories, requirements (FR-###) and success criteria (SC-###) |
| `specs/001-witchrider-mvp/plan.md` | Architecture, folder layout, delivery phases |
| `specs/001-witchrider-mvp/research.md` | Decisions with tuning values (R-01 … R-15) |
| `specs/001-witchrider-mvp/data-model.md` | Entities and validation rules |
| `specs/001-witchrider-mvp/contracts/` | Input provider, tracking-status state machine, storage, deployment pipeline |
| `specs/001-witchrider-mvp/tasks.md` | Ordered tasks T001–T136 with file paths and test-first order |
| `specs/001-witchrider-mvp/quickstart.md` | Run and validation guide |

Spec Kit skills are installed for Codex in `.agents/skills/` (invoke as `$speckit-plan`) and for Claude Code in `.claude/skills/` (invoke as `/speckit-plan`). Available: `speckit-specify`, `speckit-clarify`, `speckit-plan`, `speckit-tasks`, `speckit-analyze`, `speckit-checklist`, `speckit-implement`, `speckit-converge`, `speckit-taskstoissues`, `speckit-constitution`. Use them for their stages. `speckit-analyze` requires `tasks.md` to exist.

## Workflow rules

- When scope changes, update `spec.md`, then `plan.md`/contracts, then `tasks.md` **before** changing code, and keep FR/SC → task → test traceability (`docs/traceability.md`).
- Implement tasks in `tasks.md` order. Write each story's tests first and see them fail.
- Mark a task `[x]` only with evidence: a passing test or a recorded check. Never claim a command, test, hardware check or performance number that was not actually run or measured; write "unverified" or "unmeasured" instead.
- Keep the app runnable at every checkpoint and update `docs/implementation-status.md`.
- Make the smallest change that satisfies the task; follow existing patterns; add a dependency only with a demonstrated need.

## Commands (once Phase 1 scaffolding exists)

```bash
npm ci
npm run dev
npm run lint
npm run typecheck
npm test            # Vitest unit + integration
npm run test:e2e    # Playwright with mocked camera and pose model
npm run build       # dist/
npm run test:smoke  # BASE_URL=<deployed url>
```

Run the smallest relevant check while working and the full set before finishing a story.

## Hard constraints

- **Camera privacy**: camera is opt-in; frames, landmarks and calibration stay in memory and are never stored, uploaded or logged. Stop all tracks on exit, switching to keyboard, or hiding the page. No telemetry, no Cloudflare Web Analytics.
- **Seated safety**: only small, comfortable seated movements. Tracking loss must never increase speed; sustained loss pauses and only a deliberate player action resumes.
- **Keyboard** must support every game mode.
- **Determinism**: `src/tracking/`, `src/flight/` and `src/gameplay/` contain no DOM or Three.js imports so they can be tested with synthetic input.
- **No remote assets or paid APIs at runtime**; all assets are original, procedural, or licensed and recorded in `docs/licenses.md`.
- **$0/month hosting and CI**: Cloudflare Pages Free plan only; no Functions, Workers or paid add-ons.

## Deployment and infrastructure

- CI/CD is `.github/workflows/ci.yml`; see `specs/001-witchrider-mvp/contracts/deployment.md`.
- Do not create or change the Cloudflare project, custom domain, DNS, account settings or GitHub secrets, and do not run `wrangler pages deploy` against production, without explicit approval from the maintainer.
- Never commit secrets, API tokens or `.env` files.

## Git

- Work on the feature branch (`001-witchrider-mvp`), not `main`.
- Commit only when asked. Never push, force-push, rebase, reset or delete branches without explicit approval.
- Commit messages: short, single-line Conventional Commits (`docs: …`, `feat: …`, `fix: …`, `test: …`, `ci: …`).
- `WitchRider-Codex-Prompt.md` is excluded from git on purpose (`.git/info/exclude`); leave it untracked.
