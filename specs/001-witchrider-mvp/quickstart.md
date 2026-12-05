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
| Camera tracks stopped on exit, switch to keyboard, tab hidden | SC-006, FR-018 | `tests/e2e/camera-lifecycle.spec.ts` |
| No network requests after load; only allow-listed storage keys | SC-005, FR-018 | `tests/e2e/privacy.spec.ts` ([contract](./contracts/storage.md)) |
| Same seed → identical world hash | FR-004 | `tests/unit/world-seed.test.ts` |
| Best time survives reload; corrupt/unavailable storage recovers | FR-006, FR-007 | `tests/e2e/persistence.spec.ts` |
| All menus and settings reachable by keyboard only | SC-007, FR-007, FR-020 | `tests/e2e/keyboard-a11y.spec.ts` |

## Manual / hardware validation (recorded separately)

- `docs/manual-camera-checklist.md`: lighting, seated framing, marker occlusion, comfortable range, left/right correctness in mirrored and unmirrored preview, loss and recovery, perceived latency, camera light off after exit. Mark each check **unverified** if no webcam was available.
- `docs/performance.md`: device, browser, quality preset, average and p95 frame time, inference ms and Hz, measured with the debug panel. Write **unmeasured** where hardware was unavailable (SC-004).

## Deploy

See `docs/deployment.md` (S3 private origin + CloudFront OAC, HTTPS, cache and MIME rules from [research.md](./research.md) R-12). Nothing is provisioned automatically.
