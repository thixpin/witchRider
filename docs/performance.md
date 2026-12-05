# Performance

Record only measured values. Write `unmeasured` for anything not measured. Targets (SC-013): 60 FPS with p95 frame time ≤ 18 ms and ≤ 260 draw calls during a 30 s Ring Hunt on the maintainer's GPU.

| Date | Device | GPU/API | Browser | Quality | Resolution | Avg FPS | p95 frame ms | Draw calls | Inference ms | Inference Hz | Notes |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 2026-12-05 | Apple M5 | ANGLE Metal | Chromium (Playwright, headed) | Medium | 1920×1080 | 60.0 (vsync cap) | 18.6 | 175–214 | unmeasured | unmeasured | 30 s autopilot Ring Hunt from the People's Park start. Misses p95 ≤ 18 ms by 0.6 ms; headroom above 60 FPS unmeasured. Details in [implementation-status.md](implementation-status.md#hardware-and-performance). |
| unmeasured | unmeasured | unmeasured | unmeasured | High | unmeasured | unmeasured | unmeasured | unmeasured | unmeasured | unmeasured | |
| unmeasured | unmeasured | unmeasured | unmeasured | Low | unmeasured | unmeasured | unmeasured | unmeasured | unmeasured | unmeasured | |

## How to measure

**Frame rate, frame time and draw calls**

1. Build the e2e bundle (`vite build --mode e2e --outDir dist-e2e`, the first step of `npm run test:e2e`) and serve `dist-e2e/` locally.
2. Open it with `?test=1` in a headed browser on real GPU hardware (the default headless test browser uses software rendering and draws only a few FPS).
3. Set the quality in Settings and start a Ring Hunt from the People's Park start.
4. For 30 s, sample `window.__witchrider.state().render` every frame: `frameMs` (last frame time), `calls` (draw calls), `triangles`, `geometries`. Compute the average FPS, the p95 of `frameMs`, and the draw-call range.

Note: e2e builds allow up to 30 catch-up simulation steps per frame (production allows 5); this does not change rendering cost.

**Inference time and rate**

1. Turn the camera on and open the calibration wizard.
2. Select **Show debug panel**. The **Inference** row shows the current rate and time (`<Hz> Hz · <ms> ms`); **Frame** shows the last frame time.
3. Sit in a normal pose for 30 s and record a typical value and the range. Inference targets 30 Hz and adapts down to 15 Hz when slow.

The debug panel is only shown in the calibration wizard; it does not show FPS or draw calls.
