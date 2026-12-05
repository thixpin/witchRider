# Feature Specification: WitchRider MVP

**Feature Branch**: `001-witchrider-mvp`

**Created**: 2026-12-05

**Status**: Draft

**Input**: User description: `WitchRider-Codex-Prompt.md`. A desktop player flies a broom from a chase view through a city and mountains, steering with the keyboard or, optionally, with a webcam and a broom-shaped prop while seated.

## Clarifications

### Session 2026-12-05

- Q: What is the default control method? → A: Keyboard. Camera control is opt-in. Consent applies only to the current page session.
- Q: How does camera control handle throttle and pitch? → A: Throttle is an automatic cruise speed (no throttle gesture). Pitch comes from wrist height, or from optional colored prop markers when they are tracked confidently. Steering comes from small torso leans.
- Q: Can the game resume by itself after tracking loss? → A: No. Resuming always needs a deliberate player action.
- Q: Are ghost replays required? → A: No. They are optional (P3).
- Q: What data is stored, and where? → A: Only settings and best times, on the local device. Nothing is sent anywhere.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Keyboard flight (Priority: P1)

A player opens the game, selects Play and flies the broom with the keyboard through the world, pausing whenever they like.

**Why this priority**: Keyboard is the default control and must support every mode (constitution II). It is the smallest playable slice.

**Independent Test**: Load the game, press Play, fly with A/D/W/S/Shift/Space, pause with Esc, collide with a building and respawn, using only the keyboard.

**Acceptance Scenarios**:

1. **Given** the main menu, **When** the player selects Play, **Then** flight starts at the scenic spawn point at cruise speed.
2. **Given** flight, **When** the player holds A or D, **Then** the broom turns left or right and banks visibly; releasing the key levels the broom.
3. **Given** flight, **When** the player holds W or S, **Then** the broom climbs or dives, within the pitch limit.
4. **Given** flight, **When** the player holds Shift or Space, **Then** speed rises to boost speed or falls toward the minimum.
5. **Given** flight, **When** the player presses Esc, **Then** the simulation pauses; **When** they choose Resume, **Then** flight continues from the same state.
6. **Given** the player nears the world edge or altitude limit, **When** they keep flying outward, **Then** a warning appears and the broom is turned back without leaving the world.
7. **Given** flight, **When** the broom hits a building, tree or terrain, **Then** speed drops and the broom is pushed clear; **When** it hits again repeatedly or ends up inside the terrain, **Then** it respawns safely at the last ring passed (or at spawn).

---

### User Story 2 - Camera flight (Priority: P1)

A seated player with a light, blunt broom-shaped prop turns on the camera, calibrates with small comfortable movements, and steers by leaning and moving their hands.

**Why this priority**: This is the game's distinguishing feature; it must be proven early, before the full world is built.

**Independent Test**: With a fake camera stream and scripted pose input, complete consent, calibration and direction checks while keyboard play stays available. Flying by camera is enabled and tested together with User Story 3, once tracking-loss handling is in place.

**Acceptance Scenarios**:

1. **Given** the calibration entry, **When** the player has not given consent, **Then** the camera is not requested; the screen explains what the camera is used for and that nothing leaves the device.
2. **Given** consent, **When** the camera starts, **Then** a preview shows a framing guide for shoulders and hips, and the player can switch the preview between mirrored and unmirrored.
3. **Given** framing passes, **When** the player captures neutral, lean-left, lean-right, hands-up and hands-down samples while seated, **Then** each sample is accepted only if it is clearly separate from neutral and within a comfortable range; otherwise it is rejected with guidance and requested again.
4. **Given** calibration completes, **When** the player leans left and right and raises and lowers their hands, **Then** an on-screen check confirms left/right and climb/dive directions, in both mirrored and unmirrored preview, before play starts.
5. **Given** camera permission is denied, no camera exists, the camera is unplugged, the browser is unsupported, or the tracking model fails to load, **When** that happens, **Then** a clear message appears and keyboard play is offered immediately.
6. **Given** camera control, **When** the player leaves the game, switches to keyboard, or hides the tab, **Then** the camera is turned off.
7. **Given** the saved control mode is camera, **When** the page reloads, **Then** keyboard play is available and no camera is requested until the player explicitly consents in the new page session. Choosing camera in Settings also goes through the same consent gate.
8. **Given** camera-controlled flight, **When** the player picks a mini camera preview corner (top-left, top-right, bottom-left, bottom-right, or off; default bottom-right), **Then** a small live preview appears in that corner, follows the mirror setting, and disappears as soon as the camera or the flight stops; the choice survives a reload.

