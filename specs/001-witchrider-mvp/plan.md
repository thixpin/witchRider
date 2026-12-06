# Implementation Plan: WitchRider MVP

**Branch**: `001-witchrider-mvp` | **Date**: 2026-12-05 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/001-witchrider-mvp/spec.md` (FR-001–FR-025, SC-001–SC-010); source prompt `WitchRider-Codex-Prompt.md`.

## Summary

A static, browser-only 3D broom-flying game. Keyboard and an opt-in webcam (pose landmarks plus optional colored prop markers) feed one normalized `ControlState`; a fixed-step arcade flight simulation drives a Three.js chase-camera view of a seeded city/valley/forest/mountain world with ordered checkpoint rings. Modes: Free Flight, Checkpoint Race, Time Trial. Inference runs at its own 15–30 Hz cadence, decoupled from rendering. All frames and landmarks stay in memory; only settings and scores persist in localStorage. Delivered as a `dist/` bundle on Cloudflare Pages (Free plan) at https://witchrider.thixpin.me, deployed with Wrangler from GitHub Actions after all checks pass, at $0/month.

## Technical Context

**Language/Version**: TypeScript (strict, `noUncheckedIndexedAccess`), ES2022 target; Node.js current LTS for tooling

**Primary Dependencies**: Vite (build/dev), Three.js (WebGL2 renderer), `@mediapipe/tasks-vision` Pose Landmarker (model + WASM served locally). No UI framework, no physics engine, no OpenCV.js (see [research.md](./research.md) R-01, R-07). Exact versions pinned at install and locked in `package-lock.json`.

**Storage**: `localStorage` only, versioned JSON for settings and best times ([contracts/storage.md](./contracts/storage.md)); in-memory fallback when unavailable or corrupt

**Testing**: Vitest (unit/integration, synthetic fixtures), Playwright (browser e2e with mocked `getUserMedia` and mocked pose provider, plus a post-deploy smoke test), ESLint + `tsc --noEmit`, all run in GitHub Actions

**Hosting & CI/CD**: Cloudflare Pages Free plan (project `witchrider`, custom domain `witchrider.thixpin.me`, automatic HTTPS), Direct Upload with Wrangler (pinned devDependency) from GitHub Actions; previews for same-repo PRs; see [research.md](./research.md) R-12–R-15 and [contracts/deployment.md](./contracts/deployment.md)

**Target Platform**: Desktop browsers with WebGL2 and a secure context: latest Chrome/Edge (primary), Firefox and Safari (best effort, camera verified only where tested). Mobile out of scope.

**Project Type**: Single-page static web application (client only)

**Performance Goals**: 60 FPS render on a capable desktop at High quality; usable 30 FPS at Low; inference 15–30 Hz without blocking render; tracking-to-control latency measured and shown in debug panel. All figures are measured and recorded, not guaranteed (SC-004).

**Constraints**: $0/month hosting and CI (free plans only, limits checked in CI); no backend, telemetry, remote assets or paid APIs at runtime; no camera data leaves the page or reaches storage; DPR capped per quality preset; stale frames dropped, never queued; tracking loss can never increase speed

**Scale/Scope**: One seeded map (~4 regions), one ring course, 3 modes, ~8 screens (menu, mode select, calibration wizard, controls, settings, HUD, pause, results)

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-checked after Phase 1 design.*

| Principle | Gate | Pre-design | Post-design | Where enforced |
|---|---|---|---|---|
| I. Local camera privacy | Session-only camera consent at a shared activation gate; saved mode is a preference; frames/landmarks memory-only; tracks stopped on exit, control switch and page hide | PASS | PASS | `contracts/input-provider.md` lifecycle; `contracts/storage.md` allow-list; e2e: no-frame-egress + track-stop tests; CSP `connect-src 'self'`, `Permissions-Policy: camera=(self)`; Cloudflare Web Analytics off |
| II. Seated physical safety | Seated, small motions only; keyboard covers every mode; stale → slow, sustained loss → pause + deliberate resume | PASS | PASS | Calibration ranges capped (`data-model.md` CalibrationProfile); `contracts/tracking-status.md` state machine |
| III. Deterministic verification | Simulation and tracking transforms testable with synthetic input; automated vs hardware checks separated | PASS | PASS | Pure modules in `src/flight`, `src/tracking`, `src/gameplay`; `MockProvider`; `docs/manual-camera-checklist.md` |
| IV. Responsive and accessible play | Render/inference decoupled; quality + reduced-motion controls; keyboard menus; readable feedback | PASS | PASS | Inference loop separate from rAF (R-02); settings schema; Playwright keyboard-only menu test |
| V. Maintainable delivery | Strict types, local assets, reproducible build, traceability, justified deps only | PASS | PASS | Lockfile + `npm ci` in CI; 2 runtime deps; Wrangler is a dev-only dependency justified by deployment; deploys only after all checks pass; requirement→task→test matrix in `tasks.md` and `docs/traceability.md` |

No violations; Complexity Tracking is empty.

## Architecture

```mermaid
flowchart TD
    CAM[getUserMedia] --> POSE[Pose Landmarker 15-30 Hz]
    CAM --> MARK[Marker detector, optional]
    POSE --> FUSE[Calibration + confidence fusion]
    MARK --> FUSE
    FUSE --> FILT[Dead zone / hysteresis / One Euro / clamp]
    FILT --> TS[TrackingStatus machine]
    TS --> CS[ControlState]
    KB[Keyboard] --> CS
    CS --> SIM[Fixed 60 Hz flight sim]
    SIM --> COL[Collision + respawn]
    SIM --> RACE[Ring crossing + race/trial state]
    SIM --> R3D[Three.js world + chase camera, interpolated]
    RACE --> HUD[DOM HUD + audio]
    TS --> HUD
