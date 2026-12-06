# Contract: Map chunks, streaming and cache (FR-031 – FR-035)

## Files (same origin only)

| Path | Content | Caching |
|---|---|---|
| `/maps/yangon/manifest.json` | `MapManifest` ([data-model](../data-model.md)) | fetched with `cache: 'no-cache'` every load (revalidated) |
| `/maps/yangon/<key>.json` | one `MapChunk`, key `i_j` | through the map cache below |

The bake script `scripts/bake-yangon-map.mjs` writes these from one cached Overpass download; it runs only on a maintainer's machine and never in CI or in the game.

## Map cache (`src/persistence/map-cache.ts`)

Cache Storage cache name `witchrider-map-v1`. Each entry is the chunk response, stored under its URL with the header `x-witchrider-sha256`.

1. `load(entry)`: if a cached response exists and its stored hash equals `entry.sha256`, return it **without a network request**.
2. Otherwise fetch the URL, compute SHA-256 of the bytes (Web Crypto) and compare with `entry.sha256`. On a match, store it and return it; on a mismatch, throw and store nothing.
3. `prune(manifest)`: delete cached entries whose URL is not in the manifest.
4. Without `caches` or `crypto.subtle`, fetch every time (no hash check is possible without Web Crypto; the chunk is still parsed and validated).
5. The cache holds public map data only: no player data, camera data, settings or scores.

## Streaming (`src/world/map-streamer.ts`)

- `required(pos)`: the 3 × 3 chunks around the broom. `wanted(pos, heading)`: required plus chunks up to 3 ahead along the heading. Pure functions; tested without the DOM.
- Load order: required first, then ahead, nearest first; at most 2 in flight.
- Chunks further than 3 chunks from the broom are removed: colliders unregistered, geometry and materials disposed.
- Hold rule: the game advances a simulation step only if every required chunk is `ready` (or outside the map). Otherwise the step is skipped, the HUD shows "Loading map", speed is unchanged.
- Course generation and hunt spawning use only `ready` chunks; the required set guarantees every spot within one chunk of the broom is known, so the same seed and path give the same rings.
