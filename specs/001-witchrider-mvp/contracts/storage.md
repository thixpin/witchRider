# Contract: Local storage (FR-006, FR-007)

Only these keys may exist. A saved camera control mode is a preference. Consent is held only in memory and is never stored. Reload starts with keyboard active until explicit camera opt-in. An e2e test asserts no other `witchrider:*` key and no camera-derived data is ever written.

| Key | Value |
|---|---|
| `witchrider:settings` | `{ "version": 1, "data": Settings }` |
| `witchrider:best-times` | `{ "version": 1, "data": { [courseId]: { "timeMs": number, "achievedAt": string } } }` |

Besides these keys, Cache Storage holds the public map chunks under `witchrider-map-v1` ([map-streaming.md](./map-streaming.md)); it never holds player or camera data.

`Settings` fields and ranges are in [data-model.md](../data-model.md). Calibration profiles, landmarks, frames and marker data are **never** stored.

## Read rules

1. If `localStorage` is unavailable or throws (private mode, quota, disabled), use an in-memory store for the session and show a one-time notice that settings and best times will not be kept.
2. If JSON parsing fails or `version` is unknown, discard the stored value, load defaults, and show a notice. Never crash.
3. Valid JSON with some invalid fields: reset only those fields to defaults.
4. Future versions add a `migrate(fromVersion)` step; unknown higher versions are treated as corrupt.

## Write rules

- Settings written on change (debounced 250 ms).
- Best time written only for valid Time Trial finishes that beat the stored time.
- Write failures are caught and reported once; gameplay continues.
