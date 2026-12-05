---

description: "Task list for WitchRider MVP"
---

# Tasks: WitchRider MVP

**Input**: Design documents from `/specs/001-witchrider-mvp/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/, quickstart.md

**Tests**: Included. The spec requires automated unit and browser tests (FR-008, SC-001–SC-003, SC-005–SC-007) and the constitution requires synthetic-input verification (Principle III). Write each story's tests first and confirm they fail before implementing.

**Organization**: Tasks are grouped by user story (US1–US9 from spec.md) so each story can be built and tested on its own. Requirement IDs in parentheses give traceability; `docs/traceability.md` collects them.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependency on unfinished tasks)
- **[Story]**: User story the task belongs to (US1–US9)
- Paths are relative to the repository root (single project, see plan.md)

---

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: Project initialization and tooling (FR-008, SC-003)

- [X] T001 Create `package.json` (name `witch-rider`, `"type": "module"`, `engines.node` = current LTS) with scripts `dev`, `build`, `preview`, `lint`, `typecheck` (`tsc --noEmit`), `test` (Vitest), `test:e2e` (builds with `vite build --mode e2e`, then runs Playwright)
- [X] T002 Install pinned dependencies `three`, `@mediapipe/tasks-vision` and dev dependencies `typescript`, `vite`, `vitest`, `@playwright/test`, `eslint`, `typescript-eslint`, `@types/three`; commit `package-lock.json` (no other runtime dependencies, per plan)
- [X] T003 [P] Configure strict TypeScript with `strict`, `noUncheckedIndexedAccess`, ES2022 target in `tsconfig.json`
- [X] T004 [P] Configure ESLint with typescript-eslint recommended-type-checked rules in `eslint.config.js`
- [X] T005 [P] Configure Vite (WebGL2 target, `public/` assets, `e2e` mode define flag) in `vite.config.ts` and Vitest (node + jsdom environments, `tests/unit`, `tests/integration`) in `vitest.config.ts`
- [X] T006 [P] Configure Playwright (Chromium with `--use-fake-ui-for-media-stream` and `--use-fake-device-for-media-stream`, `webServer` = `vite preview` of the e2e build) in `playwright.config.ts`
- [X] T007 [P] Create `index.html`, `src/main.ts` and `src/styles.css` that mount an app root, a canvas and a DOM overlay
- [X] T008 [P] Extend `.gitignore` with `node_modules/`, `dist/`, `test-results/`, `playwright-report/`
- [X] T009 [P] Create `docs/implementation-status.md` and `docs/traceability.md` (FR/SC → tasks → tests table seeded from this file) (FR-022)
- [X] T010 [P] Create `.github/workflows/ci.yml` with the `verify` job from research.md R-13 (on `pull_request` to `main` and push to `main`; `permissions: contents: read`; Node from `engines`; npm and Playwright browser caches; `npm ci`, lint, typecheck, test, `playwright install --with-deps chromium`, `test:e2e`, build, upload `dist` artifact; actions pinned to commit SHAs). Steps for scripts that do not exist yet are added as their tasks land (FR-023)

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: Shared contracts, loop, rendering and storage that every story uses

**⚠️ CRITICAL**: No user story work starts until this phase is complete

- [X] T011 [P] Define tuning constants from research.md in `src/config/tuning.ts`: sim 60 Hz, max 5 catch-up steps, pitch limit ±35°, bank limit 45°, stale 300 ms, lost 1.5 s, resumable after 500 ms reliable, world 4000 m × 4000 m, altitude 5–600 m, edge warning 100 m
- [X] T012 [P] Define quality presets in `src/config/quality.ts`: Low/Medium/High DPR caps 1.0/1.5/2.0, shadows, draw distance, vegetation density, fog
- [X] T013 [P] Define `ControlState`, `TrackingStatus` and clamp/neutral helpers in `src/input/control-state.ts` per data-model.md: "steer [-1, 1]; negative = player's left", "pitch [-1, 1]; positive = climb", "throttle [0, 1]", "confidence [0, 1]; keyboard = 1", status ∈ `inactive | calibrating | tracking | stale | lost | resumable | error` (FR-009)
- [X] T014 [P] Define `InputProvider` and `InputError` union exactly as in contracts/input-provider.md in `src/input/input-provider.ts` (FR-009)
- [X] T015 [P] Implement `MockProvider` replaying scripted `{t, steer, pitch, confidence, reliable}` entries in `src/input/mock-provider.ts`
- [X] T016 [P] Implement seeded `mulberry32` PRNG in `src/world/prng.ts` with test `tests/unit/prng.test.ts`
- [X] T017 Write `tests/unit/game-loop.test.ts`: fixed 60 Hz steps, at most 5 catch-up steps per frame, interpolation alpha in [0, 1], large frame gaps do not explode
- [X] T018 Implement fixed-step accumulator loop with render interpolation in `src/app/game-loop.ts` (FR-013; depends on T017)
- [X] T019 [P] Implement WebGL2 renderer setup, resize, DPR cap from quality preset, and `dispose()` of geometries/materials/textures in `src/app/renderer.ts`
- [X] T020 [P] Implement screen router with focus management and a shared `aria-live` announcer in `src/app/screens.ts` and `src/ui/a11y.ts`
- [X] T021 [P] Define `Settings` type, defaults and per-field range validation (invalid fields reset individually) in `src/persistence/settings-schema.ts` per data-model.md
- [X] T022 Write `tests/unit/storage.test.ts` per contracts/storage.md: unavailable storage → memory store + one-time notice; corrupt JSON or unknown version → defaults + notice; partially invalid → only those fields reset; write failures caught; only keys `witchrider:settings` and `witchrider:best-times` used
- [X] T023 Implement versioned storage adapter with in-memory fallback and `migrate(fromVersion)` hook in `src/persistence/storage.ts` (depends on T022)
- [X] T024 [P] Implement page visibility handling (`visibilitychange` hidden and `pagehide` emit `pause` and `release-camera` events) in `src/app/visibility.ts` (FR-019)
- [X] T025 [P] Implement read-only test state hook (`window.__witchrider`) enabled only when built with `--mode e2e` and `?test=1`, never in production builds, in `src/app/test-hook.ts`

**Checkpoint**: Foundation ready; user stories can begin

---

## Phase 3: User Story 1 - Keyboard flight (Priority: P1) 🎯 MVP

**Goal**: Play with the keyboard: steer, pitch, boost, brake, pause, stay inside the world, collide and respawn safely.

**Independent Test**: Load the game, press Play, fly with A/D/W/S/Shift/Space, pause with Esc, hit an obstacle and respawn, using only the keyboard.

### Tests for User Story 1

- [X] T026 [P] [US1] Write `tests/unit/keyboard-provider.test.ts`: key mapping from contracts/input-provider.md, steer ramps over 150 ms, confidence 1, status `tracking`
- [X] T027 [P] [US1] Write `tests/unit/flight-step.test.ts`: same state after 1 s simulated at 30 and 144 render FPS; pitch ≤ ±35°, bank ≤ 45° with auto-level; boost and brake change speed within limits
- [X] T028 [P] [US1] Write `tests/unit/flight-bounds.test.ts`: position stays within 4000 m square and 5–600 m altitude; warning flag within 100 m of an edge; soft turn-back force applied (FR-001)
- [X] T029 [P] [US1] Write `tests/unit/collision.test.ts`: swept sphere at max boost speed cannot pass a 1 m thick box; hit multiplies speed by 0.4 and pushes out along normal; 3 hits within 3 s or below terrain triggers respawn at last passed ring (or spawn) facing next ring with 2 s invulnerability (FR-013, FR-014)
- [X] T030 [P] [US1] Write `tests/e2e/keyboard-flight.spec.ts`: menu → Play → steer/pitch change heading/altitude → Esc pauses → Resume continues from same state (FR-001, constitution II)

### Implementation for User Story 1

- [X] T031 [P] [US1] Implement `KeyboardProvider` in `src/input/keyboard-provider.ts` (FR-001)
- [X] T032 [P] [US1] Implement `FlightState` and `createFlightState()` in `src/flight/flight-state.ts` per data-model.md
- [X] T033 [US1] Implement pure `step(state, control, dt)` arcade model (speed-dependent turn rate, bounded pitch, visual bank, auto-level, drag, boost/brake) in `src/flight/step.ts` (depends on T032)
- [X] T034 [US1] Implement world bounds, edge warning and soft turn-back in `src/flight/bounds.ts` (FR-001)
- [X] T035 [US1] Implement heightfield/box/cylinder colliders and swept-sphere test with substeps in `src/flight/collision.ts` (FR-013)
- [X] T036 [US1] Implement hit response and respawn rules, with `respawnPoint` = last ring passed in the current run in any mode (else spawn), in `src/flight/respawn.ts` (FR-014)
- [X] T037 [P] [US1] Implement chase camera (damping, look-ahead, distance from the `chaseDistance` setting, speed-based FOV change of at most 15° above base, `reducedMotion` flag limiting FOV change to 5° and disabling shake) in `src/flight/chase-camera.ts` (FR-015)
- [X] T038 [P] [US1] Implement procedural rider and broom mesh animated by bank/pitch in `src/flight/rider-model.ts`
- [X] T039 [P] [US1] Create a placeholder scene (ground plane, a few box obstacles, lighting) in `src/world/placeholder-scene.ts` (replaced in US4)
- [X] T040 [P] [US1] Implement main menu with Play, Free Flight, Race, Time Trial, Settings, Controls, Calibration (unbuilt entries shown disabled) in `src/ui/main-menu.ts` (FR-020)
- [X] T041 [P] [US1] Implement pause menu (Resume, Restart, Menu; Enter resumes) in `src/ui/pause-menu.ts`
- [X] T042 [P] [US1] Implement HUD base (speed, altitude, heading, pause indicator, boundary warning) in `src/ui/hud.ts` (FR-016)
- [X] T043 [US1] Wire loop, provider, simulation, camera, renderer, menus and visibility pause in `src/app/game.ts` and `src/main.ts` (depends on T018, T031–T042)

**Checkpoint**: Keyboard-only game is playable; T026–T030 pass

---

## Phase 4: User Story 2 - Camera flight (Priority: P1)

**Goal**: Opt-in seated camera control with consent, calibration, direction check, debug panel, and keyboard fallback on any failure.

**Independent Test**: With a fake camera stream and stubbed pose input, complete consent, calibration and direction checks while keyboard flight stays available. Flying by camera is verified in US3 (T071), after loss handling is wired.

### Tests for User Story 2

- [X] T044 [P] [US2] Write `tests/unit/pose-mapping.test.ts` with fixtures in `tests/fixtures/poses/`: steer from hip-midpoint→shoulder-midpoint angle normalized by torso length; pitch from wrist height; coordinates always unmirrored; toggling preview mirror never flips steer sign
- [X] T045 [P] [US2] Write `tests/unit/filters.test.ts`: outlier rejection of jumps > 0.5 within one sample; One Euro with min cutoff 1.0 Hz, beta 0.02, d-cutoff 1.0 Hz; dead zone 0.08 with 0.02 hysteresis; sensitivity gain; output clamped to [-1, 1] (FR-010)
- [X] T046 [P] [US2] Write `tests/unit/reliability.test.ts`: reliable only when mean shoulder+hip visibility ≥ 0.6 and torso length within 50–200% of calibrated length
- [X] T047 [P] [US2] Write `tests/unit/calibration.test.ts`: each range must exceed 2× dead zone; lean beyond 20° from neutral or hand travel beyond 0.6 × torso length is rejected as too large, with a reason (FR-002, constitution II)
- [X] T048 [P] [US2] Write `tests/unit/marker-detector.test.ts` with synthetic `ImageData`: HSV threshold, blob centroid, reject area < 0.1% or > 10% of frame, low confidence when colors overlap (FR-012)
- [X] T049 [P] [US2] Write `tests/unit/capabilities.test.ts`: insecure context and missing `getUserMedia`/WebGL2 disable camera options with a reason (FR-019)
- [X] T050 [P] [US2] Write `tests/e2e/camera-failure.spec.ts`: permission denied, no camera, device ended mid-flight (status goes straight to `error` and the game pauses), and model load failure each show a message and offer keyboard play; with a delayed model stub, keyboard play is available while the model loads (FR-002, SC-002)
- [X] T051 [P] [US2] Write `tests/e2e/camera-lifecycle.spec.ts`: every `MediaStreamTrack` reaches `readyState === 'ended'` within 1 s of leaving the game, switching to keyboard, and hiding the page; after the page is shown again the camera stays off until the player deliberately resumes, then restarts (FR-018, FR-019, SC-006)
- [X] T052 [P] [US2] Write `tests/e2e/camera-calibration.spec.ts`: no camera request before consent; wizard completes with stubbed pose sequence; direction check passes in mirrored and unmirrored preview; keyboard flight remains available during camera setup; with the debug panel enabled it shows landmarks, raw and filtered values, confidence, status, inference Hz and ms, frame time and latency (FR-011)

### Implementation for User Story 2

- [X] T053 [P] [US2] Add `scripts/copy-mediapipe-assets.mjs` (run on `postinstall`) copying the pose landmarker lite model and WASM files into `public/models/`; record their licenses in `docs/licenses.md` (FR-008)
- [X] T054 [P] [US2] Implement browser capability and secure-context checks in `src/app/capabilities.ts` (FR-019)
- [X] T055 [P] [US2] Implement camera session (`getUserMedia` 640×480 at 30 fps with fallback constraints, device selection, `ended`/`devicechange` → `device-lost`, `stop()` ends all tracks) in `src/input/camera-session.ts` (FR-002, FR-018)
- [X] T056 [P] [US2] Implement local pose landmarker loader (`VIDEO` mode, model from `/models/`, loads asynchronously without blocking menus or keyboard play, failure → `model-load-failed`) in `src/tracking/pose-landmarker.ts`
- [X] T057 [US2] Implement inference loop on its own timer, 30 Hz adapting down to 15 Hz, skipping frames while a call is in flight, main thread (optional worker `src/tracking/inference.worker.ts` deferred: benefit unmeasured, allowed by R-02), in `src/tracking/inference-loop.ts` (research R-02; depends on T056)
- [X] T058 [P] [US2] Implement reliability check in `src/tracking/reliability.ts`
- [X] T059 [P] [US2] Implement pose-to-control mapping in `src/tracking/pose-mapping.ts`
- [X] T060 [P] [US2] Implement outlier, One Euro, dead-zone/hysteresis and clamp filters in `src/tracking/filters.ts` (FR-010)
- [X] T061 [P] [US2] Implement optional two-color marker detector in `src/tracking/marker-detector.ts` (FR-012)
- [X] T062 [P] [US2] Implement calibration profile capture and validation (memory only, never stored) in `src/tracking/calibration.ts`
- [X] T063 [US2] Implement `WebcamProvider` composing T055–T062; non-blocking `sample()`; throttle from the cruise speed preset; boost/brake from keyboard; `stop()` closes landmarker and clears buffers, in `src/input/webcam-provider.ts` (FR-009, FR-018)
- [X] T064 [P] [US2] Implement consent screen explaining camera use and on-device processing in `src/ui/consent-screen.ts` (FR-002)
- [X] T065 [US2] Implement calibration wizard (framing guide, neutral + left/right/up/down samples with rejection guidance, mirror toggle, direction check) in `src/ui/calibration-wizard.ts`, and enable the Calibration entry in `src/ui/main-menu.ts` (FR-002, FR-020)
- [X] T066 [P] [US2] Implement camera error screen mapping each `InputError` code to a message with a keyboard option in `src/ui/camera-error.ts`
- [X] T067 [P] [US2] Implement debug panel (landmarks, markers, raw/filtered values, confidence, status, inference Hz and ms, frame time, latency estimate) in `src/ui/debug-panel.ts` (DOM code stays out of `src/tracking/`) (FR-011)
- [X] T068 [US2] Implement the shared activation gate and control switching. Require explicit session-only consent before camera start, keep keyboard active when a saved camera preference is restored, and stop the camera when switching to keyboard, leaving the game or on `release-camera`, and restarts it only on deliberate resume after the page is shown again, in `src/app/control-switch.ts` and wire into `src/app/game.ts` (FR-002, FR-018, FR-019)

**Checkpoint**: Consent, calibration and camera lifecycle work with fake media; T044–T052 pass; flight remains keyboard-controlled until Phase 5

---

## Phase 5: User Story 3 - Tracking loss (Priority: P1)

**Goal**: Stale input slows the broom safely; sustained loss pauses; only a deliberate action resumes.

**Independent Test**: Feed synthetic pose sequences with gaps and check timings and effects per contracts/tracking-status.md.

### Tests for User Story 3

- [X] T069 [P] [US3] Write `tests/unit/tracking-status.test.ts`: every transition in contracts/tracking-status.md at 300 ms, 1.5 s and 500 ms reliable; each timing met within ± 16.7 ms (one simulation step); device-lost moves any active status straight to `error`; `lost` never returns to `tracking` without resume (FR-003, SC-002)
- [X] T070 [P] [US3] Write `tests/unit/stale-samples.test.ts`: samples older than 300 ms at consumption are dropped, never applied (FR-010, SC-002)
- [X] T071 [P] [US3] Write `tests/integration/loss-no-acceleration.test.ts` with `MockProvider` → `step()`: speed never increases in `stale`, `lost` or `resumable`; steer/pitch reach 0 within 250 ms and throttle reaches 50% cruise within 500 ms (each ± 16.7 ms); after resume throttle takes ≥ 1 s to reach cruise (FR-003, SC-002)
- [X] T072 [P] [US3] Write `tests/e2e/camera-flight.spec.ts` (Playwright, fake camera, stubbed pose sequence through the real app loop): camera lean drives flight; stale tracking slows flight; loss pauses at 1.5 s; reliable tracking enables Resume while the simulation stays paused; deliberate Resume ramps actual speed from zero (FR-003, FR-009, SC-002)

### Implementation for User Story 3

- [X] T073 [US3] Implement the tracking-status state machine, including device-lost transitions to `error`, in `src/tracking/tracking-status.ts`
- [X] T074 [US3] Implement loss effects (steer/pitch ramp, throttle ramp, resume ramp) in `src/tracking/loss-effects.ts` and apply them in `src/input/webcam-provider.ts`
- [X] T075 [US3] Enforce "speed never increases while status ∈ {stale, lost, resumable}" in `src/flight/step.ts`
- [X] T076 [P] [US3] Implement tracking-loss pause screen (re-framing help, Resume enabled only when `resumable`) in `src/ui/tracking-pause.ts`
- [X] T077 [US3] Add tracking confidence, status and stale warning to `src/ui/hud.ts` with `aria-live` announcements. In `src/app/game.ts`, wire the loss state and pause/resume handling, then route `WebcamProvider` samples into the flight simulation so camera control drives flight (depends on T073–T076; FR-003, FR-009, FR-016, SC-002)

**Checkpoint**: Wire camera input into flight only once T073–T077 enforce loss handling in the app loop. Camera flight is enabled when T044–T052 and T069–T072 pass.

---

## Phase 6: User Story 4 - Exploration (Priority: P2)

**Goal**: A seeded, repeatable world with city, river valley, forest and mountains; visible rings; Free Flight without a timer.

**Independent Test**: Start Free Flight with a fixed seed; every region is reachable; scenery is identical across two loads.

### Tests for User Story 4

- [X] T078 [P] [US4] Write `tests/unit/world-seed.test.ts`: same seed → identical hash of generated instance transforms; different seed → different hash (FR-004)
- [X] T079 [P] [US4] Write `tests/unit/course.test.ts`: ring indices contiguous from 0; every ring inside bounds and clear of colliders; guided route passes city, river valley, forest and mountains
- [X] T080 [P] [US4] Write `tests/e2e/free-flight-keyboard.spec.ts`: Free Flight starts from the menu, flies with keyboard only, shows no timer, and pauses/resumes with Esc/Enter (FR-004, constitution II)

### Implementation for User Story 4

- [X] T081 [P] [US4] Implement chunked heightfield terrain with mountains, valley and 2 LOD levels plus its collider in `src/world/terrain.ts`
- [X] T082 [P] [US4] Implement city skyline and roads with `InstancedMesh` buildings and box colliders in `src/world/city.ts`
- [X] T083 [P] [US4] Implement river and valley floor in `src/world/river-valley.ts`
- [X] T084 [P] [US4] Implement instanced forest with cylinder colliders, density from quality preset, in `src/world/forest.ts`
- [X] T085 [P] [US4] Implement sky, fog, directional/ambient light, simple clouds and optional shadows in `src/world/sky.ts`
- [X] T086 [P] [US4] Implement ring meshes with next-ring highlight in `src/world/rings.ts`
- [X] T087 [US4] Implement seeded course generation (spawn transform, ordered rings) in `src/world/course.ts`
- [X] T088 [US4] Assemble world from `WorldConfig` (seed, regions, quality) and replace the placeholder scene in `src/world/world.ts` (depends on T081–T087)
- [X] T089 [US4] Implement Free Flight mode (no timer, rings as optional guided route, next-ring arrow) in `src/gameplay/free-flight.ts` and enable it in `src/ui/main-menu.ts`

**Checkpoint**: Free Flight across the full world; T078–T080 pass

---

## Phase 7: User Story 5 - Checkpoint race (Priority: P2)

**Goal**: Countdown, ordered ring crossings, missed-ring feedback, results and restart.

**Independent Test**: A scripted keyboard run completes the course; a second run deliberately misses a ring.

### Tests for User Story 5

- [X] T090 [P] [US5] Write `tests/unit/ring-crossing.test.ts`: segment `prevPos → pos` crossing the next ring's plane inside its radius in the normal direction counts once; outside radius or reaching a later ring first sets `missedRing`; later rings never count until the missed ring is passed (FR-005, SC-001)
- [X] T091 [P] [US5] Write `tests/unit/race-state.test.ts`: `countdown → running ⇄ paused → finished`; timer starts at countdown end; paused time excluded; restart returns to `countdown`
- [X] T092 [P] [US5] Write `tests/integration/course-run.test.ts`: an autopilot in `tests/support/autopilot.ts` producing keyboard `ControlState` completes the seeded course with every ring counted exactly once, in order (SC-001)
- [X] T093 [P] [US5] Write `tests/e2e/race-keyboard.spec.ts`: Race → countdown → autopilot key presses complete the course → results screen → Restart (SC-001). Software-rendered CI cannot fly the full ~7 km route in reasonable time, so e2e uses `?test=1&rings=2` (e2e builds only, own course id) and T092 proves the full seeded course

### Implementation for User Story 5

- [X] T094 [P] [US5] Implement ring-crossing detection in `src/gameplay/ring-crossing.ts`
- [X] T095 [P] [US5] Implement `RaceState` per data-model.md in `src/gameplay/race-state.ts`
- [X] T096 [US5] Implement Race mode (countdown, crossing → next ring, missed-ring flag, update `respawnPoint` on each crossing, finish) in `src/gameplay/race-mode.ts`, and enable the Race entry in `src/ui/main-menu.ts` (depends on T094, T095; FR-005, FR-020)
- [X] T097 [P] [US5] Implement countdown overlay with `aria-live` in `src/ui/countdown.ts`
- [X] T098 [P] [US5] Implement results screen (time, Restart, Menu) in `src/ui/results.ts`
- [X] T099 [US5] Add timer, ring progress, next-ring direction and distance, and "Missed ring – turn back" message to `src/ui/hud.ts` (FR-016)

**Checkpoint**: Race playable end to end; T090–T093 pass

---

## Phase 8: User Story 6 - Time trial (Priority: P2)

**Goal**: Same course, best valid time kept across reloads.

**Independent Test**: Complete a time trial, reload, and see the best time.

### Tests for User Story 6

- [X] T100 [P] [US6] Write `tests/unit/best-times.test.ts`: only valid runs (all rings in order, paused time excluded, no debug/tuning overrides) that beat the stored time are written (FR-006)
- [X] T101 [P] [US6] Write `tests/e2e/persistence.spec.ts`: best time survives reload; corrupt `witchrider:best-times` value recovers with defaults and a notice (FR-006, FR-007)
- [X] T102 [P] [US6] Write `tests/e2e/time-trial-keyboard.spec.ts`: Time Trial starts from the menu and the keyboard autopilot from `tests/support/autopilot.ts` completes it with keyboard only (short e2e course, see T093); results show the time and personal best (FR-006, constitution II)

### Implementation for User Story 6

- [X] T103 [US6] Implement best-times read/write on the storage adapter in `src/persistence/best-times.ts`
- [X] T104 [US6] Implement Time Trial mode reusing Race mode with a `valid` flag cleared by debug/tuning overrides in `src/gameplay/time-trial.ts`. The MVP's only override is the debug panel: showing it at any time during a run clears `valid`; there are no tuning overrides
- [X] T105 [US6] Show personal best on mode select and results, and enable Time Trial in `src/ui/main-menu.ts` and `src/ui/results.ts`

**Checkpoint**: Time trial with persistent best; T100–T102 pass

---

## Phase 9: User Story 7 - Settings, accessibility and audio (Priority: P2)

**Goal**: All settings adjustable from the keyboard and kept across reloads; reduced motion; audio with volume and mute.

**Independent Test**: Using only the keyboard, change each setting, reload, and confirm it was kept; repeat with corrupt and with disabled storage.

### Tests for User Story 7

- [X] T106 [P] [US7] Write `tests/e2e/settings.spec.ts`: each preference in FR-007 survives reload and takes effect when applicable; selecting camera in Settings requires consent before any camera request; after saving camera mode and reloading, the preference is retained, keyboard is active, and no camera request occurs until fresh consent (FR-002, FR-018); disabled storage shows the session-only notice (FR-007)
- [X] T107 [P] [US7] Write `tests/e2e/keyboard-a11y.spec.ts`: every menu, setting and the Controls screen are reachable and operable with Tab, arrows, Enter and Esc, and every control has an accessible name (FR-007, FR-020, SC-007)
- [X] T108 [P] [US7] Write `tests/unit/reduced-motion.test.ts`: without reduced motion, speed-based FOV change ≤ 15° above base; with reduced motion, FOV change ≤ 5°, no shake, speed lines disabled (FR-015)
- [X] T109 [P] [US7] Write `tests/unit/audio.test.ts` with a mocked `AudioContext`: no context before a user gesture; wind gain rises with speed; mute and volumes apply (FR-017)

### Implementation for User Story 7

- [X] T110 [US7] Implement settings persistence (load on start, debounced 250 ms write) in `src/persistence/settings-store.ts`
- [X] T111 [US7] Implement settings screen (quality, control mode, camera device, preview mirror, camera preview corner, sensitivity, dead zone, smoothing, cruise speed preset (Slow/Normal/Fast), chase camera distance, reduced motion, debug panel, master/effects volume, mute) applying changes live and routing camera activation through the T068 consent gate, in `src/ui/settings-screen.ts`, and enable the Settings entry in `src/ui/main-menu.ts` (FR-007, FR-020)
- [X] T112 [P] [US7] Implement Controls screen (keyboard keys, camera gestures, seated safety guidance) in `src/ui/controls-screen.ts`, and enable the Controls entry in `src/ui/main-menu.ts` (FR-020)
- [X] T113 [P] [US7] Implement speed lines and camera shake honoring reduced motion in `src/flight/effects.ts` (FR-015)
- [X] T114 [P] [US7] Implement audio engine (created on first user gesture, master/effects gain, mute) in `src/audio/audio-engine.ts`
- [X] T115 [P] [US7] Implement procedural wind following speed in `src/audio/wind.ts` and synthesized ring chime and collision sound in `src/audio/sfx.ts` (FR-017)
- [X] T116 [US7] Show storage notices (corrupt or unavailable) via the announcer in `src/ui/notices.ts`
- [X] T117 [US7] Review HUD readability from 1280×720 to 1920×1080 (text ≥ 16 px, contrast ≥ 4.5:1, no overlap) in `src/ui/hud.ts` and `src/styles.css` (FR-016)

**Checkpoint**: All P2 gameplay stories complete; T106–T109 pass

---

## Phase 10: User Story 8 - Delivery (Priority: P2)

**Goal**: All checks green in GitHub Actions, automatic deploys to Cloudflare Pages at https://witchrider.thixpin.me over HTTPS at $0/month, privacy verified.

**Independent Test**: Open a PR and see checks plus a preview URL; merge and see the production smoke test pass on https://witchrider.thixpin.me.

### Tests for User Story 8

- [ ] T118 [P] [US8] Write `tests/e2e/privacy.spec.ts`: after load, a camera-controlled session makes no network requests other than same-origin map chunk files, and storage contains only `witchrider:settings` and `witchrider:best-times` with no camera-derived fields (FR-018, SC-005)
- [X] T119 [P] [US8] Write `tests/e2e/static-build.spec.ts`: production `dist/` served by `vite preview` loads, serves the model and WASM from same origin, and reaches the menu with no console errors; the CSP from `public/_headers` is applied in this test and does not block the pose model or worker (FR-008, FR-024)
- [X] T120 [P] [US8] Write `tests/smoke/deployed.spec.ts` and a `test:smoke` script (Playwright, `BASE_URL` env, no fake camera): HTTPS certificate valid; `http://witchrider.thixpin.me` redirects to `https://`; `Content-Security-Policy`, `Permissions-Policy: camera=(self)…`, `Strict-Transport-Security`, `X-Content-Type-Options` present; `.wasm` served as `application/wasm`; model file returns 200; `/assets/*` has `immutable` cache; menu reachable with no console errors (FR-024, SC-009)

