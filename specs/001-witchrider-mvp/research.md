# Research: WitchRider MVP

Phase 0 decisions for [plan.md](./plan.md). Each entry: Decision / Rationale / Alternatives considered. Numeric values are starting defaults, exposed in `src/config/` and tunable in settings where noted.

## R-01 Pose inference

- **Decision**: `@mediapipe/tasks-vision` Pose Landmarker (lite model, `VIDEO` running mode). Model file and WASM bundle copied into `public/models/` and loaded from same origin.
- **Rationale**: Browser-native, maintained, gives shoulder/hip/wrist landmarks with visibility scores; local hosting satisfies Principle V and the no-remote-assets constraint.
- **Alternatives**: TensorFlow.js MoveNet (extra runtime weight, similar accuracy for this use); full/heavy model (higher latency, kept as a quality option only if measured worthwhile).
- **Open check during Phase 2**: confirm license text for model and WASM goes into `docs/licenses.md`.

## R-02 Inference cadence and threading

- **Decision**: Inference loop on its own timer, target 30 Hz, adaptive down to 15 Hz if inference time exceeds budget. Only the latest frame is processed; if a call is in flight, the new frame is skipped (drop, never queue). Try running in a Web Worker with `OffscreenCanvas`/`ImageBitmap` transfer; fall back to main thread if the worker path fails feature detection or measured benefit is absent.
- **Rationale**: Principle IV (decoupled rendering); stale-frame dropping bounds latency.
- **Alternatives**: Run inference inside `requestAnimationFrame` (couples FPS to inference); always-worker (not all browsers support the needed transfer path reliably).

## R-03 Camera-to-control mapping

- **Decision**:
  - Steer: angle of the vector from hip midpoint to shoulder midpoint, minus calibrated neutral, divided by calibrated left/right range → [-1, 1].
  - Pitch: wrist-midpoint height (or prop marker centroid when marker confidence ≥ threshold) relative to neutral, normalized by torso length and calibrated up/down range → [-1, 1].
  - Throttle: automatic cruise; settings offer speed presets (Slow / Normal / Fast). Space brake and Shift boost remain keyboard-only.
  - Comfort cap (constitution II): a calibration sample is rejected if torso lean exceeds 20° from neutral or hand travel exceeds 0.6 × torso length; it must also exceed 2× the dead zone. The wizard asks for a smaller movement when a sample is too large.
  - Mirroring: the preview mirror flag affects only the displayed video; coordinate transforms always use unmirrored image space, with "player's left" defined explicitly and covered by a unit test.
- **Rationale**: Torso lean and wrist height are the most reliable signals from one frontal camera; spec clarification fixes cruise throttle.
- **Alternatives**: Depth-based forward lean for throttle (unreliable from monocular camera); prop orientation from markers alone (fails under occlusion).

## R-04 Filtering and "reliable input"

- **Decision**: Pipeline per axis: outlier rejection (reject jumps > 0.5 normalized units within one sample) → One Euro filter (min cutoff 1.0 Hz, beta 0.02, d-cutoff 1.0 Hz; "smoothing" setting scales min cutoff) → dead zone (default 0.08, setting) → hysteresis (0.02 around dead-zone edge) → sensitivity gain (setting) → clamp.
  - A sample is **reliable** when mean visibility of both shoulders and both hips ≥ 0.6 and torso length is within 50–200% of calibrated length.
  - **Stale** (300 ms without a reliable sample): steer and pitch ramp to 0 over 250 ms; throttle target ramps to 50% of cruise over 500 ms.
- **Rationale**: One Euro is time-aware and handles variable inference rate better than fixed-alpha EMA.
- **Alternatives**: Fixed EMA (simpler, lags at low rates); Kalman filter (unneeded complexity).

## R-05 Optional prop markers

- **Decision**: Two user-selected contrasting colors. Downscaled frame → HSV threshold per color → connected-component blob → centroid + area filter (reject < 0.1% or > 10% of frame) → confidence from area stability and color separation. Used for pitch only when confident; otherwise wrists.
- **Rationale**: Canvas-only, no dependency; MediaPipe does not detect brooms.
- **Alternatives**: OpenCV.js (large download, not justified, Principle V).

## R-06 Ring crossing and race rules

