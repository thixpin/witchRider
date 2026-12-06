# Traceability

Requirement → tasks → tests. Seeded from `specs/001-witchrider-mvp/tasks.md`; the Tests column lists the test files those tasks create. Status is updated as tasks complete.

| Req | Summary | Tasks | Tests | Status |
|---|---|---|---|---|
| FR-001 | Players MUST be able to fly with the keyboard: A/D steer, W/S pitch, Shift boost, Space br Arrow keys steer and climb; Q/E and −/= step the cruise speed by 5 m/s | T028, T030, T031, T034, T168, T169 | tests/e2e/keyboard-flight.spec.ts, tests/unit/flight-bounds.test.ts | done |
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
| FR-012 | The system MAY use two optional colored markers on the prop to improve pitch input when th | T048, T061, T140 | tests/unit/marker-detector.test.ts, tests/unit/calibration.test.ts, tests/unit/pose-mapping.test.ts, tests/unit/storage.test.ts, tests/e2e/camera-calibration.spec.ts | done; detection with real coloured markers on a real camera unverified |
| FR-013 | Flight MUST be simulated at a fixed rate with a limit on catch-up steps, so behavior is th | T018, T029, T035 | tests/unit/collision.test.ts | done |
| FR-014 | A collision MUST slow the broom and push it clear | T029, T036 | tests/unit/collision.test.ts | done |
| FR-015 | A chase camera MUST follow the broom smoothly, with a distance the player can set (FR-007) | T037, T108, T113 | tests/unit/reduced-motion.test.ts, tests/e2e/settings.spec.ts | done |
| FR-016 | The HUD MUST show speed, altitude, heading, the direction and distance to the next ring, t | T042, T077, T099, T117 | tests/e2e/hud-readability.spec.ts, tests/e2e/race-keyboard.spec.ts | done |
| FR-017 | Audio MUST include wind that follows speed, a ring chime and a collision sound, with separ | T109, T115 | tests/unit/audio.test.ts, tests/e2e/settings.spec.ts | done |
| FR-018 | Camera frames, landmarks and calibration data MUST stay in memory on the device and MUST N | T051, T055, T063, T068, T106, T118 | tests/e2e/camera-lifecycle.spec.ts, tests/e2e/privacy.spec.ts, tests/e2e/settings.spec.ts | done |
| FR-019 | The game MUST pause when the page is hidden, and MUST explain and disable camera options w | T024, T049, T051, T054, T068 | tests/e2e/camera-lifecycle.spec.ts, tests/unit/capabilities.test.ts | done |
| FR-020 | The main menu MUST offer Play, Free Flight, Race, Time Trial, Settings, Controls and Calib | T040, T065, T096, T107, T111, T112 | tests/e2e/keyboard-a11y.spec.ts | done |
| FR-021 | Time Trial MAY show a ghost of the best run, recorded from game state only. | T132, T133, T134 | tests/unit/ghost.test.ts, tests/unit/best-times.test.ts, tests/e2e/time-trial-keyboard.spec.ts | done |
| FR-023 | Every push and pull request MUST run install, lint, type check, unit tests, browser tests, | T010, T122, T124, T131 | — | done: CI runs all checks; clean clone verified (T130) |
| FR-024 | The production site MUST be served only over HTTPS with a certificate managed by Cloudflar | T119, T120, T121, T125 | tests/e2e/static-build.spec.ts, tests/smoke/deployed.spec.ts | done |
| FR-025 | Hosting and CI/CD MUST cost $0 per month: Cloudflare Pages Free plan with no paid add-ons, | T123, T125, T131 | — | partial: Free plan in use; cost record T123/T131 pending |
| FR-022 | The project MUST keep an implementation status document and a requirement-to-test traceabi | T009, T128, T139 | docs/implementation-status.md, docs/traceability.md, docs/performance.md | done: every FR and SC has a row |
| FR-026 | During camera-controlled flight the system MUST offer a mini camera preview in a selectab | T141, T142 | tests/unit/camera-pip.test.ts, tests/e2e/camera-pip.spec.ts | done |
| FR-027 | Detailed original broom flyer: lean, hands on the shaft, straddling legs, bent worn hat, tattered soot-charcoal cloak that billows with speed, bank and wind, bristle broom tail; ≤ 4 draw calls; camera keeps rider in view | T143, T144, T170 | tests/unit/rider-animation.test.ts, tests/unit/chase-camera.test.ts | done (look unverified on a real display beyond the recorded screenshots) |
| FR-028 | Flight MUST feel fast: cruise 35/50/65 m/s, boost 90 m/s, speed-based FOV, shake, speed lines and wind, reduced by Reduced motion; tracking loss never raises speed | T145, T146, T171 | tests/unit/reduced-motion.test.ts, tests/e2e/settings.spec.ts, tests/e2e/camera-flight.spec.ts | done |
| FR-029 | Course rings MUST sit low (3–12 m) weaving between buildings and trees with ring margin 3 m and path margin 4 m | T147 | tests/unit/course.test.ts, tests/integration/course-run.test.ts | done |
| FR-030 | The site MUST show an original favicon served from its own origin | T148 | tests/e2e/static-build.spec.ts, tests/smoke/deployed.spec.ts | done |
| FR-031 | Static offline map of nine inner Yangon townships from OSM, chunked with a hashed manifest, `© OpenStreetMap contributors` in docs and UI | T150, T151, T166, T172 | tests/unit/yangon-map.test.ts, tests/e2e/ring-hunt.spec.ts, tests/e2e/keyboard-a11y.spec.ts | done |
| FR-032 | 12 km world with the map at the centre; outskirts forest, river valley, mountains | T160 | tests/unit/world-seed.test.ts | done |
| FR-033 | Chunks around the broom first, prefetch along the heading, evict far chunks, hold the sim until colliders are ready | T156, T157, T161 | tests/unit/map-streamer.test.ts, tests/integration/hunt-run.test.ts | done (eviction plateau measured, see implementation status) |
| FR-034 | Chunks kept in Cache Storage and reused while their SHA-256 matches; same-origin only | T158, T159, T165 | tests/unit/map-cache.test.ts, tests/e2e/map-cache.spec.ts | done |
| FR-035 | Instanced buildings; collision boxes are the drawn boxes | T153, T155, T160, T173 | tests/unit/collision.test.ts, tests/unit/city-chunks.test.ts | done |
| FR-036 | Ring Hunt: 3 minutes, seeded street rings, narrow-gap bonus, HUD score and time | T162, T163, T164 | tests/unit/ring-hunt.test.ts, tests/integration/hunt-run.test.ts, tests/e2e/ring-hunt.spec.ts | done |
| FR-037 | Passed rings disappear at once in every mode; low Yangon race course | T161, T164 | tests/unit/rings-vanish.test.ts, tests/unit/course.test.ts, tests/integration/course-run.test.ts | done |
| FR-038 | Secret gems in tucked-away spots: vanish on pickup with sparkle and chime, bonus, HUD count | T162, T163, T164 | tests/unit/gems.test.ts, tests/unit/map-spots.test.ts, tests/e2e/ring-hunt.spec.ts | done |
| FR-039 | Varied buildings: heights, facade and roof styles, procedural facade textures | T150, T160, T172 | tests/unit/yangon-map.test.ts, tests/unit/city-chunks.test.ts | done |
| FR-040 | Distinct landmark geometry from a curated table; colliders enclose; HUD names nearby landmark | T150, T155, T161 | tests/unit/map-spots.test.ts, tests/unit/city-chunks.test.ts | done |
| FR-041 | Start in People's Park 12 m up facing Shwedagon, clear takeoff line, first ring ahead, prefetch along that heading | T172, T176 | tests/unit/course.test.ts, tests/e2e/ring-hunt.spec.ts | done |
| FR-042 | Building archetypes with archetype heights; stepped tiers that are also the colliders, no extra draw calls | T172, T173 | tests/unit/yangon-map.test.ts, tests/unit/city-chunks.test.ts | done |
| FR-043 | Multi-tiered Shwedagon-style stupa with platform and shrines; colliders enclose it | T174 | tests/unit/stupa.test.ts, tests/unit/map-spots.test.ts | done (proportions approximate) |
| FR-044 | Roadside trees, lamps and signboards clear of rings, gems, course and takeoff line; richer streets | T172, T173 | tests/unit/map-spots.test.ts, tests/unit/city-chunks.test.ts | done |
| FR-045 | Instanced vehicles and pedestrians, ≤ 4 draw calls, deterministic, scenery only | T175, T176 | tests/unit/traffic.test.ts | done |
| FR-046 | HUD shows township and nearest named street | T172, T176 | tests/unit/yangon-map.test.ts, tests/e2e/ring-hunt.spec.ts | done |
| SC-001 | An automated keyboard run completes the seeded course with every ring counted exactly once | T090, T092, T093 | tests/e2e/race-keyboard.spec.ts, tests/integration/course-run.test.ts, tests/support/autopilot.ts, tests/unit/ring-crossing.test.ts | done |
| SC-002 | With synthetic input, tracking loss meets FR-003 timings within one simulation step, speed | T050, T069, T070, T071, T072, T077 | tests/e2e/camera-failure.spec.ts, tests/e2e/camera-flight.spec.ts, tests/integration/loss-no-acceleration.test.ts, tests/unit/stale-samples.test.ts, tests/unit/tracking-status.test.ts | done |
| SC-003 | From a clean clone, a locked dependency install, lint, type check, unit tests, browser tes | T130 | docs/implementation-status.md | done: clean clone 2026-12-05, every command passed |
| SC-004 | Performance is recorded per tested device and browser: average and 95th-percentile frame t | T128, T136, T137 | docs/performance.md, docs/manual-camera-checklist.md | partial: Low, Medium and High measured on one device (T136); inference with a real camera and the manual camera checklist (T137) pending |
| SC-005 | An automated browser test confirms that, after the page loads, playing with camera control | T118 | tests/e2e/privacy.spec.ts | done |
| SC-006 | An automated browser test confirms the camera is turned off within 1 s of leaving the game | T051 | tests/e2e/camera-lifecycle.spec.ts | done |
| SC-007 | Every menu and setting can be reached and changed with the keyboard alone, as checked by a | T107 | tests/e2e/keyboard-a11y.spec.ts | done |
| SC-008 | Every push to `main` with passing checks is live at https://witchrider.thixpin.me within 1 | T124, T131 | — | partial: deploys from `main` verified once; timing unmeasured |
| SC-009 | The post-deploy smoke test confirms a valid HTTPS certificate, an HTTP-to-HTTPS redirect,  | T120 | tests/smoke/deployed.spec.ts | done |
| SC-010 | Monthly hosting and CI/CD cost is $0, and the build stays within the Cloudflare Pages Free | T123, T131 | — | partial: Pages limits checked in CI; cost record pending |
| SC-011 | Second load with an unchanged map fetches only the manifest; changed hashes refetch only changed chunks | T158, T159, T165 | tests/e2e/map-cache.spec.ts, tests/unit/map-cache.test.ts | done |
| SC-012 | Hunt rings and gems keep 3 m from colliders; autopilot Ring Hunt passes ≥ 5 rings in 3 min with passed rings removed | T154, T162, T164 | tests/unit/map-spots.test.ts, tests/integration/hunt-run.test.ts | done |
| SC-013 | 60 FPS (p95 ≤ 18 ms) with ≤ 260 draw calls during a 30 s autopilot Ring Hunt on the maintainer's GPU; map about 2 MB | T177 | manual measurement (docs/implementation-status.md), tests/unit/yangon-map.test.ts (size) | partial: 60 FPS at Low, Medium and High with no frame over 18.8 ms (no missed refresh); p95 18.5–18.6 ms is rAF timestamp jitter at vsync but misses the literal 18 ms; ≤ 260 draw calls holds at Low and Medium, not High (366–405, shadow pass) |