---

### User Story 3 - Tracking loss (Priority: P1)

If the player moves out of frame or the camera view is blocked, the broom slows down safely and the game pauses until the player deliberately resumes.

**Why this priority**: Seated physical safety (constitution II); losing tracking must never cause a surprise.

**Independent Test**: Feed synthetic pose sequences with gaps and unreliable samples, and check the timings and effects below.

**Acceptance Scenarios**:

1. **Given** camera flight, **When** no reliable input arrives for 300 ms, **Then** steering and pitch return to neutral, speed decreases, and the HUD shows a tracking warning.
2. **Given** that state, **When** no reliable input arrives for 1.5 s in total, **Then** the game pauses and explains how to get back in frame.
3. **Given** a pause caused by tracking loss, **When** tracking becomes reliable again, **Then** Resume becomes available but play does not continue until the player chooses it.
4. **Given** the player resumes, **When** flight restarts, **Then** speed builds up gradually from rest; it never jumps.
5. **Given** tracking is stale or lost, **When** the simulation runs, **Then** speed never increases.

---

### User Story 4 - Exploration (Priority: P2)

A player explores a world with a city, a river valley, a forest and mountains, following visible rings or flying freely without a timer.

**Why this priority**: It gives flight a purpose and is the setting for racing.

**Independent Test**: Start Free Flight with a fixed seed; check that each region is reachable and that the scenery is identical across two loads.

**Acceptance Scenarios**:

1. **Given** a fixed world seed, **When** the world is generated twice, **Then** the scenery is identical.
2. **Given** Free Flight, **When** the player flies, **Then** no timer is shown and rings are visible as an optional guided route.
3. **Given** the spawn point, **When** the player follows the guided route, **Then** it passes through the city, river valley, forest and mountains.

---

### User Story 5 - Checkpoint race (Priority: P2)

A player races through rings in order after a countdown and sees results at the finish.

**Why this priority**: It is the main competitive mode.

**Independent Test**: A scripted keyboard run completes the course; a second scripted run deliberately misses a ring.

**Acceptance Scenarios**:

1. **Given** Race is selected, **When** it starts, **Then** a countdown runs and the timer starts when the countdown ends.
2. **Given** the race is running, **When** the broom passes through the next ring within its radius, in the correct direction, **Then** the ring counts exactly once and the next ring is highlighted.
3. **Given** the race is running, **When** the broom passes beside the next ring, or reaches a later ring first, **Then** a missed-ring message and direction arrow appear and the missed ring must still be passed; later rings do not count until it is.
4. **Given** the last ring is passed, **When** the race finishes, **Then** a results screen shows the time and offers Restart and Menu.

---

### User Story 6 - Time trial (Priority: P2)

A player flies the same course against their best time, which is kept across reloads.

**Why this priority**: It gives players a reason to replay the course.

**Independent Test**: Complete a time trial, reload the page, and check that the best time is still shown.

**Acceptance Scenarios**:

1. **Given** Time Trial, **When** the player finishes a valid run, **Then** the time is compared to their best and saved if it is better.
2. **Given** a saved best time, **When** the page reloads, **Then** the best time is shown.
3. **Given** a run that used debug or tuning overrides, **When** it finishes, **Then** it is shown but not saved as a best time.

---

### User Story 7 - Settings, accessibility and audio (Priority: P2)

A player adjusts graphics, camera, control and audio settings, hears flight feedback, and uses every menu with the keyboard.

**Why this priority**: Comfort, performance, feedback and accessibility (constitution IV).

