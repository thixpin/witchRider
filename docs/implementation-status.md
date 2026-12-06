# Implementation status

Feature: `specs/001-witchrider-mvp` (tasks T001–T177). Only results that were actually run are recorded here.

## Progress

| Phase | Tasks | Status |
|---|---|---|
| 1 Setup | T001–T010 | done |
| 2 Foundational | T011–T025 | done |
| 3 US1 Keyboard flight | T026–T043 | done |
| 4 US2 Camera setup | T044–T068 | done |
| 5 US3 Tracking loss | T069–T077 | done; camera control drives flight after calibration |
| Added: FR-026 camera mini preview | T141–T142 | done |
| 6 US4 Exploration | T078–T089 | done: seeded world (terrain, city, river valley, forest, mountains, sky, rings), Free Flight |
| 7 US5 Checkpoint race | T090–T099 | done: countdown, ordered ring crossing, missed-ring warning, results screen |
| 8 US6 Time trial | T100–T105 | done: best valid time kept across reloads, debug override invalidates |
| 9 US7 Settings, a11y, audio | T106–T117 | done: Settings and Controls screens, settings store, procedural audio, notices, HUD readability measured |
| Added: rider, speed, low course, favicon | T143–T148 | done: FR-027–FR-030 |
| Added: Yangon city, Ring Hunt, gems, map cache, landmarks | T149–T166, T168, T169 | done: FR-031–FR-040, arrow keys, speed control |
| Added: People's Park start, archetypes, stupa, street life, rider detail | T170–T177 | done: FR-027, FR-028, FR-041–FR-046; SC-013 partial (p95 frame 18.6 ms) |
| 10 US8 Delivery | T118–T131 | partial: CI/CD and deployment live; T118, T126–T129 pending |

## Check results

| Date | Command | Result |
|---|---|---|
| 2026-12-05 | `npm run lint`, `npm run typecheck` | pass |
| 2026-12-05 | `npm test` (Vitest) | 7 files, 38 tests pass |
| 2026-12-05 | `npm run test:e2e` (Playwright, Chromium headless, SwiftShader) | 1 test pass (keyboard-flight) |
| 2026-12-05 | `npm run build` | pass; production bundle has no `__witchrider` test hook |
| 2026-12-05 | Phase 4: `npm run lint`, `npm run typecheck` | pass |
| 2026-12-05 | Phase 4: `npm test` | 14 files, 84 tests pass |
| 2026-12-05 | Phase 4: `npm run test:e2e` | 10 tests pass (keyboard-flight, camera-failure ×5, camera-lifecycle ×3, camera-calibration) with fake media and the e2e pose stub |
| 2026-12-05 | Phase 4: `npm run build` | pass; MediaPipe in a lazy chunk (154 kB); no `__witchrider` or `__poseStubValue` in `dist/` |

| 2026-12-05 | Phase 5: `npm run lint`, `npm run typecheck`, `npm run build` | pass; no test hooks in `dist/` |
| 2026-12-05 | Phase 5: `npm test` | 17 files, 108 tests pass (incl. tracking-status, stale-samples, loss-no-acceleration) |
| 2026-12-05 | Phase 5: `npm run test:e2e` | 12 tests pass; camera-flight and camera-calibration repeated 5× each, all pass |
| 2026-12-05 | FR-026: `npm test` | 18 files, 114 tests pass; only `world-seed.test.ts` (T078, written test-first for Phase 6) fails to import |
| 2026-12-05 | FR-026: `npm run test:e2e` | 15 tests pass, incl. camera-pip ×3 |
| 2026-12-05 | FR-026: `npm run lint`, `npm run typecheck` | pass except `tests/unit/world-seed.test.ts` (missing Phase 6 module) |
| 2026-12-05 | FR-026: `npm run build` | pass; `dist/` has no `window.__witchrider` hook or pose stub (only the `__witchrider_probe__` storage probe key) |
| 2026-12-05 | Phase 6: `npm run lint`, `npm run typecheck`, `npm run build`, `check-pages-limits` | pass (8 files, ~21.8 MB) |
| 2026-12-05 | Phase 6: `npm test` | 21 files, 141 tests pass (world seed hash, course validity for 3 seeds) |
| 2026-12-05 | Phase 6: `npm run test:e2e` | 17 tests pass |
| 2026-12-05 | Phases 7–9 + T143–T148: `npm run lint`, `npm run typecheck`, `npm run build`, `check-pages-limits` | pass (9 files, 21,840,153 bytes) |
| 2026-12-05 | Phases 7–9 + T143–T148: `npm test` | 30 files, 187 tests pass |
| 2026-12-05 | Phases 7–9 + T143–T148: `npm run test:e2e` | 27 tests pass (3 local workers), incl. race, time trial, settings, keyboard a11y, HUD readability at 1280×720 and 1920×1080 |

