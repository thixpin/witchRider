# Architecture

WitchRider is a client-only static site: TypeScript, Vite and Three.js (WebGL2), with optional pose tracking through MediaPipe Tasks Vision (model and WASM served from `public/models/`). There is no server code. The design comes from [plan.md](../specs/001-witchrider-mvp/plan.md); this page maps it onto the code that exists in `src/`.

## Data flow

```mermaid
flowchart LR
  KB[Keyboard] --> KP[input/keyboard-provider]
  CAM[Webcam] --> CS[input/camera-session]
  CS --> IL[tracking/inference-loop<br/>pose-landmarker]
  IL --> PM[tracking/pose-mapping<br/>+ calibration profile]
  PM --> FI[tracking/filters]
  FI --> TS[tracking/tracking-status<br/>+ loss-effects]
  TS --> WP[input/webcam-provider]
  KP --> CTL[ControlState]
  WP --> CTL
  CTL --> LOOP[app/game-loop<br/>fixed 1/60 s step]
  LOOP --> FL[flight/step<br/>collision, bounds, respawn]
  FL --> GP[gameplay<br/>race, time trial, ring hunt, gems]
  FL --> RN[render + world<br/>Three.js scene]
  MAP[public/maps/yangon] --> MC[persistence/map-cache]
  MC --> CST[world/city-stream<br/>world/map-streamer]
  CST --> RN
  CST -. colliders .-> FL
  GP --> UI[ui<br/>HUD, menus, results]
  UI --> PS[persistence<br/>settings, best times]
```

Both providers produce the same `ControlState` (see [contracts/input-provider.md](../specs/001-witchrider-mvp/contracts/input-provider.md)), so the flight simulation does not know which one is active.

## Module map

| Folder | Role | Main files |
|---|---|---|
| `src/main.ts` | Entry point | |
| `src/app/` | Composition root: lifecycle, screen router, game loop, renderer, camera activation gate, page-visibility handling, e2e-only hooks | `game.ts`, `game-loop.ts`, `renderer.ts`, `screens.ts`, `control-switch.ts`, `visibility.ts`, `capabilities.ts`, `test-hook.ts`, `pose-stub.ts`, `e2e-options.ts` |
| `src/config/` | Tuning constants and quality presets (Low, Medium, High) | `tuning.ts`, `quality.ts` |
| `src/input/` | `InputProvider` interface and implementations; camera stream ownership | `input-provider.ts`, `control-state.ts`, `keyboard-provider.ts`, `webcam-provider.ts`, `mock-provider.ts`, `camera-session.ts` |
| `src/tracking/` | Pose pipeline: model loading, inference timer, body metrics, calibration, filters, reliability, status machine, loss effects, colour-marker detector. Pure | `pose-landmarker.ts`, `inference-loop.ts`, `pose-mapping.ts`, `calibration.ts`, `filters.ts`, `reliability.ts`, `tracking-status.ts`, `loss-effects.ts`, `marker-detector.ts`, `types.ts` |
| `src/flight/` | Flight state and fixed-step physics, speed control, collision (including oriented boxes), world bounds, respawn, effects, rider animation values. Pure | `step.ts`, `flight-state.ts`, `speed-control.ts`, `collision.ts`, `bounds.ts`, `respawn.ts`, `effects.ts`, `rider-animation.ts` |
| `src/gameplay/` | Game modes and scoring: free flight, race, time trial, ring hunt, secret gems, ring crossing. Pure | `free-flight.ts`, `race-mode.ts`, `race-state.ts`, `time-trial.ts`, `ring-hunt.ts`, `gems.ts`, `ring-crossing.ts` |
| `src/world/` | Scene content: seeded PRNG, terrain, sky, water, river valley, forest, rings, course, baked Yangon map types, chunk meshes, facades, landmarks, Shwedagon stupa, traffic, chunk streaming | `yangon-map.ts`, `map-streamer.ts`, `city-stream.ts`, `city-chunks.ts`, `course.ts`, `world.ts`, `traffic-sim.ts`, `traffic.ts`, others |
| `src/render/` | Three.js-only views kept out of `flight/`: chase camera, procedural rider and broom model | `chase-camera.ts`, `rider-model.ts` |
| `src/persistence/` | `localStorage` adapter with schema and memory fallback, settings, best times, map chunk cache | `storage.ts`, `settings-schema.ts`, `settings-store.ts`, `best-times.ts`, `map-cache.ts` |
| `src/ui/` | DOM screens: main menu, consent, calibration wizard, camera error, tracking-lost pause, debug panel, flight camera preview (PiP), HUD, settings, controls, pause, countdown, results, notices, speed lines, a11y helpers | `calibration-wizard.ts`, `consent-screen.ts`, `tracking-pause.ts`, `debug-panel.ts`, `camera-pip.ts`, `hud.ts`, others |
| `src/audio/` | Wind and sound effects, volume and mute; starts on a user gesture | `audio-engine.ts`, `wind.ts`, `sfx.ts` |