### Implementation for User Story 8

- [X] T121 [P] [US8] Create `public/_headers` with the cache, CSP, Permissions-Policy, HSTS, `nosniff` and Referrer-Policy rules from research.md R-12 (add a `.task` `Content-Type` rule only if the smoke test shows it is needed) (FR-024)
- [X] T122 [P] [US8] Create `wrangler.toml` (`name = "witchrider"`, `pages_build_output_dir = "dist"`, `compatibility_date`), add pinned `wrangler` devDependency, and add scripts `deploy` (`wrangler pages deploy dist --project-name=witchrider --branch=main`) and `deploy:preview` in `package.json` (FR-023)
- [X] T123 [P] [US8] Write `scripts/check-pages-limits.mjs`: walk `dist/`, fail with a clear message if file count > 20,000 or any file > 25 MiB, print totals; run it after the build and before artifact upload in the CI verify job (FR-023, FR-025, SC-010)
- [X] T124 [US8] Add `deploy-preview` and `deploy-production` jobs to `.github/workflows/ci.yml` per contracts/deployment.md: need `verify`; download the `dist` artifact; `npx wrangler pages deploy` with `CLOUDFLARE_API_TOKEN` / `CLOUDFLARE_ACCOUNT_ID` secrets; preview only for same-repo PRs, posting the preview URL as a PR comment; production only on push to `main` in the `production` environment, then `npm run test:smoke` against https://witchrider.thixpin.me; `concurrency` per ref; actions pinned to commit SHAs (FR-023, SC-008; depends on T010, T120, T122, T123)
- [X] T125 [P] [US8] Write `docs/deployment.md`: Cloudflare Pages Free plan and its current limits; one-time setup by the account owner (create project with `wrangler pages project create witchrider --production-branch=main`; least-privilege API token *Account → Cloudflare Pages → Edit*; GitHub secrets and `production` environment); custom domain `witchrider.thixpin.me` with both DNS paths (Cloudflare zone vs external `CNAME witchrider → witchrider.pages.dev`); HTTPS (automatic certificate, Always Use HTTPS, min TLS 1.2, HSTS); optional `pages.dev` redirect; manual deploy; rollback; cost guard ($0: no Functions/Workers/Web Analytics/paid add-ons, Actions minutes) (FR-008, FR-024, FR-025)
- [ ] T126 [P] [US8] Write `docs/architecture.md` (diagram and module map from plan.md) and `docs/calibration.md` (seated setup, prop, markers, troubleshooting)
- [ ] T127 [P] [US8] Write `docs/manual-camera-checklist.md` (lighting, framing, marker occlusion, comfort range, left/right in both mirror modes, loss and recovery, latency, camera light off after exit; each result passed/failed/unverified)
- [ ] T128 [P] [US8] Create `docs/performance.md` template (device, browser, quality, average and p95 frame time, inference ms and Hz, or "unmeasured") (FR-022, SC-004)
- [ ] T129 [US8] Write `README.md`: live URL https://witchrider.thixpin.me and CI status badge, setup, commands, controls, calibration, troubleshooting, browser support, privacy behavior, architecture, asset licenses, test commands, limitations
- [ ] T130 [US8] Run `npm ci && npm run lint && npm run typecheck && npm test && npm run test:e2e && npm run build` from a clean clone and record results in `docs/implementation-status.md` (SC-003)
- [ ] T131 [US8] **Account owner, needs explicit approval before any Cloudflare or DNS change**: perform the one-time setup in `docs/deployment.md` (Pages project, API token, GitHub secrets and `production` environment, custom domain, DNS, HTTPS settings); then merge to `main`, confirm the production deploy and smoke test pass within 10 minutes of the push, a deliberately failing PR does not deploy, and record the results and the Cloudflare/GitHub usage shown for the month in `docs/implementation-status.md` (FR-023–FR-025, SC-008–SC-010)