**Independent Test**: Using only the keyboard, change each setting, reload, and check it was kept; repeat with corrupt storage and with storage disabled; fly and check that wind, chime and collision sounds follow volume and mute.

**Acceptance Scenarios**:

1. **Given** any menu, **When** the player uses only Tab, arrow keys, Enter and Esc, **Then** every option is reachable and has a readable label.
2. **Given** Settings, **When** the player changes graphics quality, control mode, camera device, preview mirror, sensitivity, dead zone, smoothing, cruise speed preset, chase camera distance, reduced motion, debug panel or volume/mute, **Then** the change takes effect and survives a reload. Exception: a saved camera control mode is kept as a preference but, after a reload, takes effect only once the player consents again (User Story 2, scenario 7).
3. **Given** stored settings are corrupt, **When** the game loads, **Then** defaults are used, a notice is shown and the game works.
4. **Given** storage is unavailable, **When** the game loads, **Then** it works for the session and explains that settings and best times will not be kept.
5. **Given** reduced motion is on, **When** flying, **Then** camera shake and speed lines are off and field-of-view changes stay small.
6. **Given** the player has interacted with the page, **When** they fly, pass a ring or collide, **Then** wind sound follows speed and a chime or collision sound plays; **Given** no interaction yet, **Then** no audio starts.
7. **Given** mute or a lower volume, **When** sounds play, **Then** they respect the setting.

---

### User Story 8 - Delivery (Priority: P2)

A maintainer pushes a change; automated checks run, and a passing change on `main` is deployed to https://witchrider.thixpin.me on Cloudflare Pages at no hosting cost. Pull requests get a preview deployment.

**Why this priority**: The game must be shippable and verifiable.

**Independent Test**: Open a pull request and confirm checks run and a preview URL is posted; merge it and confirm https://witchrider.thixpin.me serves the new build over HTTPS and passes the post-deploy smoke test.

**Acceptance Scenarios**:

1. **Given** a clean clone, **When** the documented commands run, **Then** install, lint, typecheck, unit tests, browser tests and build all succeed.
2. **Given** a push or pull request, **When** CI runs, **Then** install, lint, type check, unit tests, browser tests, the free-tier size check and the build all run, and nothing deploys if any of them fail.
3. **Given** a pull request from a branch in this repository, **When** checks pass, **Then** a preview is deployed to a Cloudflare Pages preview URL; pull requests from forks are checked but not deployed.
4. **Given** a push to `main` with passing checks, **When** CI deploys, **Then** https://witchrider.thixpin.me serves the new build with a valid HTTPS certificate, `http://` redirects to `https://`, and the game works, including the tracking model, with no requests to other sites.
5. **Given** a bad production deploy, **When** the maintainer rolls back to a previous deployment, **Then** the earlier version is served again without a rebuild.
6. **Given** the docs, **When** a maintainer reads them, **Then** they find setup, controls, calibration, troubleshooting, browser support, privacy behavior, the one-time Cloudflare, DNS and GitHub secrets setup, deployment and rollback steps, free-tier limits, asset licenses, a manual seated camera checklist, measured performance, and requirement-to-test traceability.

---

### User Story 9 - Ghost replay (Priority: P3, optional)

In Time Trial, a translucent ghost replays the player's best run.

**Why this priority**: Nice to have; the MVP is complete without it.

**Independent Test**: Finish two time trials; the second shows a ghost that follows the first run's path.

**Acceptance Scenarios**:

1. **Given** a saved best run, **When** a new time trial starts, **Then** a ghost follows the saved path; the ghost is built from game state only, never from camera data.

---

### Edge Cases

