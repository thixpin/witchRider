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
  - Throttle: automatic cruise; settings offer a cruise speed preset (Slow / Normal / Fast). Space brake and Shift boost remain keyboard-only.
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
  - Colour pairs are presets (pink/green, blue/orange, yellow/purple) with hues far apart, so `colorsOverlap` never reduces confidence. Marker height = mean y of both centroids, used only when pair confidence ≥ 0.5 (`TRACKING.markerConfidence`), and only with ranges calibrated from markers; wrist pitch keeps its own ranges.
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

- **Decision**: WebGL2 `WebGLRenderer`. Presets Low / Medium / High control DPR cap (1.0 / 1.5 / 2.0), shadow on/off, draw distance, vegetation density and fog. Buildings and trees use `InstancedMesh`; terrain in chunks with 2 LOD levels; frustum culling default. Speed-based FOV change is at most 15° above the base FOV. Reduced motion disables camera shake and speed lines and limits FOV change to 5°.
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

- **Decision**: Cloudflare Pages, Free plan, project `witchrider`, production branch `main`, deployed by Direct Upload of `vite build` output (`dist/`) with Wrangler. Custom domain `witchrider.thixpin.me`. Headers are set by a `_headers` file copied from `public/` into `dist/`:
  - `/assets/*` (hashed): `Cache-Control: public, max-age=31536000, immutable`
  - `/models/*` (unhashed model and WASM): `Cache-Control: public, max-age=86400`
  - `/*`: `Content-Security-Policy: default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self' blob:; connect-src 'self'; img-src 'self' data: blob:; media-src 'self' blob: mediastream:; style-src 'self'; frame-ancestors 'none'`, `Permissions-Policy: camera=(self), microphone=(), geolocation=()`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, `Strict-Transport-Security: max-age=31536000`
  - `index.html` keeps Pages' default revalidation, so new deploys are picked up at once.
  - If the pose library needs a looser CSP (for example `'unsafe-eval'`), widen it only as far as the browser test proves necessary and record why here.
  - Content types: `.wasm` must be served as `application/wasm` (needed for streaming compile). If Pages does not serve `.task` files as `application/octet-stream`, add a `Content-Type` rule for `/models/*.task` in `_headers`. The post-deploy smoke test checks both.
- **Rationale**: Unlimited static requests and bandwidth on the Free plan, automatic HTTPS certificates, atomic deploys with preview URLs and rollback, and no servers. `getUserMedia` needs a secure context.
- **Alternatives**: S3 + CloudFront (the source prompt's option; not free beyond the AWS free tier, more setup: bucket, OAC, distribution, ACM certificate); GitHub Pages (no custom response headers, so no CSP or Permissions-Policy); Cloudflare Pages Git integration (builds on Cloudflare's builders, but tests would then run outside GitHub Actions, which the request specifies).

## R-13 CI/CD

- **Decision**: One GitHub Actions workflow, `.github/workflows/ci.yml`:
  - Triggers: `pull_request` and `push` to `main`; `concurrency` per ref, cancelling older runs; default `permissions: contents: read`.
  - Job `verify` (ubuntu-latest, Node LTS from `engines`, npm cache, cached Playwright browsers): `npm ci` → `npm run lint` → `npm run typecheck` → `npm test` → `npx playwright install --with-deps chromium` → `npm run test:e2e` → `npm run build` → `node scripts/check-pages-limits.mjs dist` → upload `dist/` as an artifact.
  - Job `deploy-preview` (needs `verify`, only for pull requests whose head repository is this repository, so secrets never reach fork code): download `dist/`, `npx wrangler pages deploy dist --project-name=witchrider --branch=<head branch>`, then comment the preview URL on the PR.
  - Job `deploy-production` (needs `verify`, only on push to `main`, GitHub environment `production`): `npx wrangler pages deploy dist --project-name=witchrider --branch=main`, then run `tests/smoke/deployed.spec.ts` against `https://witchrider.thixpin.me`.
  - Wrangler is a pinned devDependency (in the lockfile) and runs through `npx`; no third-party deploy action is needed. Actions used (`actions/checkout`, `actions/setup-node`, `actions/cache`, `actions/upload-artifact`, `actions/download-artifact`) are pinned to commit SHAs.
  - Secrets: `CLOUDFLARE_API_TOKEN` (custom token with only *Account → Cloudflare Pages → Edit* on this account) and `CLOUDFLARE_ACCOUNT_ID`, stored as environment secrets of `production` and as repository secrets for previews.