| 2026-12-05 | T170–T177: `npm run lint`, `npm run typecheck` | pass |
| 2026-12-05 | T170–T177: `npm test` | 44 files, 359 tests pass |
| 2026-12-05 | T170–T177: `npm run test:e2e` | 31 tests pass (3 local workers) |
| 2026-12-05 | T130 clean clone of `517aa0a` (Node 24.22.2, npm 11.19.1): `npm ci`, `npm run lint`, `npm run typecheck`, `npm test`, `npm run test:e2e`, `npm run build` | all pass: 45 files / 376 unit tests, 35 e2e tests |

## Deployment

| Date | Check | Result |
|---|---|---|
| 2026-12-05 | GitHub secrets `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID` (repository and `production` environment) | present (names only checked) |
| 2026-12-05 | `dig @1.1.1.1 witchrider.thixpin.me` | resolves (Cloudflare zone, proxied); HTTPS certificate valid, HTTP → HTTPS 301; origin 522 until first deploy |
| 2026-12-05 | PR #1 CI run 47493438543 | `verify` pass; `deploy-preview` pass → https://001-witchrider-mvp.witchrider.pages.dev; smoke test vs preview 4/4 pass (local) |
| 2026-12-05 | Push to `main` (merge `37593bc`), CI run 47493876557 | `deploy-production` uploaded; first smoke run failed: Cloudflare Web Analytics on the `thixpin.me` zone injected `beacon.min.js` (blocked by CSP). Maintainer disabled Web Analytics; job re-run: pass |
| 2026-12-05 | `BASE_URL=https://witchrider.thixpin.me npm run test:smoke` | 4/4 pass; no analytics beacon in served HTML |
| 2026-12-05 | GitHub repo settings | default branch `main`; `main` protected (PR + `verify`); `production` environment limited to `main` |
| 2026-12-05 | `tests/e2e/static-build.spec.ts` (production CSP applied in browser) | pass: CSP enforced, menu and real pose model work |

## Hardware and performance

Physical camera checks: unverified.

Performance (SC-013), measured 2026-12-05 on the maintainer's Apple M5 (Chromium via Playwright, ANGLE Metal, 1920×1080, Medium quality, headed), 30 s autopilot Ring Hunt from the People's Park start:

| Measure | Result |
|---|---|
| Average frame rate | 60.0 FPS (display vsync cap; headroom unmeasured) |
| Frame time p95 / worst per 5 s window | 18.6 ms / 18.7 ms (target p95 ≤ 18 ms: missed by 0.6 ms) |
| Draw calls | 175–214 (target ≤ 260) |
| Triangles | 631k–755k |
| JS heap | 146–170 MiB (GPU memory and process RAM unmeasured) |
| Loaded chunks / geometries | plateau at 41 chunks, ~635 geometries (far chunks are evicted) |
| Map size | 169 chunks 1,951 KiB + manifest 73 KiB ≈ 1.98 MiB raw, ~634 KiB gzipped |

High and Low quality, measured the same way: see [performance.md](performance.md). All three qualities hold 60 FPS with no frame over 18.8 ms; High uses 366–405 draw calls because of its shadow pass.

The e2e browser uses software rendering (SwiftShader) and draws the city at 3–5 FPS; e2e builds let the fixed-step simulation catch up by up to 30 steps per frame (production keeps 5), and the camera specs start at Low quality so tracking timings hold.

## Known limitations

- Graphics quality changes fog, draw distance and pixel ratio live; tree density and antialiasing apply after a reload.
- Prop markers (FR-012) are wired (T140): Settings colour pair, marker ranges in calibration, wrist fallback. Automated tests cannot show coloured markers (fake camera test pattern), so marker detection on a real camera is unverified.
- Main bundle is ~579 kB (Three.js); Vite warns about chunk size. Not yet optimised.
- Real MediaPipe model loading is covered by `tests/e2e/camera-model.spec.ts` (fake camera, headless Chromium): model and WASM load with HTTP 200 from this origin, `.wasm` is `application/wasm`, inference runs, no console errors. Pose accuracy with a real camera and person: unverified.
- Inference runs on the main thread; the optional worker (R-02) is deferred, its benefit unmeasured.