## Input

- **Keyboard** (`input/keyboard-provider.ts`) supports every mode and is the default.
- **Webcam** (`input/webcam-provider.ts`) is opt-in. `app/control-switch.ts` is the only place the camera is started and refuses without consent given on the consent screen in this page session. `input/camera-session.ts` owns the `MediaStream` and stops every track on `stop()`.
- **Mock** (`input/mock-provider.ts`) feeds scripted input in tests.

## Tracking pipeline

1. `tracking/inference-loop.ts` runs pose inference on its own timer, decoupled from rendering. It targets 30 Hz and drops to no less than 15 Hz when inference is slow; only the newest frame is used.
2. `tracking/pose-mapping.ts` turns landmarks into body metrics (torso lean of the shoulder midpoint over the hip midpoint, wrist height above the hips in torso lengths) and maps them through the calibration profile to raw steer and pitch. The mirror setting affects only the preview drawing, never the control mapping.
3. `tracking/filters.ts` smooths each axis (outlier gate, One Euro filter, dead zone).
4. `tracking/tracking-status.ts` is a time-driven state machine: `inactive → calibrating → tracking ⇄ stale → lost → resumable → tracking` (plus `error`). `tracking/loss-effects.ts` applies its effect on control. See [contracts/tracking-status.md](../specs/001-witchrider-mvp/contracts/tracking-status.md) and [calibration.md](calibration.md).

`tracking/marker-detector.ts` finds the optional prop marker pair (FR-012) by colour. When a pair is chosen in Settings, `input/webcam-provider.ts` copies each new frame to a 160×120 in-memory canvas, detects both markers and adds the prop height to the body metrics; `pose-mapping.ts` uses it with the marker ranges from calibration while the pair is confident, and the wrists otherwise.

## Flight simulation and loop

`app/game-loop.ts` has a pure `FixedStepper` (accumulator, no timers) driven by `requestAnimationFrame`. The simulation steps at a fixed `SIM.dt = 1/60 s` with at most `SIM.maxCatchUpSteps = 5` steps per rendered frame (`config/tuning.ts`); rendering interpolates between steps. Frame time is clamped to 0.25 s. `flight/step.ts` advances the flight state; `flight/collision.ts`, `bounds.ts` and `respawn.ts` handle obstacles, the world edge and recovery.

## Gameplay

`src/gameplay/` holds the modes: free flight, race and time trial over the Yangon course (`race-state.ts`, `ring-crossing.ts`), ring hunt (timed score run with vanishing and narrow rings) and secret gems. They consume flight state and produce scores and timer state; they do not render.

## World and map streaming

The city comes from baked OpenStreetMap data in `public/maps/yangon/` (`manifest.json` plus `<i>_<j>.json` chunks, produced by `scripts/bake-yangon-map.mjs`).

- `persistence/map-cache.ts` fetches chunks, checks each against the SHA-256 in the manifest and stores verified chunks in Cache Storage (`witchrider-map-v1`).
- `world/map-streamer.ts` (pure) decides which chunks are needed: the 3×3 chunks around the broom.
- `world/city-stream.ts` loads chunks through the cache, registers their colliders before a chunk counts as ready, builds meshes with `world/city-chunks.ts` and disposes far chunks.

See [contracts/map-streaming.md](../specs/001-witchrider-mvp/contracts/map-streaming.md).

## Render

`app/renderer.ts` wraps the `THREE.WebGLRenderer` and applies the quality preset (pixel-ratio cap, shadows, draw distance, antialiasing; `config/quality.ts`). `src/render/` holds the chase camera and the rider model; scene content lives in `src/world/`.

## Purity rule

`src/flight/`, `src/tracking/` and `src/gameplay/` contain no DOM or Three.js imports so they can be tested with synthetic input under Vitest (constitution Principle III). `tests/unit/purity.test.ts` enforces this: it fails if a file in those folders imports `three` or uses `document`, `window`, `navigator`, `localStorage`, `requestAnimationFrame` or `HTMLElement`. `world/map-streamer.ts` is also written to be pure but is not covered by that test.

## Test hooks

`__E2E__` is a compile-time constant defined in `vite.config.ts` and true only for `vite build --mode e2e` (used by `npm run test:e2e`). Production builds compile the hooks away.

- `app/test-hook.ts`: with `?test=1`, exposes a frozen, read-only `window.__witchrider` whose `state()` returns a snapshot (screen, mode, pause, sim time, renderer info, map, hunt state, and more).
- `app/pose-stub.ts`: with `?test=1&pose=stub|fail|slow`, replaces the pose model so tests can feed landmarks through `window.__poseStubValue` or simulate a load failure or a hang.
- `app/e2e-options.ts`: with `?test=1&rings=N`, shortens the course; e2e builds also allow up to 30 catch-up steps per frame because the software-rendered test browser draws only a few frames per second.