```

Key decisions (details and alternatives in [research.md](./research.md)):

- **One input contract**: `InputProvider` → `ControlState` ([contracts/input-provider.md](./contracts/input-provider.md)). Keyboard, Webcam and Mock providers are interchangeable; the simulation never knows the source.
- **Camera mapping**: steer = torso lean (shoulder-midpoint vs hip-midpoint angle, normalized by torso length); pitch = wrist height (or prop marker height when confident) relative to calibrated neutral; throttle = automatic cruise with a speed preset. No throttle gesture in MVP.
- **Camera activation**: One application-level gate handles calibration, Settings and deliberate resume. Consent is memory-only. On reload, use keyboard until the player explicitly opts in, even when Settings displays a saved camera preference.
- **Tracking loss**: camera samples can drive flight only after the flight loop enforces loss effects, pause and deliberate resume. Use an explicit state machine with 300 ms stale and 1.5 s lost thresholds, deliberate resume only ([contracts/tracking-status.md](./contracts/tracking-status.md)).
- **Simulation**: fixed 60 Hz step, max 5 catch-up steps, render interpolation; swept-sphere collision against simple volumes; respawn at last passed ring.
- **Rings**: segment–plane crossing test per step, within radius, in order, single count per ring ([research.md](./research.md) R-06).
- **Determinism**: seeded PRNG for world and course; simulation takes `(state, control, dt)` and returns new state.

## Project Structure

### Documentation (this feature)

```text
specs/001-witchrider-mvp/
├── plan.md              # This file
├── research.md          # Phase 0: decisions and defaults
├── data-model.md        # Phase 1: entities, validation, state
├── quickstart.md        # Phase 1: run + validation guide
├── contracts/
│   ├── input-provider.md    # InputProvider / ControlState
│   ├── tracking-status.md   # tracking-loss state machine
│   ├── storage.md           # localStorage schema + recovery
│   └── deployment.md        # CI/CD pipeline, secrets, headers, domain
└── tasks.md             # Phase 2 ($speckit-tasks, not created here)
```

### Source Code (repository root)

```text
index.html
src/
├── main.ts
├── app/          # lifecycle, screen router, game loop, visibility pause
├── config/       # tuning constants, quality presets
├── input/        # InputProvider, KeyboardProvider, WebcamProvider, MockProvider, camera session
├── tracking/     # pose mapping, marker detector, calibration, filters, inference loop, TrackingStatus machine (no DOM)
├── flight/       # FlightState, step(), collision (incl. oriented boxes), respawn, rider animation (no DOM, no Three.js)
├── render/       # Three.js-only views moved out of flight/: chase camera, rider model
├── world/        # seeded PRNG, terrain, Yangon map types and spots (pure), map streamer (pure), chunk meshes, landmarks, facades, river/valley, forest, sky, rings
├── gameplay/     # modes (free/race/trial/hunt), ring crossing, race state, ring hunt, gems, scoring
├── persistence/  # storage adapter, schema, migration, memory fallback, map chunk cache (Cache Storage + SHA-256)
├── ui/           # menus, consent, calibration wizard, camera error, debug panel, flight camera preview (PiP), HUD, settings, pause, results, a11y helpers
└── audio/        # wind, chime, collision, volume/mute (starts on user gesture)
.github/
└── workflows/
    └── ci.yml                 # verify → deploy-preview / deploy-production → smoke
