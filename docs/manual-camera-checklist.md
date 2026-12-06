# Manual camera checklist

Checks that need a real camera, a real person and real lighting; the automated suites use a mocked camera and pose model. Setup and expected behaviour are described in [calibration.md](calibration.md).

Fill in **Result** (`passed`, `failed` or `unverified`), **Date** and **Notes** only with what was actually observed on a real device. Record the device, browser and camera in Notes. Do not mark a check passed from tests or from reading the code.

| Check | Steps | Expected | Result | Date | Notes |
|---|---|---|---|---|---|
| Lighting | Calibrate in front light; repeat with a bright window or lamp behind you; repeat in a dim room. | Front light: framing box green, captures accepted. Backlight or dim light: box yellow and captures disabled, or tracking stays reliable; no erratic steering. | unverified | | |
| Framing | Sit back with shoulders and hips inside the dashed box; then lean out of frame or sit too close. | Inside the box: tracking reliable (green). Out of frame: box yellow, capture buttons disabled. | unverified | | |
| Marker occlusion | With a marker pair chosen and calibrated, cover one marker with a hand during flight, then uncover it. | The wizard/debug panel shows only one marker; pitch switches to the wrists without a jump and back to the markers when both are seen; speed never rises because of it. | unverified | | |
| Comfort range | Do the four direction captures with small, comfortable seated movements; then try one oversized lean. | Small movements are accepted and give full steer and pitch; the oversized lean is rejected with "larger than needed". | unverified | | |
| Left/right, mirrored preview | With **Mirror preview** on, lean right, lean left, raise and lower hands. | Lean right turns right, lean left turns left, hands up climbs, hands down dives; preview looks like a mirror. | unverified | | |
| Left/right, unmirrored preview | Toggle **Mirror preview** off and repeat. | Same steering directions as mirrored; only the preview image flips. | unverified | | |
| Loss and recovery | During flight, step out of view (or cover the camera) for over 2 s; return and hold still. | Within 0.3 s steering eases to neutral and speed drops; after 1.5 s the game pauses on **Tracking lost**; Resume enables after about 0.5 s of steady tracking; play continues only after selecting Resume; speed ramps back up. | unverified | | |
| Latency | Open the debug panel; make quick leans and watch the broom and the Latency, Inference and Frame rows. | Response feels immediate; record the shown latency estimate and inference Hz/ms. | unverified | | |
| Camera light off after exit | Fly with the camera, then (a) select **Use keyboard**, (b) return to the menu, (c) switch to another tab, (d) close the tab. | The camera indicator light turns off in each case; after (c) the camera stays off until **Resume camera**. | unverified | | |
| Flight preview (PiP) corner | In Settings, set **Camera preview corner** to each of top-left, top-right, bottom-left, bottom-right and off; fly with the camera. | The preview appears in the chosen corner, does not cover the HUD, follows the mirror setting, and is hidden when off or in keyboard mode. | unverified | | |
