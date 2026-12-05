# Contract: Tracking-status state machine (FR-003)

Applies to the camera provider. Times are measured from the last **reliable** sample (definition in [research.md](../research.md) R-04).

```mermaid
stateDiagram-v2
    [*] --> inactive
    inactive --> calibrating: consent + camera started
    calibrating --> tracking: calibration confirmed, or session profile reused after a hide
    calibrating --> error: device/permission/model failure
    tracking --> stale: 300 ms without reliable sample
    stale --> tracking: reliable sample
    stale --> lost: 1.5 s without reliable sample
    lost --> resumable: reliable samples for 500 ms
    resumable --> lost: reliability drops
    resumable --> tracking: deliberate resume (Enter / Resume button)
    tracking --> inactive: stop()
    tracking --> error: device lost / permission revoked
    stale --> error: device lost / permission revoked
    lost --> error: device lost / permission revoked
    resumable --> error: device lost / permission revoked
    error --> inactive: user picks keyboard or retries
```

## Effects on the game

| Status | Steer / pitch | Throttle | Game |
|---|---|---|---|
| tracking | filtered input | cruise preset | running |
| stale | ramp to 0 over 250 ms | ramp to 50% cruise over 500 ms | running, HUD warning |
| lost | 0 | 0 | paused automatically; message explains how to re-frame |
| resumable | 0 | 0 | paused; Resume enabled |
| error | n/a | n/a | paused immediately; keyboard offered |

## Invariants (unit-tested with synthetic sequences)

- Speed never increases while status is `stale`, `lost` or `resumable`.
- Leaving `lost` never resumes play by itself; only an explicit user action does.
- After resume, throttle ramps from 0 to cruise over at least 1 s (no surprise acceleration).
- A device-lost or revoked-permission event moves any active status to `error` at once, without passing through `stale`.
- Samples with a timestamp older than 300 ms at consumption time are dropped, not applied.
