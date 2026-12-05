# WitchRider

[![CI](https://github.com/thixpin/witchRider/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/thixpin/witchRider/actions/workflows/ci.yml)

**Play: https://witchrider.thixpin.me**

A desktop browser game: fly a broom low and fast through a city built from real Yangon street and building data (nine inner townships, © OpenStreetMap contributors). Modes: Free Flight, Checkpoint Race, Time Trial (with a ghost of your best run) and Ring Hunt (3 minutes, narrow-gap bonus, secret gems). You start in People's Park, facing Shwedagon.

Play with the keyboard, or optionally with a webcam while seated, holding a light, blunt, broom-shaped prop. Camera input never leaves your device.

## Controls

| Keyboard | Action |
|---|---|
| A / D or ← / → | Steer left / right |
| W / S or ↑ / ↓ | Climb / dive |
| Q / E or − / = | Slower / faster cruise speed |
| Shift | Boost |
| Space | Brake |
| Esc | Pause and resume |

**Camera (optional, seated):** lean gently left or right to steer; raise or lower your hands on the broom to climb or dive; sit still in your neutral pose to fly straight. Boost and brake stay on the keyboard. Only small, comfortable movements are needed. If tracking gets weak the broom slows down; if it is lost the game pauses, and only a deliberate **Resume** continues. Tracking problems never make you faster.

## Camera setup and calibration

Camera control is opt-in: choose **Calibration** (or **Settings → Control mode → Camera**), read the consent screen and turn the camera on. The wizard captures your neutral pose and four comfortable movements, then asks you to check each direction with the preview mirrored and unmirrored. Optional coloured markers on the prop can drive pitch (Settings → Prop markers).

Full guide, including troubleshooting (permission denied, no camera, poor light, jitter, wrong left/right): [docs/calibration.md](docs/calibration.md).

## Privacy

- Camera frames, body landmarks and calibration stay in memory on your device. They are never stored, uploaded or logged.
- The camera turns off when you leave the game, switch to the keyboard or hide the page.
- The game stores only your settings and best times (with the best run's ghost path) in `localStorage`, and caches the public map files in Cache Storage.
- No analytics, no telemetry, no cookies, no third-party requests: every file, including the pose model, comes from this site.

## Browser support

Desktop browsers with WebGL2 are needed. Camera control also needs `getUserMedia` and WebAssembly. The automated tests run in Chromium; other browsers are not regularly tested. Mobile is not supported. If WebGL2 or the camera is unavailable, the game says so and offers keyboard play.

## Development

Requires Node.js LTS and npm.

```bash
npm ci              # also copies the MediaPipe model and WASM into public/models/
npm run dev         # local dev server
npm run lint
npm run typecheck
npm test            # Vitest unit and integration tests
npm run test:e2e    # Playwright (Chromium) with a mocked camera and pose model
npm run build       # production build in dist/
BASE_URL=https://witchrider.thixpin.me npm run test:smoke
```

The Yangon map in `public/maps/yangon/` is committed; rebaking it is a maintainer task (see the [quickstart](specs/001-witchrider-mvp/quickstart.md)).

Documentation:

- [Architecture](docs/architecture.md): module map and data flow
- [Deployment](docs/deployment.md): Cloudflare Pages, CI/CD, rollback, free-tier limits
- [Implementation status](docs/implementation-status.md) and [traceability](docs/traceability.md)
- [Performance](docs/performance.md) and the [manual camera checklist](docs/manual-camera-checklist.md)
- [Specification](specs/001-witchrider-mvp/spec.md), [plan](specs/001-witchrider-mvp/plan.md) and [tasks](specs/001-witchrider-mvp/tasks.md)

## Known limitations

- Performance is measured on one machine only (Apple M5, 60 FPS at Medium quality); see [docs/performance.md](docs/performance.md).
- Camera tracking with a real camera and person, including prop markers, has not been checked by hand yet.
- The Yangon map is a simplified 2026-12-05 OpenStreetMap snapshot; building heights are often estimated and landmark shapes are approximate.

## Licenses

Code: [MIT License](LICENSE). Map data © OpenStreetMap contributors, available under the Open Database License (ODbL). Other assets and dependencies: [docs/licenses.md](docs/licenses.md).

Read the [contribution guide](CONTRIBUTING.md) and [code of conduct](CODE_OF_CONDUCT.md) before contributing. Report vulnerabilities through the [security policy](SECURITY.md).