- Camera permission is revoked or the device is unplugged mid-flight: tracking goes straight to the error status, the game pauses, and keyboard is offered.
- The player switches tabs or minimizes the window: the game pauses and the camera turns off; returning requires a deliberate resume (and restarting the camera, if it was in use).
- Very slow frames or a tab that was in the background: the simulation catches up in limited steps instead of jumping or passing through walls.
- Very high speed near thin obstacles or rings: crossings and collisions are still detected (no passing through).
- Two people, or none, in frame: shoulders and hips that don't match the calibrated size are treated as unreliable.
- Bright backlight or low light: samples are rejected as unreliable rather than turned into control input.
- The player calibrates with extreme movements: samples outside the comfortable range are rejected.
- Mirrored preview: left/right control never flips when the mirror setting changes.
- Insecure page (not HTTPS or localhost): camera options are disabled and the reason is explained.
- A deploy fails halfway or CI is down: the previously deployed version stays live; Cloudflare Pages switches deployments atomically.
- The build grows past a free-tier file limit: CI fails before deploying.
- The tracking model is slow to load: keyboard play is available while it loads.
- A race is paused during the countdown or near the finish: paused time is not counted.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: Players MUST be able to fly with the keyboard: A/D steer, W/S pitch, Shift boost, Space brake, Esc pause, Enter confirm or resume. Flight MUST stay inside the world's horizontal and altitude limits, with a warning and a gentle turn back near the edge.
- **FR-002**: The system MUST offer opt-in camera control with explicit consent, a framing check for shoulders and hips, neutral plus four seated calibration samples (left, right, up, down), rejection of poor samples, and a left/right and climb/dive check in mirrored and unmirrored preview. Camera activation MUST require explicit consent held only in memory for the current page session. Restoring a saved camera preference MUST leave keyboard active until the player opts in, and Settings MUST use the same activation gate. Camera frames MUST be processed on the device at up to 30 Hz. On any camera, permission, browser or model failure, keyboard play MUST be offered.
- **FR-003**: After 300 ms without reliable camera input, the system MUST return steering and pitch to neutral and reduce speed. After 1.5 s it MUST pause. Recovery MUST only make resuming available; play continues only on a deliberate player action, and speed builds up gradually.
- **FR-004**: The system MUST generate a repeatable world from a seed, with a city, river valley, forest and mountains, a scenic spawn point, visible rings and a guided route. Free Flight MUST have no timer.
- **FR-005**: Race MUST start after a countdown, count each ring once only when it is passed in order, within its radius and in the right direction, show feedback for a missed ring and require it to be passed, and end with a results screen offering restart.
- **FR-006**: Time Trial MUST use the race course and keep the best valid time across reloads. A valid time means every ring passed in order, paused time excluded, and no debug or tuning overrides used.
- **FR-007**: Settings MUST include graphics quality, control mode (keyboard or camera), camera device, preview mirror, camera preview corner (FR-026), sensitivity, dead zone, smoothing, cruise speed preset (Slow, Normal, Fast), chase camera distance, reduced motion, debug panel on/off, and volume/mute, all usable from the keyboard. The system MUST recover from corrupt or unavailable storage without crashing.
- **FR-008**: The project MUST build to static files served from Cloudflare Pages at https://witchrider.thixpin.me, with all assets (including the tracking model) served from that origin, and MUST include deployment instructions, asset licenses, automated keyboard and browser tests, and a manual seated camera checklist.
- **FR-009**: Keyboard and camera MUST produce the same normalized control signal: steer and pitch from -1 to 1, throttle from 0 to 1, boost, brake, confidence, timestamp and tracking status. Flight behavior MUST NOT depend on which source is used.
- **FR-010**: Camera input MUST be stabilized with outlier rejection, smoothing, a dead zone with hysteresis, and clamping. Smoothing, dead zone and sensitivity MUST be adjustable. Stale frames MUST be dropped, not queued.
- **FR-011**: An optional debug panel MUST show tracked landmarks, marker positions, raw and filtered values, confidence, tracking status, inference rate and time, frame time, and an estimated latency.
- **FR-012**: The system MAY use two optional colored markers on the prop to improve pitch input when they are clearly visible, and MUST fall back to wrist position when they are not.
- **FR-013**: Flight MUST be simulated at a fixed rate with a limit on catch-up steps, so behavior is the same at different frame rates and fast movement cannot pass through obstacles or rings.
- **FR-014**: A collision MUST slow the broom and push it clear. Repeated collisions, or ending up inside the terrain, MUST respawn the broom at the last ring passed in the current run, in any mode including Free Flight (or at spawn if none), facing the next ring, with brief protection from further hits. Collisions MUST NOT show injuries.
- **FR-015**: A chase camera MUST follow the broom smoothly, with a distance the player can set (FR-007) and a speed-based field-of-view change of at most 15° above the base view. Reduced motion MUST turn off camera shake and speed lines and limit field-of-view change to at most 5°.
- **FR-016**: The HUD MUST show speed, altitude, heading, the direction and distance to the next ring, the timer (race and trial), ring progress, tracking confidence and status, and a pause indicator, and MUST stay readable at window sizes from 1280×720 to 1920×1080: text at least 16 CSS px, contrast at least 4.5:1, and no overlapping elements.
- **FR-017**: Audio MUST include wind that follows speed, a ring chime and a collision sound, with separate volume and mute. Audio MUST start only after a player action.
- **FR-018**: Camera frames, landmarks and calibration data MUST stay in memory on the device and MUST NOT be stored, uploaded or sent anywhere. The camera MUST turn off when the player leaves the game, switches to keyboard, or hides the page. The game MUST collect no telemetry.
- **FR-019**: The game MUST pause when the page is hidden, and MUST explain and disable camera options when the browser is unsupported or the page is not secure.
- **FR-020**: The main menu MUST offer Play, Free Flight, Race, Time Trial, Settings, Controls and Calibration. A Controls screen MUST explain keyboard and camera controls, including the seated safety guidance.
- **FR-021** *(optional)*: Time Trial MAY show a ghost of the best run, recorded from game state only.
- **FR-023**: Every push and pull request MUST run install, lint, type check, unit tests, browser tests, the build and a free-tier size check in GitHub Actions. Pushes to `main` that pass MUST deploy to production with Wrangler; same-repository pull requests that pass MUST deploy a preview. A post-deploy smoke test MUST check the deployed site.
- **FR-024**: The production site MUST be served only over HTTPS with a certificate managed by Cloudflare, MUST redirect HTTP to HTTPS, and MUST send security headers that allow the camera only for this site and allow network requests only to this site.
- **FR-025**: Hosting and CI/CD MUST cost $0 per month: Cloudflare Pages Free plan with no paid add-ons, no Pages Functions or Workers, no Cloudflare Web Analytics, and GitHub Actions within the free allowance. Deployment credentials MUST be stored only as GitHub Actions secrets with the least permissions needed.
- **FR-022**: The project MUST keep an implementation status document and a requirement-to-test traceability table up to date, and MUST record measured performance (device, browser, quality, average and 95th-percentile frame time, inference time and rate) or mark it as unmeasured.
- **FR-026**: During camera-controlled flight the system MUST offer a mini camera preview (picture-in-picture) in a selectable corner: top-left, top-right, bottom-left, bottom-right, or off (default bottom-right). It MUST follow the preview mirror setting, show frames only from the in-memory camera stream (never stored or uploaded), and be removed as soon as the camera or the flight stops. The corner is a persisted setting.
- **FR-027**: The rider MUST read as a dynamic broom flyer: leaning forward, both hands on the broom handle, legs straddling it, a pointed hat and a cape that streams back and flutters more with speed, with the rider and broom banking and rolling into turns. The design MUST be original (no characters, logos or color schemes from existing franchises).
- **FR-028**: Flight MUST feel fast: cruise speeds Slow 30, Normal 42 and Fast 55 m/s, boost 75 m/s, with a speed-based field of view that starts widening from slow cruise (still within FR-015 limits), speed lines and camera shake (both off with reduced motion).
- **FR-029**: Course rings MUST sit low, weaving between buildings and trees: each ring's lowest point is 3–12 m above the ground below it when a clear spot exists near its waypoint, every ring keeps at least 3 m from any obstacle, and the straight path between consecutive rings keeps at least 4 m from any obstacle.
- **FR-030**: The site MUST show an original favicon served from its own origin.

