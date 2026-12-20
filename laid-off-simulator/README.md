# Laid Off Simulator

A fictional 2035 layoff, played inside your own Google Meet: an HR email, then a call with
AURA (an AI officer who yawns, vibes and glitches), "negotiate or resign",
then you are stuck in a 90-day notice period over your camera. There is no way out.

## Install (once)

1. Open `chrome://extensions` and turn on **Developer mode**.
2. **Load unpacked** and pick this folder.
3. Reload any open Gmail or Meet tab.

## Play

1. Open the "Helixar Systems" email in Gmail and click the join link.
2. Click **Join now** in Meet. The show starts by itself.

| Key | Does |
| --- | --- |
| Option + Shift + L | start or stop, in any Meet |
| Right arrow | skip to the next line |
| Esc | close the show (not after you resign) |
| Leave call | ends it; join again to replay |

The show is drawn on your screen only. Other people in the call see and hear nothing of it,
so to show an audience, share your whole screen or screen-record it.

To use another meeting, change `MEETING_CODE` at the top of `content.js`.

## Test

    node test.js