**Checkpoint**: Shippable MVP, live at https://witchrider.thixpin.me

---

## Phase 11: User Story 9 - Ghost replay (Priority: P3, optional)

**Goal**: A ghost of the best run in Time Trial, recorded from game state only.

**Independent Test**: Finish two time trials; the second shows a ghost following the first run's path.

- [ ] T132 [P] [US9] Write `tests/unit/ghost.test.ts`: recorder samples only position/orientation at a fixed rate; playback interpolates; no camera data in the record (FR-021)
- [ ] T133 [US9] Implement ghost recorder and playback in `src/gameplay/ghost.ts` and store the path with the best time in `src/persistence/best-times.ts`
- [ ] T134 [US9] Render translucent ghost rider in `src/world/ghost-model.ts` and enable it in Time Trial

---

## Phase 12: Polish & Cross-Cutting Concerns

- [ ] T135 Profile render and inference with the debug panel on available hardware; optimize only measured hotspots (instancing, chunk culling, allocation removal) in affected `src/world/` and `src/tracking/` files (constitution IV)
- [ ] T136 Record measured results, or "unmeasured", in `docs/performance.md` for High and Low quality (SC-004)
- [ ] T137 Run the manual camera checklist where a webcam is available; record each item as passed, failed or unverified in `docs/manual-camera-checklist.md` (SC-004)
- [ ] T138 Run every scenario in `specs/001-witchrider-mvp/quickstart.md` and fix regressions
- [ ] T139 Complete `docs/traceability.md` (every FR/SC → tasks → tests) and `docs/implementation-status.md` (done, outstanding, known limitations) (FR-022)
- [ ] T140 [US2] Wire optional prop markers: marker color settings, marker capture in the calibration wizard (`pitchSource: 'marker'`), and `markerLift` from `detectMarkers` in `src/input/webcam-provider.ts` when confidence is high, falling back to wrists otherwise; update data-model Settings first (FR-012; added after Phase 4, detector built in T061)
- [X] T141 [P] [US2] Write `tests/unit/camera-pip.test.ts` (`cameraPreview` validation and default `bottom-right`, corner cycling, show/hide rule) and `tests/e2e/camera-pip.spec.ts` (preview in the chosen corner during camera flight, matches the mirror setting, `off` hides it, choice survives reload, removed with its stream detached when the flight ends, the camera is unplugged or keyboard flight is used) (FR-026; added after Phase 5)
- [X] T142 [US2] Implement the flight camera preview in `src/ui/camera-pip.ts` (second `<video>` on the in-memory stream, corner classes, mirror), add `cameraPreview` to `src/persistence/settings-schema.ts`, load settings on start and save the preview choice through `VersionedStorage`, add a corner selector to the pause menu during camera flight, and remove the preview whenever the camera or flight stops, in `src/app/game.ts` (FR-026, FR-007, FR-018; depends on T141)

