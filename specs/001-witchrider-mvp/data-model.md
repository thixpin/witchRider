# Data Model: WitchRider MVP

All entities are in-memory TypeScript types unless marked **persisted**. Persisted shapes are defined in [contracts/storage.md](./contracts/storage.md).

## ControlState

Produced by every `InputProvider`; consumed only by the flight simulation. See [contracts/input-provider.md](./contracts/input-provider.md).

| Field | Type | Rules |
|---|---|---|
| steer | number | [-1, 1]; negative = player's left |
| pitch | number | [-1, 1]; positive = climb |
| throttle | number | [0, 1]; camera provider uses the cruise speed preset |
| boost | boolean | keyboard only in MVP |
| brake | boolean | |
| confidence | number | [0, 1]; keyboard = 1 |
| status | TrackingStatus | see below |
| timestamp | number | `performance.now()` ms of the source sample |
| source | `'keyboard' \| 'camera' \| 'mock'` | |

## TrackingStatus

`'inactive' | 'calibrating' | 'tracking' | 'stale' | 'lost' | 'resumable' | 'error'` with transitions in [contracts/tracking-status.md](./contracts/tracking-status.md). Keyboard is always `tracking`.

## PoseSample (memory only, never persisted)

| Field | Type | Rules |
|---|---|---|
| landmarks | shoulders L/R, hips L/R, wrists L/R: `{x, y, visibility}` | normalized image coords, unmirrored |
| marker | `{x, y, area, confidence}` or null | |
| timestamp | number | dropped if older than 300 ms when consumed |
| reliable | boolean | per [research.md](./research.md) R-04 |

## CalibrationProfile (memory only for the session)

| Field | Type | Rules |
|---|---|---|
| neutralLean, neutralPitch | number | captured from neutral sample |
| leftRange, rightRange, upRange, downRange | number | each must exceed 2× dead zone and stay under the comfort cap (lean ≤ 20° from neutral; hand travel ≤ 0.6 × torso length, research R-03); otherwise the sample is rejected and re-requested |
| torsoLength | number | used for normalization and reliability check |
| pitchSource | `'wrist' \| 'marker'` | |
| createdAt | number | |

Not persisted: it is derived from body landmarks (Principle I). Recalibration is required each session.

## FlightState

| Field | Type | Rules |
|---|---|---|
| position | Vec3 (m) | clamped to world bounds (R-08) |
| velocity | Vec3 (m/s) | |
| yaw, pitch, bank | number (rad) | pitch ±35°, bank ±45° |
| speed | number | 0..maxBoostSpeed; never increases while status ∈ {stale, lost, resumable} |
| invulnerableUntil | number | sim time after respawn |
| respawnPoint | transform | last ring passed in the current run (any mode), else spawn |
| recentHits | number[] | sim times of collisions in last 3 s |

## World / Course

| Entity | Fields | Rules |
|---|---|---|
| WorldConfig | seed, size, regions[] (city, riverValley, forest, mountains), quality | same seed ⇒ same output hash |
| Collider | `heightfield \| box \| cylinder` + transform | |
| Ring | index, center Vec3, normal Vec3, radius | indices contiguous from 0 |
| Course | id, seed, rings[], spawn transform | rings reachable within bounds; validated by test |

## RaceState

| Field | Type | Rules |
|---|---|---|
| mode | `'free' \| 'race' \| 'trial'` | free has no timer and no ring order |
| phase | `'countdown' \| 'running' \| 'paused' \| 'finished'` | |
| nextRing | number | increments by exactly 1 per valid crossing |
| elapsedMs | number | excludes paused time |
| missedRing | boolean | set on miss, cleared on valid crossing of `nextRing` |
| valid | boolean | false if debug/tuning overrides were used |

State: `countdown → running ⇄ paused → finished`; restart returns to `countdown`.

## Settings (persisted)

quality, controlMode (`keyboard \| camera`; a saved preference only, it never grants camera consent, and keyboard is active after reload until the player opts in again), cameraDeviceId, mirrorPreview, cameraPreview (flight mini preview corner: `top-left \| top-right \| bottom-left \| bottom-right \| off`, default `bottom-right`, FR-026), sensitivity, deadZone, smoothing, cruisePreset (cruise speed preset: `slow \| normal \| fast`), chaseDistance (near / normal / far), reducedMotion, showDebug, masterVolume, effectsVolume, muted. Each field is range-validated; invalid fields reset to defaults individually.

## BestTimes (persisted)

Map of `courseId → { timeMs, achievedAt }`. Only `valid` Time Trial results are written. Optional ghost (if implemented) stores sampled FlightState positions/orientations only, never camera data.