### Key Entities

- **Control state**: the normalized steering, pitch, throttle, boost, brake, confidence, timestamp, tracking status and source that the flight uses.
- **Tracking status**: inactive, calibrating, tracking, stale, lost, resumable or error; decides what control input is allowed and when the game pauses.
- **Calibration profile**: the player's neutral pose and comfortable ranges for the current session; memory only, never stored.
- **Flight state**: position, velocity, heading, pitch, bank and speed, plus recent collisions and respawn protection.
- **Course**: a seed, a spawn point, and ordered rings, each with a center, facing direction and radius.
- **Race state**: mode, phase (countdown, running, paused, finished), next ring, elapsed time, missed-ring flag and validity.
- **Settings**: the player's choices from FR-007; stored locally.
- **Best time**: the best valid time per course, and optionally a ghost path; stored locally.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: An automated keyboard run completes the seeded course with every ring counted exactly once, in order, and no ring skipped or counted twice.
- **SC-002**: With synthetic input, tracking loss meets FR-003 timings within one simulation step, speed never increases while tracking is stale or lost, stale samples are never applied, and a simulated camera or model failure leaves keyboard play available.
- **SC-003**: From a clean clone, a locked dependency install, lint, type check, unit tests, browser tests and the static build all succeed with the documented commands.
- **SC-004**: Performance is recorded per tested device and browser: average and 95th-percentile frame time at High and Low quality, against targets of 60 FPS (High, capable desktop) and 30 FPS (Low), plus inference time and rate. Any device or check not run is recorded as "unmeasured". Physical camera checks are recorded separately as passed, failed or unverified.
- **SC-005**: An automated browser test confirms that, after the page loads, playing with camera control makes no network requests and writes nothing to storage except settings and best times.
- **SC-006**: An automated browser test confirms the camera is turned off within 1 s of leaving the game, switching to keyboard, or hiding the page.
- **SC-007**: Every menu and setting can be reached and changed with the keyboard alone, as checked by an automated browser test.
- **SC-008**: Every push to `main` with passing checks is live at https://witchrider.thixpin.me within 10 minutes of the push, and a failing check never deploys.
- **SC-009**: The post-deploy smoke test confirms a valid HTTPS certificate, an HTTP-to-HTTPS redirect, the security headers, correct content types for the model and WASM files, and a working menu, on every production deploy.
- **SC-010**: Monthly hosting and CI/CD cost is $0, and the build stays within the Cloudflare Pages Free file-count and file-size limits, as checked in CI.