---

## Added scope: rider, speed and low course, favicon (2026-12-05)

- [X] T143 [P] [US4] Extend `tests/unit/course.test.ts`: for several seeds every ring is ≥ 3 m from obstacles, the straight path between consecutive rings keeps ≥ 4 m clearance, most rings sit low (ring bottom ≤ 12 m above ground), and several rings are within 30 m of a building or tree (weaving) (FR-029)
- [X] T144 [US4] Generate low weaving rings with the clearance search in `src/world/course.ts` and city street / forest waypoints in `src/world/world.ts`; the autopilot run (T092) must still complete (FR-029, SC-001; depends on T143)
- [X] T145 [P] [US1] Write `tests/unit/rider-animation.test.ts`: body roll follows bank, forward lean grows with speed, cape lift and flutter grow with speed and stay bounded (FR-027)
- [X] T146 [US1] Implement `src/flight/rider-animation.ts` (pure) and rebuild `src/flight/rider-model.ts`: forward lean, hands on the handle, straddling legs, pointed hat, segmented wind-blown cape, bank/roll on turns (FR-027; depends on T145)
- [X] T147 [US1] Raise speeds and turn rate in `src/config/tuning.ts` per R-16, start FOV widening at slow cruise, and update affected tests (FR-028)
- [X] T148 [P] Add an original SVG favicon in `public/favicon.svg` linked from `index.html` (FR-030)

