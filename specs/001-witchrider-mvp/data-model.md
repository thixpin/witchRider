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
| markers | `{a, b: {x, y, area, confidence} \| null, confidence}` or null | only when `markerColors` is not `off`; found on a 160×120 copy of the frame (research R-05); never stored |
| timestamp | number | dropped if older than 300 ms when consumed |
| reliable | boolean | per [research.md](./research.md) R-04 |

## CalibrationProfile (memory only for the session)

| Field | Type | Rules |
|---|---|---|
| neutralLean, neutralPitch | number | captured from neutral sample |
| leftRange, rightRange, upRange, downRange | number | each must exceed 2× dead zone and stay under the comfort cap (lean ≤ 20° from neutral; hand travel ≤ 0.6 × torso length, research R-03); otherwise the sample is rejected and re-requested |
| torsoLength | number | used for normalization and reliability check |
| pitchSource | `'wrist' \| 'marker'` | `'marker'` only when both markers were confident in the neutral, up and down captures |
| marker | `{neutralLift, upRange, downRange}` or absent | marker height (mean of both centroids) above the hips in torso lengths; set with `pitchSource: 'marker'`. In flight a confident marker pair (confidence ≥ `TRACKING.markerConfidence`) uses these ranges, otherwise pitch falls back to the wrist ranges (FR-012) |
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
| Collider (added) | `obb`: centre x/z, half-extents hx/hz, angle, y0..y1 | building boxes; drawn box = collision box (FR-035) |

## Yangon map (FR-031 – FR-035, FR-038)

| Entity | Fields | Rules |
|---|---|---|
| MapManifest | version, source (`© OpenStreetMap contributors`, ODbL), osmDate, origin {lat, lon}, chunkSize (m), bounds {minX, minZ, maxX, maxZ}, chunks[] | fetched with revalidation every load; `version` is part of the course id |
| ChunkEntry | key `"i,j"`, file, sha256 (hex of the file bytes), bytes | key = floor(x / chunkSize), floor(z / chunkSize) |
| MapChunk | key, buildings[], streets[], water[], ringSpots[], gemSpots[] | arrays sorted; numbers rounded to 0.1 m so rebakes are byte-stable |
| MapBuilding | x, z, hx, hz, angle, height, facade (0–4), roof (0 flat, 1 hipped, 2 dome), colour (0xRRGGBB or −1), archetype (0 shophouse, 1 house, 2 mid-rise, 3 tower, 4 civic, 5 religious) | hx, hz ≥ 1; 3 ≤ height ≤ 250; assigned to the chunk holding its centre; landmarks are excluded |
| MapLandmark | id (OSM), name, kind (`stupa \| church \| mosque \| station \| colonial \| tower \| hall`), x, z, hx, hz, angle, height | from `scripts/yangon-landmarks.json`; drawn and collided by kind |
| MapStreet | polyline [x, z][], kind (major, minor, alley) | used for ring and gem spots, guidance and drawing |
| MapWater | polygon [x, z][] | drawn at ground level; not solid |
| RingSpot | x, z, dirX, dirZ (along the street), clearWidth | ring spawned there fits within clearWidth (R-18) |
| GemSpot | x, y, z | ≥ 3 m from colliders, 3–10 m above ground (R-19) |
| BuildingTier (derived) | x, z, hx, hz, angle, y1 | `buildingTiers(b)`, pure: podium plus setback tiers for mid-rise and tower, all from ground level, nested inside the footprint; both meshes and colliders use it (FR-042) |
| MapTree | x, z, height, crown radius | OSM `natural=tree` plus rows along major roads; collider = trunk and crown cylinders; ≥ 3 m from ring spots, gems, course and takeoff line (FR-044) |
| MapProp | kind (0 lamp, 1 signboard), x, z, angle, size | on sidewalks; decorative, no collider; same clearances as trees |
| MapStreet (names) | + name index into the chunk's `names[]` (−1 none) | English name, else Myanmar (FR-046) |
| Township | name, nameMy, outline [x, z][] (simplified) | in the manifest; HUD shows the township containing the broom |
| Spawn | People's Park point, y = ground + 12, yaw facing Shwedagon | takeoff line clear by 6 m for 150 m (FR-041) |
| Vehicle / Pedestrian (memory) | street segment, lane offset, distance along, speed, colour | deterministic per chunk from its key; scenery only, no collisions (FR-045) |
| ChunkState (memory) | key, status (`missing \| loading \| ready \| failed`), colliders, meshes | ready only when colliders are registered |

## RingHunt (FR-036, FR-038)

| Field | Type | Rules |
|---|---|---|
| phase | `countdown \| running \| paused \| finished` | as RaceState |
| remainingMs | number | starts at 180 000; counts down in running only |
| active, next | HuntRing (Ring + narrow: boolean + points) | `active` removed on pass; `next` promoted; a new `next` drawn from the seeded PRNG |
| score | number | +100 per ring, +250 narrow-gap ring, +500 per gem |
| ringsPassed, narrowPassed | number | |
| gems | Set of gem ids collected | memory only, cleared on restart |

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

quality, controlMode (`keyboard \| camera`; a saved preference only, it never grants camera consent, and keyboard is active after reload until the player opts in again), cameraDeviceId, mirrorPreview, cameraPreview (flight mini preview corner: `top-left \| top-right \| bottom-left \| bottom-right \| off`, default `bottom-right`, FR-026), sensitivity, deadZone, smoothing, markerColors (optional prop markers, FR-012: `off \| pink-green \| blue-orange \| yellow-purple`, default `off`; the colour pair only, never anything seen by the camera), cruisePreset (cruise speed preset: `slow \| normal \| fast`), chaseDistance (near / normal / far), reducedMotion, showDebug, masterVolume, effectsVolume, muted. Each field is range-validated; invalid fields reset to defaults individually.

## BestTimes (persisted)

Map of `courseId → { timeMs, achievedAt }`. Only `valid` Time Trial results are written. Optional ghost (if implemented) stores sampled FlightState positions/orientations only, never camera data.