## Assumptions

Defaults chosen where the input did not specify (details and alternatives in [research.md](./research.md)):

- Players use a desktop browser with WebGL2 (latest Chrome or Edge as the main target; Firefox and Safari best effort). Mobile is out of scope.
- "Reliable" camera input means shoulders and hips are clearly visible (at least 60% confidence) and the torso size is close to the calibrated size.
- When tracking goes stale, speed falls to half of cruise speed over 0.5 s; after resuming, it builds back to cruise over at least 1 s.
- The world is 4 km × 4 km, with flight allowed between 5 m and 600 m altitude; warnings start 100 m from the edge.
- A missed ring adds no time penalty; the player must turn back and pass it.
- A comfortable calibration movement is at most 20° of torso lean from neutral and at most 0.6 × torso length of hand travel up or down; larger samples are rejected.
- Calibration is not stored; the player recalibrates each session because it is derived from their body.
- Boost and brake are keyboard only during camera play.
- All art, models and sounds are original or procedural; any third-party asset (such as the tracking model) is documented with its license.
- Hosting is Cloudflare Pages (Free plan), project `witchrider`, production branch `main`, custom domain `witchrider.thixpin.me`. This replaces the S3 + CloudFront option in the source prompt to keep hosting at $0.
- The Cloudflare account, Pages project, custom domain, DNS record and GitHub secrets are set up once by the account owner, following `docs/deployment.md`; the pipeline never creates or changes them.
- DNS for `thixpin.me` may be on Cloudflare (record created automatically when the domain is added) or at another provider (a `CNAME witchrider → witchrider.pages.dev` is added by hand). Both paths are documented.
- The GitHub repository is public (unlimited Actions minutes) or, if private, CI stays within the GitHub Free allowance of 2,000 minutes per month.