- **Rationale**: Tests gate every deploy; Direct Upload deploys exactly the artifact that passed tests; least-privilege token; no secrets exposed to forks.
- **Alternatives**: `cloudflare/wrangler-action` (works, but adds a third-party action when `npx wrangler` with the locked version is enough); separate workflows per stage (more duplication for no gain).

## R-14 Custom domain, DNS and HTTPS

- **Decision** (one-time, by the account owner, documented in `docs/deployment.md`):
  1. Create the Pages project once: `npx wrangler pages project create witchrider --production-branch=main`.
  2. Add `witchrider.thixpin.me` under the project's *Custom domains* in the Cloudflare dashboard **before** creating DNS records, so Pages knows the hostname.
  3. DNS: if `thixpin.me` is a Cloudflare zone, Cloudflare creates the proxied `CNAME witchrider → witchrider.pages.dev` record. If DNS is elsewhere, add `CNAME witchrider → witchrider.pages.dev` at that provider and wait for Pages to verify it.
  4. HTTPS: Cloudflare issues and renews the certificate automatically. On a Cloudflare zone, turn on *Always Use HTTPS* and set minimum TLS to 1.2; HSTS is sent by `_headers`.
  5. Optional: redirect `witchrider.pages.dev` to the custom domain with a free Bulk Redirect, so there is one canonical URL.
- **Rationale**: Domain and DNS setup are rare, account-level actions; keeping them out of CI means the API token needs only Pages edit rights.
- **Alternatives**: Managing the domain and DNS through the Cloudflare API or Terraform from CI (needs a broader token and adds state to maintain for a one-off task).

## R-15 Cost guard ($0/month)

