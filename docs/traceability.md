# Traceability

Requirement → tasks → tests. Seeded from `specs/001-witchrider-mvp/tasks.md`; the Tests column lists the test files those tasks create. Status is updated as tasks complete.

| Req | Summary | Tasks | Tests | Status |
|---|---|---|---|---|
| FR-001 | Players MUST be able to fly with the keyboard: A/D steer, W/S pitch, Shift boost, Space br | T028, T030, T031, T034 | tests/e2e/keyboard-flight.spec.ts, tests/unit/flight-bounds.test.ts | done |
| FR-002 | The system MUST offer opt-in camera control with explicit consent, a framing check for sho | T047, T050, T055, T064, T065, T068, T106 | tests/e2e/camera-failure.spec.ts, tests/e2e/settings.spec.ts, tests/unit/calibration.test.ts | done |
| FR-003 | After 300 ms without reliable camera input, the system MUST return steering and pitch to n | T069, T071, T072, T077 | tests/e2e/camera-flight.spec.ts, tests/integration/loss-no-acceleration.test.ts, tests/unit/tracking-status.test.ts | done |
| FR-004 | The system MUST generate a repeatable world from a seed, with a city, river valley, forest | T078, T080 | tests/e2e/free-flight-keyboard.spec.ts, tests/unit/world-seed.test.ts | done |
| FR-005 | Race MUST start after a countdown, count each ring once only when it is passed in order, w | T090, T096 | tests/unit/ring-crossing.test.ts, tests/unit/race-state.test.ts, tests/e2e/race-keyboard.spec.ts | done |
| FR-006 | Time Trial MUST use the race course and keep the best valid time across reloads | T100, T101, T102 | tests/e2e/persistence.spec.ts, tests/e2e/time-trial-keyboard.spec.ts, tests/support/autopilot.ts, tests/unit/best-times.test.ts | done |
| FR-007 | Settings MUST include graphics quality, control mode (keyboard or camera), camera device,  | T101, T106, T107, T111 | tests/e2e/keyboard-a11y.spec.ts, tests/e2e/persistence.spec.ts, tests/e2e/settings.spec.ts | done |
| FR-008 | The project MUST build to static files served from Cloudflare Pages at https://witchrider. | T053, T119, T125 | tests/e2e/static-build.spec.ts | done |
| FR-009 | Keyboard and camera MUST produce the same normalized control signal: steer and pitch from  | T013, T014, T063, T072, T077 | tests/e2e/camera-flight.spec.ts | done |
| FR-010 | Camera input MUST be stabilized with outlier rejection, smoothing, a dead zone with hyster | T045, T060, T070 | tests/unit/filters.test.ts, tests/unit/stale-samples.test.ts | done |
| FR-011 | An optional debug panel MUST show tracked landmarks, marker positions, raw and filtered va | T052, T067 | tests/e2e/camera-calibration.spec.ts | done |
| FR-012 | The system MAY use two optional colored markers on the prop to improve pitch input when th | T048, T061, T140 | tests/unit/marker-detector.test.ts | detector done; wiring T140 pending (wrist fallback in use) |
| FR-013 | Flight MUST be simulated at a fixed rate with a limit on catch-up steps, so behavior is th | T018, T029, T035 | tests/unit/collision.test.ts | done |
| FR-014 | A collision MUST slow the broom and push it clear | T029, T036 | tests/unit/collision.test.ts | done |
| FR-015 | A chase camera MUST follow the broom smoothly, with a distance the player can set (FR-007) | T037, T108, T113 | tests/unit/reduced-motion.test.ts, tests/e2e/settings.spec.ts | done |
| FR-016 | The HUD MUST show speed, altitude, heading, the direction and distance to the next ring, t | T042, T077, T099, T117 | tests/e2e/hud-readability.spec.ts, tests/e2e/race-keyboard.spec.ts | done |
| FR-017 | Audio MUST include wind that follows speed, a ring chime and a collision sound, with separ | T109, T115 | tests/unit/audio.test.ts, tests/e2e/settings.spec.ts | done |
| FR-018 | Camera frames, landmarks and calibration data MUST stay in memory on the device and MUST N | T051, T055, T063, T068, T106, T118 | tests/e2e/camera-lifecycle.spec.ts, tests/e2e/privacy.spec.ts, tests/e2e/settings.spec.ts | partial: camera lifecycle tested; privacy.spec.ts (T118) pending |
| FR-019 | The game MUST pause when the page is hidden, and MUST explain and disable camera options w | T024, T049, T051, T054, T068 | tests/e2e/camera-lifecycle.spec.ts, tests/unit/capabilities.test.ts | done |
| FR-020 | The main menu MUST offer Play, Free Flight, Race, Time Trial, Settings, Controls and Calib | T040, T065, T096, T107, T111, T112 | tests/e2e/keyboard-a11y.spec.ts | done |
| FR-021 | Time Trial MAY show a ghost of the best run, recorded from game state only. | T132 | tests/unit/ghost.test.ts | planned |
| FR-023 | Every push and pull request MUST run install, lint, type check, unit tests, browser tests, | T010, T122, T124, T131 | — | partial: CI runs all checks; clean-clone check T130 pending |
| FR-024 | The production site MUST be served only over HTTPS with a certificate managed by Cloudflar | T119, T120, T121, T125 | tests/e2e/static-build.spec.ts, tests/smoke/deployed.spec.ts | done |
| FR-025 | Hosting and CI/CD MUST cost $0 per month: Cloudflare Pages Free plan with no paid add-ons, | T123, T125, T131 | — | partial: Free plan in use; cost record T123/T131 pending |
| FR-022 | The project MUST keep an implementation status document and a requirement-to-test traceabi | T009, T128, T139 | — | partial: status and traceability kept; T128/T139 pending |
| FR-026 | During camera-controlled flight the system MUST offer a mini camera preview in a selectab | T141, T142 | tests/unit/camera-pip.test.ts, tests/e2e/camera-pip.spec.ts | done |
| FR-027 | The rider MUST read as a dynamic broom flyer: forward lean, hands on the handle, legs straddling, pointed hat, wind-blown cape, roll on turns | T143, T144 | tests/unit/rider-animation.test.ts | done |
| FR-028 | Flight MUST feel fast: cruise 30/42/55 m/s, boost 75 m/s, speed-based FOV, shake and speed lines, reduced by Reduced motion | T145, T146 | tests/unit/reduced-motion.test.ts, tests/e2e/settings.spec.ts, tests/e2e/camera-flight.spec.ts | done |
| FR-029 | Course rings MUST sit low (3–12 m) weaving between buildings and trees with ring margin 3 m and path margin 4 m | T147 | tests/unit/course.test.ts, tests/integration/course-run.test.ts | done |
| FR-030 | The site MUST show an original favicon served from its own origin | T148 | tests/e2e/static-build.spec.ts, tests/smoke/deployed.spec.ts | done |
| SC-001 | An automated keyboard run completes the seeded course with every ring counted exactly once | T090, T092, T093 | tests/e2e/race-keyboard.spec.ts, tests/integration/course-run.test.ts, tests/support/autopilot.ts, tests/unit/ring-crossing.test.ts | done |
| SC-002 | With synthetic input, tracking loss meets FR-003 timings within one simulation step, speed | T050, T069, T070, T071, T072, T077 | tests/e2e/camera-failure.spec.ts, tests/e2e/camera-flight.spec.ts, tests/integration/loss-no-acceleration.test.ts, tests/unit/stale-samples.test.ts, tests/unit/tracking-status.test.ts | done |
| SC-003 | From a clean clone, a locked dependency install, lint, type check, unit tests, browser tes | T130 | — | planned |
| SC-004 | Performance is recorded per tested device and browser: average and 95th-percentile frame t | T128, T136, T137 | — | planned |
| SC-005 | An automated browser test confirms that, after the page loads, playing with camera control | T118 | tests/e2e/privacy.spec.ts | planned |
| SC-006 | An automated browser test confirms the camera is turned off within 1 s of leaving the game | T051 | tests/e2e/camera-lifecycle.spec.ts | done |
| SC-007 | Every menu and setting can be reached and changed with the keyboard alone, as checked by a | T107 | tests/e2e/keyboard-a11y.spec.ts | done |
| SC-008 | Every push to `main` with passing checks is live at https://witchrider.thixpin.me within 1 | T124, T131 | — | partial: deploys from `main` verified once; timing unmeasured |
| SC-009 | The post-deploy smoke test confirms a valid HTTPS certificate, an HTTP-to-HTTPS redirect,  | T120 | tests/smoke/deployed.spec.ts | done |
| SC-010 | Monthly hosting and CI/CD cost is $0, and the build stays within the Cloudflare Pages Free | T123, T131 | — | partial: Pages limits checked in CI; cost record pending |