wrangler.toml                  # Pages project name + build output dir
scripts/
├── copy-mediapipe-assets.mjs  # postinstall: model + WASM into public/models
├── check-pages-limits.mjs     # CI: fail if dist/ exceeds Pages Free file limits
├── bake-yangon-map.mjs        # maintainer only: OSM (cached download) → public/maps/yangon/ chunks + manifest
└── yangon-landmarks.json      # curated landmark overrides (R-21)
public/
├── _headers                   # cache, CSP, Permissions-Policy, HSTS (copied into dist/)
├── models/       # pose_landmarker model + MediaPipe WASM (local, licensed)
└── maps/yangon/  # baked map: manifest.json + <i>_<j>.json chunks (© OpenStreetMap contributors, ODbL)
tests/
├── unit/         # filters, calibration, mirroring, status machine, flight, collision, rings, storage
├── integration/  # provider → sim → race with MockProvider and fixtures
├── fixtures/     # synthetic landmark/marker sequences (no real recordings)
├── smoke/        # post-deploy checks against a deployed URL
├── support/      # test helpers, e.g. course autopilot
└── e2e/          # Playwright: menus, keyboard race, pause/resume, denied camera, model failure, settings, no-egress
docs/
├── architecture.md
├── calibration.md
├── deployment.md            # Cloudflare Pages, domain/DNS/HTTPS, GitHub secrets, rollback, free-tier limits
├── manual-camera-checklist.md
├── performance.md           # measured FPS/inference with device/browser, or "unmeasured"
├── traceability.md          # FR/SC → tasks → tests
├── implementation-status.md
└── licenses.md
```

**Structure Decision**: Single client-only project at the repository root, laid out by domain (`input`, `tracking`, `flight`, `world`, `gameplay`, `ui`). `tracking/`, `flight/` and `gameplay/` contain no DOM or Three.js imports so they run under Vitest with synthetic input (Principle III).

## Delivery Phases (input to `$speckit-tasks`)

| Phase | Scope | Exit gate | Requirements |
|---|---|---|---|
| 1 | Scaffold, lint/typecheck/test scripts, CI verify job, minimal scene, KeyboardProvider, game loop | `npm ci && npm run lint && npm run typecheck && npm test && npm run build` green locally and in GitHub Actions | FR-001 (partial), FR-008 (partial), FR-009, FR-020 (partial), SC-003 |
| 2 | Camera POC: consent, preview + mirror, pose, marker detector, calibration wizard, filters, status machine, debug panel, fixtures | Synthetic loss/stale tests and integrated pause/resume tests pass before camera flight is enabled; mocked denied/model-failure keeps keyboard | FR-002, FR-003, FR-009–FR-012, FR-018, FR-019, SC-002, SC-005, SC-006 |
| 3 | Flight sim, chase camera, procedural rider/broom, collision, respawn; both providers drive the same sim | Timestep stability, bounds, tunneling tests pass | FR-001, FR-013–FR-015 |
| 4 | Seeded world (city, river valley, forest, mountains), rings, course, free flight | Same seed → same scenery hash; course geometry test | FR-004 |
| 5 | Race, Time Trial, HUD, menus, settings, persistence, audio, accessibility | Automated keyboard course run passes | FR-005–FR-007, FR-016, FR-017, FR-020, FR-021 (optional), SC-001, SC-007 |
| 6 | Profiling, e2e suite, manual checklist, Cloudflare Pages deploy pipeline, custom domain, deployment docs, licenses | All SC-003 commands green in CI; production smoke test passes on https://witchrider.thixpin.me; `docs/performance.md` filled | FR-008, FR-022–FR-025, SC-003, SC-004, SC-008–SC-010 |
| 7 | Polish, regressions, README, final status report | Traceability matrix complete; unverified hardware checks marked | all |
| 8 | Yangon city (added 2026-12-05; the procedural city and the seeded course generator are retired, the course comes from the baked map): bake script and chunks, oriented-box colliders, map cache and streaming with the hold rule, building styles and landmarks, 12 km world, Ring Hunt, secret gems, vanishing rings, Yangon race course, OSM attribution; `flight/` purity restored | Map-spot clearance and hunt/gem tests pass on the baked data; cache revalidation e2e; autopilot finishes the Yangon course; all existing checks green | FR-031–FR-040, SC-011, SC-012, FR-004, FR-029, SC-005 |
| 9 | City life and rider detail (added 2026-12-05): People's Park start facing Shwedagon, building archetypes with stepped tiers (shared tier boxes for meshes and colliders), Shwedagon stupa, street trees/lamps/signboards, instanced traffic and pedestrians, township/street HUD, faster flight, detailed rider (cloak, bristles, hat). Not built: a same-origin visitor counter — it would need a Pages Function/Worker and storage, which the constitution forbids | Tier/collider and clearance tests on the rebaked data; stupa colliders enclose the profile; traffic ≤ 4 draw calls; perf measured (SC-013); all existing checks green | FR-027, FR-028, FR-041–FR-046, SC-013 |

## Spec alignment

The spec was updated on 2026-12-05 to carry everything this plan designs: FR-009–FR-022, SC-005–SC-007, Edge Cases, Key Entities and Assumptions. The defaults in [research.md](./research.md) (R-04, R-06, R-08) are recorded as spec Assumptions, and FR-018 adds camera shutdown on control switch (constitution I).

## Complexity Tracking

No constitution violations to justify.