- **Decision**: Stay on free plans and check limits automatically:
  - Cloudflare Pages Free plan limits to respect (confirm current values on Cloudflare's Pages limits page during setup and record them in `docs/deployment.md`): at most 20,000 files per deployment, at most 25 MiB per file, a monthly cap on deployments, and 100 custom domains per project. Static requests and bandwidth are not billed.
  - `scripts/check-pages-limits.mjs` fails CI if `dist/` exceeds the file-count or file-size limit. The pose model and WASM are the largest files and are well under 25 MiB.
  - Deploy volume: one production deploy per push to `main` plus one preview deploy per same-repo PR push; `concurrency` cancels superseded runs, keeping the monthly count far below the cap.
  - No Pages Functions, Workers, KV, R2, D1, Web Analytics, Zaraz or paid add-ons. No Cloudflare Web Analytics also keeps constitution I (no telemetry).
  - GitHub Actions: free for public repositories; for a private repository the workflow is sized for the 2,000 free minutes a month (Chromium only, cached dependencies and browsers, cancelled superseded runs).
- **Rationale**: Turns "$0/month" into checks that fail early instead of a bill later.

## R-16 Rider, speed and low course (added 2026-12-05)

- **Decision**: Procedural rider (no model files): forward-leaning torso, arms to the handle, straddling legs, pointed hat, a segmented cape whose vertices are animated each frame (lift and flutter grow with speed). The animation maths lives in a pure function (`src/flight/rider-animation.ts`) so it is unit-tested without Three.js. Body and broom roll with the visual bank.
- **Speeds**: min 10, cruise 30/42/55, boost 75 m/s; acceleration 18 m/s²; max turn rate 80°/s (speed-dependent factor unchanged) so tighter low courses stay flyable. FOV widening starts at slow cruise; caps stay +15° (+5° reduced motion).
- **Course**: for each waypoint, search candidate ring centres (lowest height first, then up to 80 m sideways) with the ring bottom 4 m above the highest nearby ground, accepting the first that is ≥ 3 m from every obstacle and whose straight path from the previous ring keeps ≥ 4 m clearance. If none exists, raise in 5 m steps. City rings follow the open avenue and cross streets; forest rings find gaps between trees.
- **Rationale**: Low rings among buildings and trees give the sense of speed the player asked for; the clearance rules keep every course flyable and are checked in unit tests for several seeds and by the autopilot run (SC-001).

## R-17 Baked Yangon map (added 2026-12-05)

- **Source**: one Overpass query (in `scripts/bake-yangon-map.mjs`) for the nine township relations (OSM relations 5996668 Kyauktada, 5996781 Pabedan, 5996684 Latha, 5996567 Ahlone, 5996574 Bahan, 5996595 Dagon, 5996819 Sanchaung, 5996718 Mingalar Taung Nyunt, 5996842 Tamwe), their buildings and highways, and water in the surrounding box. The raw download is cached in `.cache/osm/` (git-ignored) so rebakes are offline and byte-stable. Snapshot used: OSM base 2026-12-05T08:46:35Z, 21,028 elements.
- **Measured**: the township bounding box is 7.92 km × 6.65 km; 13,672 buildings, 26,660 street segments, 297 water polygons. Only 143 buildings (1%) have `height` and 592 (4%) `building:levels`, so most heights are **estimates**: `(base + hash(id) mod 4) × 3.2 m + 1 m`, base 2 / 3 / 5 levels by footprint (< 400 m², < 1500 m², larger). Baked heights: p10 7.4 m, median 13.8 m, p90 17 m, max 81 m.
- **Placement**: equirectangular projection about the bounding-box centre (16.7993° N, 96.1540° E), east = +X, north = −Z, metres. Chunks are 500 m squares keyed `floor(x/500)_floor(z/500)`; numbers rounded to 0.1 m and arrays sorted so a rebake of the same download gives identical bytes and hashes.
- **Buildings**: minimum-area oriented rectangle around each footprint's convex hull. Check: street centre-line samples inside a building box are 0.6% (major), 0.7% (minor) and 3.8% (alley), so corridors stay open.
- **World size**: the map does not fit a 9 km world with room for outskirts, so the world is **12 km × 12 km**; forest to the west, river valley to the east and mountains to the north lie outside the map rectangle.
- **Alternatives**: Overture Maps buildings (GeoParquet, needs DuckDB tooling and a second licence, ODbL plus CDLA, to track) — not used for the MVP; raw OSM tiles at runtime — rejected (third-party requests, FR-031).

## R-18 Hunt rings in streets (added 2026-12-05)

- **Measured clear width across streets** (first building each side, capped at 40 m per side): minor streets p10 17.5 m, p25 46.5 m; major streets p10 48.9 m; many sides have no mapped building.
- **Decision**: ring spots every 40 m along major and minor streets where the clear width is ≥ 14 m; ring radius `clamp(width/2 − 3, 4, 10)` m centred in the clear span, so every ring keeps 3 m from buildings; ring bottom 4 m above the ground. A ring is **narrow-gap** when the clear width is ≤ 22 m (radius ≤ 8 m), roughly the narrowest 10% of minor-street spots; it is drawn magenta instead of gold and scores 250 instead of 100.
- **Spawning**: the next ring is drawn with the seeded PRNG from spots 120–450 m away in front of the broom (within 70° of its heading) in ready chunks; if none, the nearest spot ahead of any distance.

## R-19 Secret gems (added 2026-12-05)

- **Decision**: gem spots on alleys and minor streets where the clear width is 7–16 m (tucked between buildings), at the centre of the clear span, 5 m above the ground; at most one gem per 700 m square (the narrowest spot there), so gems spread over all townships. Collect radius 4 m; 500 points in Ring Hunt.

## R-20 Map cache and streaming (added 2026-12-05)

- **Decision**: Cache Storage (`witchrider-map-v1`) keyed by chunk URL with the SHA-256 stored as a response header; manifest revalidated with `cache: 'no-cache'`; chunk bytes verified with `crypto.subtle.digest` before storing. Streaming loads the 3 × 3 chunks around the broom first, then up to 3 chunks ahead, at most 2 requests at a time, and disposes chunks more than 3 chunks away. Contract: [map-streaming.md](./contracts/map-streaming.md).
- **Alternatives**: IndexedDB (more code for the same result); content-hashed file names with immutable HTTP caching only (no control over which chunks are kept and no explicit hash check); a service worker (more moving parts and harder to test).

## R-21 Building styles and landmarks (added 2026-12-05)

- **Measured**: style tags are almost absent (`roof:shape` 6 buildings, `building:material` 1), so styles are **derived**: building type (`apartments`, `house`, `commercial`, `hotel`, `church`, `mosque`, `temple`, `shrine`, `train_station`, ...), levels, footprint and a hash of the id select one of five facades (shophouse, colonial, modern glass, residential block, plain) and one of three roofs (flat, hipped, dome). OSM `roof:shape`, `building:colour` and `roof:colour` win when present.
- **Facades**: one procedural window texture per facade style, drawn on a canvas in the browser (no image files), mapped per building so windows follow floors (3.2 m).
- **Landmarks**: a curated override table `scripts/yangon-landmarks.json` names key buildings by OSM id with a kind and an **approximate** height: Shwedagon Pagoda (stupa, 99 m), Sule Pagoda (stupa, 44 m), Chaukhtatgyi Pagoda (reclining-Buddha hall), Holy Trinity Cathedral (church with spire), Surti Sunni Jamae Mosque (domes and minaret), Yangon Central Railway Station (tiered roofs), The Strand Hotel (colonial), Sakura Tower and Sule Shangrila (glass towers). Each kind has its own procedural geometry and colliders (boxes and cylinders that enclose what is drawn). A HUD label names a landmark within 250 m.
- **Rationale**: recognisable shapes where they matter most at low cost; everything stays procedural and same-origin.

## R-22 People's Park start, archetypes, Shwedagon, street life (added 2026-12-05)

- **Data**: the Overpass query adds `leisure=park` areas, `natural=tree` nodes and named `shop` / `amenity` nodes (positions only) inside the nine townships; township outlines and street names were already in the download. The rebake moves the OSM snapshot date; chunk hashes, ring spots and the course change with it.
- **Start**: the People's Park polygon is found by name (`People's Park` / `ပြည်သူ့ရင်ပြင်`); the spawn is the park point with the longest clear line (6 m sweep) towards Shwedagon's centre, at ground + 12 m, yaw towards Shwedagon. The race course starts with a ring on that line.
- **Archetypes**: shophouse row (narrow side ≤ 9 m and aspect ≥ 2, or small downtown footprint) 3–6 floors downtown, 2–4 elsewhere; house 1–2; mid-rise (apartments or footprint > 600 m²) 5–9; tower only with tagged height ≥ 35 m or ≥ 12 levels; civic 2–4; religious 1–3. Floors are 3.2 m (+1 m parapet). The archetype also picks the default facade and roof. Tiers: mid-rise gets a 1-floor crown inset 15 %; tower gets a podium (3 floors, full footprint), a shaft inset 12 % and a crown inset 30 % over the top 8 %.
- **Shwedagon**: a lathe profile (radius by height) with plinth terraces, octagonal base, bell, moldings, inverted bowl, lotus bands, banana bud and hti, scaled to 99 m; gold material; a raised platform with a ring of 16 small shrines. Colliders: one cylinder per profile band with the band's largest radius (encloses the surface). Proportions are approximate, from general reference descriptions, not measured drawings.
- **Street life**: vehicles move along major and minor street segments in two lanes (±2.5 m), pedestrians along alleys and street edges (±5.5 m), back and forth, speeds 8–14 m/s and 1.2–1.6 m/s, positions from the chunk key's seeded PRNG; one instanced mesh each for car bodies, car cabins, pedestrian bodies and heads.
- **Budget**: keep the raw map near 2 MB by rounding street points to 0.5 m and props to 0.5 m; measured sizes are recorded in `docs/implementation-status.md`.