- **Decision**: Each simulation step tests the segment `prevPos → pos` against the plane of the *next* ring only. A crossing counts if the intersection point is within the ring radius and the crossing direction matches the ring normal. Each ring counts at most once.
  - **Missed ring**: passing through the plane of the next ring outside its radius, or passing a later ring first, shows a "Missed ring – turn back" message and an arrow; the player must still pass the missed ring. No time penalty.
  - **Valid time**: all rings passed in order, timer runs from countdown end to last ring, time while paused excluded, no debug or tuning overrides active. Only valid times are stored.
- **Rationale**: Segment test prevents skipping at high speed; requiring the missed ring makes skipping impossible (SC-001).
- **Alternatives**: Sphere-overlap trigger (double counts, misses at speed); auto-advance on miss (allows shortcuts).

## R-07 Flight model and collision

- **Decision**: Custom arcade model, fixed 60 Hz, max 5 steps per frame, render interpolation. Speed-dependent turn rate, bounded pitch (±35°), visual bank up to 45° with auto-level. Collision: player is a sphere; world uses heightfield terrain + axis-aligned boxes for buildings + cylinders for trees, swept-sphere test with substeps when displacement > radius. On hit: speed × 0.4, push out along normal; three hits within 3 s or penetration below terrain → respawn at last passed ring (or spawn) facing the next ring, 2 s invulnerability.
- **Rationale**: Deterministic, cheap, sufficient for arcade feel.
- **Alternatives**: Rapier (WASM size and complexity without a demonstrated need).

## R-08 World bounds and determinism

- **Decision**: Square world of 4 km × 4 km, altitude 5–600 m above terrain/sea level. Approaching a boundary within 100 m shows a warning and applies a soft turn-back force; the hard limit clamps position. World and course from a 32-bit seed via `mulberry32`; same seed produces the same scenery (verified by hashing generated instance transforms).
- **Rationale**: Spec FR-001 "bounded" and FR-004 "repeatable" need concrete, testable definitions.
- **Alternatives**: Invisible walls only (abrupt); `Math.random` (non-repeatable).

## R-09 Rendering and quality presets

- **Decision**: WebGL2 `WebGLRenderer`. Presets Low / Medium / High control DPR cap (1.0 / 1.5 / 2.0), shadow on/off, draw distance, vegetation density and fog. Buildings and trees use `InstancedMesh`; terrain in chunks with 2 LOD levels; frustum culling default. Reduced motion disables camera shake, speed lines and FOV change > 5°.
- **Rationale**: Principle IV; measure before adding more optimization.
- **Alternatives**: WebGPU (optional, not a baseline dependency).

## R-10 UI, HUD and audio

- **Decision**: Plain DOM + CSS overlay; screens are `<section>` elements with focus management, `aria-live` for countdown, missed-ring and tracking-status messages. HUD: speed, altitude, heading, next-ring direction arrow and distance, timer, ring progress, tracking confidence, pause indicator. Audio via Web Audio API: procedural wind noise with gain from speed, synthesized chime and thud; master/effects volume and mute; `AudioContext` created on first user gesture.
- **Rationale**: No framework needed for ~8 screens; no audio asset licensing.
- **Alternatives**: React/Vue (dependency without need).

## R-11 Testing strategy

- **Decision**: Vitest for pure modules with synthetic landmark sequences in `tests/fixtures/`. Playwright on Chromium with `--use-fake-device-for-media-stream`, plus an injectable `MockProvider` and a pose-model stub to simulate model failure. A test-only query flag (`?test=1`) exposes a read-only game state hook for assertions; not enabled in production builds. Privacy e2e: record all requests after initial load and assert none, and assert localStorage contains only allow-listed keys.
- **Rationale**: SC-001–SC-003 require automated, deterministic checks; hardware checks stay in the manual checklist (Principle III).

## R-12 Hosting

- **Decision**: `vite build` → `dist/`. Document S3 (private bucket) + CloudFront with Origin Access Control, HTTPS redirect, long cache for hashed assets, short cache for `index.html`, `application/wasm` for `.wasm` and `application/octet-stream` for `.task` model files. No infrastructure is provisioned by this project.
- **Rationale**: `getUserMedia` needs a secure context; WASM streaming compile needs the correct MIME type.
