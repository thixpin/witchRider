# Camera calibration and setup

Camera control is optional. The keyboard works in every mode, and you can switch to it at any time.

## Safety first

- Stay **seated** the whole time. Camera control is designed for small, comfortable movements in a chair.
- Lean gently and move your hands a little. Calibration rejects movements larger than needed: lean beyond 20° or hand travel beyond 0.6 torso lengths (`COMFORT` in `src/tracking/calibration.ts`).
- Stop if anything feels uncomfortable.

## Setup

- **Seating**: a stable chair, sitting back so your shoulders and hips are in view.
- **Lighting**: light your face and upper body from the front. Avoid a bright window or lamp behind you.
- **Camera framing**: camera roughly at chest to face height, facing you. Shoulders and hips must sit inside the dashed framing box in the calibration preview; the box turns green when tracking is reliable and yellow when it is not.
- **The prop**: optional. Use a lightweight, blunt, broom-shaped object (for example a short cardboard tube or a rolled towel) held level in both hands. No sharp ends, nothing heavy. You can also hold your hands as if gripping a broom.

## Calibration wizard

As implemented in `src/ui/calibration-wizard.ts` (after the consent screen in `src/ui/consent-screen.ts`):

1. **Consent.** The consent screen explains camera use and privacy. Nothing touches the camera until you select **Turn on camera**. You can choose **Use keyboard instead** at any point.
2. **Loading.** The camera starts and the tracking model loads.
3. **Neutral capture.** Sit comfortably, hold the broom level, select **Capture neutral pose**.
4. **Comfort limits.** Capture four comfortable extremes, one at a time: **lean left**, **lean right**, **hands up** (as if pulling the broom up), **hands down** (pushing it down). A capture is rejected with a message if the movement went the wrong way, was too small to steer reliably, or was larger than needed. Capture buttons are disabled while tracking is unreliable.
5. **Direction check.** Lean right and left, then raise and lower your hands, until each of Right, Left, Climb and Dive is ticked. Do this once with the preview **mirrored** and once **unmirrored** (use the **Mirror preview** button). The progress line shows `Mirrored n/4 · Unmirrored n/4`.
6. **Done.** Enabled only after all five captures and all four directions in both preview modes.

The mirror setting changes only how the preview is drawn. Steering always follows your own left and right.

A **Show debug panel** button shows live tracking values (landmarks, raw and filtered steer and pitch, confidence, status, inference rate and time, frame time, estimated latency). A time-trial run with the debug panel on is not saved as a best time.

## Markers

Markers are optional. Without them, pitch comes from the height of your **wrists** above your hips.

1. Put two patches of coloured tape or card (each about the size of a palm) on the prop, one near each hand: pink and green, blue and orange, or yellow and purple. Matte colours work best; avoid clothes or a background in the same colours.
2. In **Settings → Prop markers**, choose the same pair.
3. In the calibration wizard, the line under the instructions says whether both markers are seen. Keep them visible while you capture neutral, hands up and hands down.

If both markers were seen in those three captures, the profile also stores marker ranges, and in flight the prop's height (the average of both markers) drives pitch whenever both are confidently visible. As soon as one is hidden, pitch falls back to your wrists with the wrist ranges, so nothing jumps. If a marker was missing during calibration, the session simply uses the wrists. The marker check looks at a small 160×120 copy of each camera frame in memory; nothing is stored.

## When tracking is lost

Status rules from `src/tracking/tracking-status.ts`, `src/tracking/loss-effects.ts` and `src/config/tuning.ts`:

| Situation | Effect |
|---|---|
| No reliable pose for 300 ms (**stale**) | Steering and pitch ease to neutral within 250 ms; speed falls to 50% within 500 ms. Speed never increases. |
| No reliable pose for 1.5 s (**lost**) | The game pauses on the **Tracking lost** screen. |
| Tracking steady again for 0.5 s (**resumable**) | **Resume** becomes available. Play continues only when you select it. |
| After Resume | Throttle ramps back up from zero over 1 s. |

From the Tracking lost screen you can also switch to the keyboard or go to the menu.

## Privacy

- Camera frames, landmarks and the calibration profile stay in memory in this browser tab. They are never stored, uploaded or logged.
- The camera turns off when you leave the game or camera screens, switch to the keyboard, or hide or leave the page. After the page was hidden, the camera stays off until you select **Resume camera**.
- Consent lasts only for the current page session; after a reload the keyboard is active until you opt in again.

## Troubleshooting

| Problem | What to do |
|---|---|
| Permission denied | The game shows **Camera unavailable**. Allow the camera in the browser's site settings and select **Try again**, or select **Use keyboard**. |
| No camera found | Connect a camera, close other apps that use it, then **Try again**. |
| Browser not supported / page not secure | Use a recent desktop Chrome, Edge, Firefox or Safari over HTTPS (or `localhost`). |
| Tracking model fails to load | The error screen offers **Try again** and **Use keyboard**. |
| Poor light, framing box stays yellow | Add front light, remove backlight, sit back so shoulders and hips are inside the box. |
| Jittery steering | Improve lighting, keep the background plain, hold still at neutral. Check the debug panel's confidence and inference rate. In Settings, raise **Smoothing** or **Dead zone**, then calibrate again. |
| Left and right feel swapped | This is usually the preview, not the controls. Toggle **Mirror preview** in the wizard (or **Mirror camera preview** in Settings) until the preview looks natural; steering itself does not change. If steering is still reversed, calibrate again and check the lean captures. |
| Paused with Tracking lost | Sit back into view, hold still, wait for Resume to become available, then select it. |
