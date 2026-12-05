# Quickstart & Validation: WitchRider MVP

How to run the game and prove each requirement. Commands become valid once Phase 1 scaffolding exists.

## Prerequisites

- Node.js LTS and npm
- Desktop Chrome or Edge (Firefox/Safari best effort)
- Optional: webcam, chair, lightweight blunt broom-shaped prop; optional two colored markers

## Run

```bash
npm ci
npm run dev          # http://localhost:5173 (localhost is a secure context for the camera)
npm run build        # outputs dist/
npm run preview      # serve dist/ locally
```

## Rebake the Yangon map (maintainers only)

The map in `public/maps/yangon/` is committed; the game never contacts OpenStreetMap.

```bash
node scripts/bake-yangon-map.mjs --offline   # rebake from the cached download in .cache/osm/ (byte-identical output)
node scripts/bake-yangon-map.mjs --refresh   # download a new Overpass snapshot first (new OSM date, new hashes)
node scripts/bake-yangon-map.mjs --measure   # print street widths and height statistics only
```

After a refresh, update the snapshot date in `docs/licenses.md` and run `npm test`.

## Automated validation (SC-003)

```bash
npm run lint
npm run typecheck
npm test             # Vitest unit + integration
npm run test:e2e     # Playwright, mocked camera and pose model
```

| Scenario | Proves | Where |
|---|---|---|
| Scripted keyboard run completes the seeded course, each ring counted once in order | SC-001, FR-001, FR-005 | `tests/e2e/race-keyboard.spec.ts`, `tests/integration/course-run.test.ts` |
| Synthetic loss: 300 ms → neutral + slowdown, 1.5 s → pause, recovery needs deliberate resume | SC-002, FR-003 | `tests/unit/tracking-status.test.ts` ([contract](./contracts/tracking-status.md)) |
| Stale samples dropped, not applied | SC-002 | `tests/unit/stale-samples.test.ts` |
| Permission denied / no camera / model load failure leave keyboard playable | SC-002, FR-002 | `tests/e2e/camera-failure.spec.ts` |
| Saved camera mode + reload → keyboard active, no camera request until fresh consent; Settings uses the same consent gate | FR-002, FR-018 | `tests/e2e/settings.spec.ts` |
| Camera tracks stopped on exit, switch to keyboard, tab hidden | SC-006, FR-018 | `tests/e2e/camera-lifecycle.spec.ts` |
| After load, a camera session requests only same-origin map chunks; only allow-listed storage keys, no camera-derived fields | SC-005, FR-018 | `tests/e2e/privacy.spec.ts` ([contract](./contracts/storage.md)) |
| Same seed → identical world hash | FR-004 | `tests/unit/world-seed.test.ts` |
| Best time survives reload; corrupt/unavailable storage recovers | FR-006, FR-007 | `tests/e2e/persistence.spec.ts` |
| All menus and settings reachable by keyboard only | SC-007, FR-007, FR-020 | `tests/e2e/keyboard-a11y.spec.ts` |
| Second load with an unchanged map fetches only the manifest; changed hashes refetch only changed chunks | SC-011, FR-034 | `tests/e2e/map-cache.spec.ts`, `tests/unit/map-cache.test.ts` |
| Ring Hunt: rings vanish when passed, score, narrow-gap bonus, gems; autopilot passes ≥ 5 rings | SC-012, FR-036–FR-038 | `tests/e2e/ring-hunt.spec.ts`, `tests/integration/hunt-run.test.ts` |
| Time Trial ghost replays the stored best run from flight state only | FR-021 | `tests/unit/ghost.test.ts`, `tests/e2e/time-trial-keyboard.spec.ts` |
| Prop marker pair drives pitch with its own ranges and falls back to wrists | FR-012 | `tests/unit/calibration.test.ts`, `tests/unit/pose-mapping.test.ts`, `tests/e2e/camera-calibration.spec.ts` |
| HUD text size, contrast and no overlap with the camera preview at 1280×720 and 1920×1080 | FR-016 | `tests/e2e/hud-readability.spec.ts` |

## Manual / hardware validation (recorded separately)

- `docs/manual-camera-checklist.md`: lighting, seated framing, marker occlusion, comfortable range, left/right correctness in mirrored and unmirrored preview, loss and recovery, perceived latency, camera light off after exit. Mark each check **unverified** if no webcam was available.
- `docs/performance.md`: device, browser, quality preset, average and p95 frame time, draw calls, inference ms and Hz (frame numbers from the e2e build's state hook, inference from the debug panel; see that file). Write **unmeasured** where hardware was unavailable (SC-004).

## Deploy

Production: https://witchrider.thixpin.me on Cloudflare Pages (Free plan). Pipeline and setup: [contracts/deployment.md](./contracts/deployment.md), [research.md](./research.md) R-12–R-15, and `docs/deployment.md`.

- **Normal flow**: open a PR → CI runs every check → preview URL comment (same-repo branches only) → merge → CI deploys to production → smoke test runs against the custom domain.
- **Manual deploy** (account owner, with `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` in the environment):

  ```bash
  npm run build && node scripts/check-pages-limits.mjs dist
  npx wrangler pages deploy dist --project-name=witchrider --branch=main
  ```

- **Smoke test a deployment**: `BASE_URL=https://witchrider.thixpin.me npm run test:smoke`
- **Rollback**: Cloudflare dashboard → Pages → `witchrider` → Deployments → pick an earlier production deployment → *Rollback*.

| Scenario | Proves | Where |
|---|---|---|
| PR with a failing test does not deploy | FR-023, SC-008 | CI run on a test PR |
| Deployed site: valid HTTPS, HTTP→HTTPS redirect, CSP/Permissions-Policy/HSTS headers, `application/wasm`, model served, menu loads | FR-024, SC-009 | `tests/smoke/deployed.spec.ts` |
| `dist/` within Pages Free file-count and file-size limits | FR-025, SC-010 | `scripts/check-pages-limits.mjs` in CI |

The one-time Cloudflare project, custom domain, DNS record and GitHub secrets are set up by the account owner; CI never creates or changes them.