## Added scope: Yangon city, ring hunt, gems, map cache, landmarks (2026-12-05)

**Goal**: US10 — the baked nine-township Yangon map streamed in chunks with a hash-checked browser cache, realistic buildings and landmarks, Ring Hunt with narrow-gap bonus, secret gems, vanishing rings, and a Yangon race course (FR-031 – FR-040, SC-011, SC-012).

**Independent Test**: Unit and integration tests run on the committed chunks read from disk; e2e covers Ring Hunt, gems, the hold notice, attribution and cache revalidation.

- [X] T149 [P] Restore `src/flight/` purity: move `chase-camera.ts` and `rider-model.ts` to `src/render/`, and add `tests/unit/purity.test.ts` failing on any DOM global or `three` import in `src/flight/`, `src/tracking/`, `src/gameplay/` (constitution III)
- [X] T150 Bake the map: finish `scripts/bake-yangon-map.mjs` (oriented boxes, heights, facade/roof styles, streets, water, ring and gem spots, race course, chunk files + manifest with SHA-256) with landmark overrides from `scripts/yangon-landmarks.json`; commit `public/maps/yangon/` (FR-031, FR-039, FR-040, R-17 – R-19, R-21)
- [X] T151 [P] Write `tests/unit/yangon-map.test.ts`: manifest hashes match the files, chunks parse and validate, orientation (Sule Pagoda east and south of Shwedagon), every chunk key matches its contents, centre-line samples inside building boxes < 5% (FR-031)
- [X] T152 [P] Extend `tests/unit/collision.test.ts`: oriented box push-out and no tunnelling; colliders added and removed by group (FR-035, FR-033)
- [X] T153 Implement the `obb` collider and grouped add/remove in `src/flight/collision.ts` (depends on T152)
- [X] T154 [P] Write `tests/unit/map-spots.test.ts`: with all chunks loaded, every ring spot's ring, every gem and the baked race course keep ≥ 3 m from all colliders (incl. landmarks), course rings meet FR-029, narrow flags match R-18 (FR-036 – FR-038, FR-040, SC-012)
- [X] T155 Implement `src/world/yangon-map.ts` (pure: types, validation, chunk → colliders, landmark colliders, ring sizing) (depends on T150, T153)
- [X] T156 [P] Write `tests/unit/map-streamer.test.ts`: required 3 × 3 set, prefetch ahead along heading, eviction distance, load order, hold rule (FR-033)
- [X] T157 Implement `src/world/map-streamer.ts` (pure scheduling) (depends on T156)
- [X] T158 [P] Write `tests/unit/map-cache.test.ts` with fake Cache Storage and fetch: matching hash → no request; changed or new hash → fetch, verify, store; mismatch → not stored; prune removed chunks; no Cache Storage → plain fetch (FR-034, SC-011)
- [X] T159 Implement `src/persistence/map-cache.ts` (depends on T158)
- [X] T160 Rebuild the world: 12 km bounds, flat map area, outskirts forest / river valley / mountains, water, chunk meshes with instanced styled buildings and canvas facade textures (`src/world/city-chunks.ts`, `src/world/facades.ts`), landmark geometry (`src/world/landmarks.ts`); update world-seed and bounds tests (FR-004, FR-032, FR-035, FR-039, FR-040)
- [X] T161 Wire streaming into `src/app/game.ts`: start above the central chunk, prefetch and evict, hold with "Loading map" until required chunks are ready, race course and course id from the manifest, passed rings vanish in every mode, landmark name in the HUD; update e2e helpers and existing e2e tests (FR-033, FR-037, FR-040)
- [X] T162 [P] Write `tests/unit/ring-hunt.test.ts` and `tests/unit/gems.test.ts`: timer and pause, pass removes the ring and scores 100 / 250, seeded spawning ahead within ready chunks, replacement when left behind, gem collection once within 4 m, scoring and counts (FR-036, FR-038)
- [X] T163 Implement `src/gameplay/ring-hunt.ts` and `src/gameplay/gems.ts` (pure) (depends on T162)
- [X] T164 Ring Hunt in the game: menu item, HUD score / time / "Narrow gap" / "Gems n/N", narrow ring colour, gem meshes with sparkle and chime, results; `tests/integration/hunt-run.test.ts` (autopilot passes ≥ 5 rings in 3 min) and `tests/e2e/ring-hunt.spec.ts` (FR-036, FR-038, SC-012)
- [X] T165 [P] Write `tests/e2e/map-cache.spec.ts`: second load with an unchanged map requests the manifest and no chunk; all requests same-origin (FR-034, SC-011, SC-005)
- [X] T166 Show `© OpenStreetMap contributors` in the main menu and Controls screen, record the ODbL source, query and snapshot date in `docs/licenses.md`, and check both in e2e (FR-031)
- [X] T168 [US1] Arrow keys fly too: ←/→ steer and ↑/↓ climb/dive alongside A/D and W/S in `src/input/keyboard-provider.ts`, shown on the Controls screen, with unit and e2e coverage (FR-001; requested 2026-12-05)
- [X] T169 [US1] Speed control: Q/E and −/= step the flight's cruise target by 5 m/s between `FLIGHT.minSpeed` and the Fast preset (`src/flight/speed-control.ts`, pure), wired in `src/app/game.ts` for keyboard and camera play, shown in the HUD and on the Controls screen; unit and e2e tests (FR-001; requested 2026-12-05)
- [X] T170 [P] Rider detail: soot-charcoal tattered layered cloak with speed/bank/wind flutter, bristle broom tail swaying in the airflow, bent worn hat, chase camera framing; ≤ 4 draw calls; unit tests in `tests/unit/rider-animation.test.ts` and `tests/unit/chase-camera.test.ts` (FR-027)
- [X] T171 Faster flight: Slow 35 / Normal 50 / Fast 65, boost 90 in `src/config/tuning.ts`, wind tied to speed; update tests that assume old speeds (FR-028)
- [X] T172 Bake: extend the query (parks, trees, shop/amenity nodes), archetypes and heights, street names, township outlines, trees/lamps/signboards with clearances, People's Park spawn facing Shwedagon and course from it; rebake; tests in `tests/unit/yangon-map.test.ts` and `tests/unit/map-spots.test.ts` (FR-041, FR-042, FR-044, FR-046)
- [X] T173 `buildingTiers` (pure) used by `chunkColliders` and `buildChunk`; trees and props rendered instanced; tests in `tests/unit/city-chunks.test.ts` (FR-042, FR-044)
- [X] T174 [P] Shwedagon stupa geometry and enclosing colliders (`src/world/stupa.ts`, `src/world/landmarks.ts`), tests in `tests/unit/stupa.test.ts` (FR-043)
- [ ] T175 [P] Traffic and pedestrians (`src/world/traffic.ts`), instanced, ≤ 4 draw calls, tests in `tests/unit/traffic.test.ts` (FR-045)
- [ ] T176 HUD township and nearest street; streaming prefetch along the start heading; e2e checks in `tests/e2e/ring-hunt.spec.ts` (FR-041, FR-046)
- [ ] T177 Measure FPS, draw calls, heap and map size (SC-013) and record them in `docs/implementation-status.md`
- [ ] T167 Record FR-031 – FR-046, SC-011 – SC-013 in `docs/traceability.md` and `docs/implementation-status.md`, the bake command in `quickstart.md`, and run lint, typecheck, unit, e2e, build and Pages limits


