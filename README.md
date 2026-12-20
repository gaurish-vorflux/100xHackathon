# 100x Hackathon

Open the seven demos in one Chrome tab. The first four tell a short story about a developer's day, from meeting a coding partner to trying to survive HR.

![Git Kundli, Saas Bahu Cam, Laid Off Simulator and Limbu Mirchi](Mockups/Overview.png)

[Download the 12-screen mockup gallery](UI-Mockups.html) and open it in a browser. Use the arrow keys to step through each flow. [Full-resolution screenshots](Mockups/) are also available.

## Start the show

On a Mac, double-click **Start Demo.command**. From any platform with Node.js 20.12 or later, run `npm start` in this directory and open [the local demo](http://127.0.0.1:3100/). Keep the terminal open. Press Ctrl+C when you're done. No package install, extension, login, or camera permission is needed for the sample run.

Press **F** for full screen, **D** for the menu and then **1–7** to jump. Use **←** and **→** to change demos, or **R** to restart. The arrow keys stay with text fields and menus. During the HR call, **→** advances the dialogue. Use **Next demo** in the toolbar to leave the scene at any time.

## A 90-second run

| Time | Scene | What to do |
| --- | --- | --- |
| 0–20 s | [Git Kundli](http://127.0.0.1:3100/#kundli) | Ask “Would you merge with this developer?” Hit **Match Kundli**. Read the midnight remedy aloud. **Save card** downloads the verdict. |
| 20–40 s | [Saas Bahu Cam](http://127.0.0.1:3100/#drama) | Say “The PR was approved. Then someone pushed to main.” Press **1** for Triple Zoom. Let the music hit three times, then **3** for Thug Life. |
| 40–75 s | [Laid Off Simulator](http://127.0.0.1:3100/#hr) | Open **Join call**. Negotiate once to halve the offer. Resign. Let the audience see the 90-day notice period before moving on. |
| 75–90 s | [Limbu Mirchi](http://127.0.0.1:3100/#charm) | “At least we can protect the repo.” Hit **Star** to bring the score to four and hang the charm. This only changes the demo. |

### Three encores

- [Cancel Karo](http://127.0.0.1:3100/#gym) — Chase the cancellation button. The keyboard route is six presses of Enter with the button focused. Pick four clones. Choose **Get mom's permission**. After one rejection you can go to the gym for the ending. The standalone prank still requires all six rejections.
- [Railway Calendar](http://127.0.0.1:3100/#station) — Announce the emergency HR sync. The browser plays the chime and uses available Hindi and English voices. The captions also work without voices. The stage uses a sample schedule.
- [Thanos Snap](http://127.0.0.1:3100/#snap) — “There's one more way to leave a meeting.” Hit **Space** and wait for the dust to settle. With a camera, you can also save the empty room and snap your fingers.

## What runs locally

The stage uses the original scoring, camera effects, HR sequence and dust renderer. The sample guest is a still portrait. In the snap demo it has a prepared silhouette and matching empty room. Live camera mode runs the extension’s gesture and segmentation models. Video stays on this device. The stage never joins a real call or opens an inbox. It serves a fixed list of assets on loopback, with Git Kundli's existing backend mounted alongside.

The prefilled Git Kundli pair uses a saved public snapshot with missing data. **Try a sample match** uses two fictional profiles with fuller commit histories. New public handles require access to GitHub. Optional OAuth and token configuration are in [Git Kundli's README](git-kundli/README.md).

For real sites, follow the standalone instructions for [Saas Bahu Cam](saas-bahu-cam/README.md), [Laid Off Simulator](laid-off-simulator/README.md), [Limbu Mirchi](limbu-mirchi/README.md), [Railway Calendar](railway-calendar/README.md) and [Thanos Snap](thanos-snap/README.md).

## Checks

`npm test` runs the dependency-free Node suites and verifies the showcase routes. Run `python3 -m unittest` in `railway-calendar` for the calendar tests. The individual extension folders include their browser checks.

[Illustration credits and prompts](showcase/ART.md)
