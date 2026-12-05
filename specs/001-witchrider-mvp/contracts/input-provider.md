# Contract: InputProvider

Every control source implements this interface. The flight simulation reads only `ControlState` (see [data-model.md](../data-model.md)) and never references a concrete provider.

```ts
interface InputProvider {
  readonly kind: 'keyboard' | 'camera' | 'mock';
  start(): Promise<void>;          // may reject with InputError
  stop(): void;                    // idempotent; releases all resources
  sample(now: number): ControlState; // non-blocking; returns latest filtered state
  onStatusChange(cb: (status: TrackingStatus) => void): () => void;
}

type InputError =
  | { code: 'permission-denied' }
  | { code: 'no-camera' }
  | { code: 'device-lost' }
  | { code: 'unsupported-browser' }
  | { code: 'insecure-context' }
  | { code: 'model-load-failed'; detail: string };
```

## Guarantees

1. `sample()` returns values within the ranges in the data model; out-of-range values are clamped, never thrown.
2. `sample()` never blocks on inference; it returns the most recent processed state, aged by the tracking-status machine.
3. All camera starts go through the same application activation gate. A deliberate opt-in records consent only in memory for the current page session before calling the camera provider. A saved control mode or device preference cannot grant consent. On reload, keyboard remains active until opt-in. Settings uses this same gate. After a hide, restarting in the same session also requires deliberate Resume.
4. Loading the pose model is asynchronous and never blocks the menu or keyboard play; keyboard flight is available while it loads.
5. For `camera`, any `InputError` results in status `error`, the UI offers keyboard immediately, and the game remains playable (SC-002).
6. `stop()` on the camera provider calls `track.stop()` on every `MediaStreamTrack`, closes the pose landmarker, and clears sample buffers. It is called on: leaving the game, switching to keyboard, `visibilitychange` to hidden, and `pagehide`. After a hide, the camera is started again only when the player deliberately resumes; status goes `inactive → calibrating`, and reuses the session's calibration profile when it is still in memory (no new wizard); throttle then ramps up as after any resume.
7. No provider writes to storage, network, or any global other than its own state. Camera frames and landmarks never leave the provider/tracking modules.
8. `MockProvider` replays a scripted list of `{t, steer, pitch, confidence, reliable}` entries and is the only provider used in unit/integration tests.

## Keyboard mapping (defaults)

| Key | Effect |
|---|---|
| A / D | steer -1 / +1 (ramped over 150 ms) |
| W / S | pitch +1 / -1 |
| Shift | boost |
| Space | brake |
| Esc | pause / back |
| Enter | confirm / deliberate resume |