### Phase Dependencies

- **Setup (Phase 1)**: none
- **Foundational (Phase 2)**: after Setup; blocks all stories
- **US1 (Phase 3)**: after Foundational; provides the flight simulation and game wiring that every later story drives
- **US2 (Phase 4)**: after US1 (needs `src/app/game.ts` and `step()` to fly with camera input)
- **US3 (Phase 5)**: after US2 (extends `WebcamProvider`); T073 and its tests can start in parallel with US2 because the state machine is pure
- **US4 (Phase 6)**: after US1; independent of US2/US3
- **US5 (Phase 7)**: after US4 (needs course and rings)
- **US6 (Phase 8)**: after US5
- **US7 (Phase 9)**: after US1; camera-related settings need US2
- **US8 (Phase 10)**: after all desired stories; T010 (CI verify) runs from Phase 1 onward, and the deploy tasks (T121–T124, T131) can be done as soon as US1 is playable if an early live preview is wanted
- **US9 (Phase 11)**: after US6; optional
- **Polish (Phase 12)**: last

### Relation to plan.md delivery phases

Plan phase 1 ≈ Phases 1–2 + US1 skeleton; plan phase 2 = US2 + US3; plan phase 3 = rest of US1; plan phase 4 = US4; plan phase 5 = US5–US7; plan phases 6–7 = US8 + Polish. The plan's "camera POC before full world" is preserved: US2/US3 come before US4.

