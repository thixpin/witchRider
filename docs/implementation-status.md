# Implementation status

Feature: `specs/001-witchrider-mvp` (tasks T001–T139). Only results that were actually run are recorded here.

## Progress

| Phase | Tasks | Status |
|---|---|---|
| 1 Setup | T001–T010 | done |
| 2 Foundational | T011–T025 | done |
| 3 US1 Keyboard flight | T026–T043 | done |
| 4 US2 Camera setup | T044–T068 | done (flight still keyboard-controlled until Phase 5) |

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

## Hardware and performance

Physical camera checks: unverified. Performance: unmeasured. See `docs/manual-camera-checklist.md` and `docs/performance.md` once created.

## Known limitations

- US1 uses a placeholder flat scene until US4 adds the seeded world.
- Main bundle is ~579 kB (Three.js); Vite warns about chunk size. Not yet optimised.
- Real MediaPipe model loading and inference are not covered by automated tests (e2e uses the pose stub); unverified in a browser with a real camera.
- Inference runs on the main thread; the optional worker (R-02) is deferred, its benefit unmeasured.
- Pose model license is recorded as Apache-2.0 but not yet checked against the model card (`docs/licenses.md`).
- Prop marker detection exists (`src/tracking/marker-detector.ts`) but is not wired: there is no marker color setting yet.
