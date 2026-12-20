# Thanos Snap

A Chrome extension for video calls. Snap your fingers, turn to dust, leave the meeting.

Works with **Google Meet, Zoom and Teams in the browser**. It cannot work in the Zoom or Teams desktop apps.

## Install

1. Open `chrome://extensions` and switch on **Developer mode**.
2. Click **Load unpacked** and choose the `extension` folder.
3. Reload any meeting tab that was already open.

## Try it first

    npm run demo

Open http://localhost:8765 and allow the camera.

## Use

| Action | How |
| --- | --- |
| Snap | Pinch thumb and middle finger, hold briefly, snap with your palm to the camera |
| Snap (backup) | `Alt+Shift+T` (`Option+Shift+T` on Mac) |
| Save empty room | `Alt+Shift+B`, then step out of the picture within 4 seconds |

In the toolbar popup, choose what happens after you vanish: leave the meeting (default),
turn the camera off, or stay invisible (snap again to return).

**Save the empty room after joining** for a clean disappearance. Without it, the extension
only knows the parts of the wall it has seen, and blurs in the rest.

The default is to leave the meeting, so an accidental snap will drop you from the call.
Pick another option in the popup if that matters.

## Privacy

Camera processing runs on your computer. The pinned MediaPipe version contains no network endpoints.

## Code

- `extension/src/inject.js`: replaces the camera track, runs the snap sequence
- `extension/src/gesture.js`: snap detection (thresholds live here)
- `extension/src/effect.js`: background memory and dust particles
- `extension/src/sites.js`: finds each site's Leave and camera buttons

## Test

    npm test
    node test/e2e.js camera.y4m screenshot-dir   # needs Playwright with Chromium

MediaPipe (`extension/vendor`, `extension/models`) is Google's, under Apache 2.0.