### Within Each Story

- Tests first, confirmed failing
- Types and pure logic before providers and UI
- Wiring last, then the story checkpoint

## Parallel Examples

### User Story 2

```text
Task: "T044 pose-mapping tests"   Task: "T045 filter tests"   Task: "T046 reliability tests"
Task: "T047 calibration tests"    Task: "T048 marker tests"   Task: "T049 capability tests"
Then: T058 reliability.ts, T059 pose-mapping.ts, T060 filters.ts, T061 marker-detector.ts, T062 calibration.ts together
```

### User Story 4

```text
Task: "T081 terrain.ts"  Task: "T082 city.ts"  Task: "T083 river-valley.ts"
Task: "T084 forest.ts"   Task: "T085 sky.ts"   Task: "T086 rings.ts"
Then: T087 course.ts → T088 world.ts → T089 free-flight.ts
```

### Across stories

After US1: US2→US3 and US4→US5→US6 can proceed as two parallel tracks; US7 joins once US2 is done.

## Implementation Strategy

### MVP first

1. Phases 1–2
2. US1 (keyboard flight) → validate independently
3. US2 calibration and lifecycle → US3 safety wiring and integrated verification → enable camera flight; this is the riskiest part and is proven before the full world

### Incremental delivery

4. US4 world → US5 race → US6 time trial → US7 settings/audio
5. US8 delivery docs and checks → shippable
6. US9 ghost if time allows → Polish

Keep the app runnable at every checkpoint, update `docs/implementation-status.md`, and commit per task or logical group. Mark a task done only with evidence (passing test or recorded check).
