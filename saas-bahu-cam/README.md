# Saas Bahu Cam

Your camera, full screen: one Indian TV serial effect (the **Triple Zoom**, timed to your drama clip)
and nine absurd ones. No video leaves your computer.

## Web page

    node server.js

Open http://localhost:4321. The camera starts on its own (allow it the first time) and the Triple Zoom
demo plays. It repeats every 10 seconds. Add `?quiet` to the address for no demo, no auto and no sound.

| Key | Effect |
| --- | --- |
| 1 or Space | Triple Zoom: three snaps closer, with your drama clip |
| 2 | Monkey Joins: lands on your head, hoots and screams, covers your eyes, banana rain |
| 3 | Thug Life: pixel shades drop onto your eyes, gold chain |
| 4 | Alien Swap: a UFO takes your head and leaves an alien |
| 5 | Big Head: your ego inflates, then pops |
| 6 | Laser Eyes |
| 7 | Rain Cloud: your own weather |
| 8 | Clone Army: ten more of your head |
| 9 | Under Water: the room floods, fish swim past |
| 0 | Money Rain |

| Key | Does |
| --- | --- |
| Space | replay the last effect you picked |
| M | open or close the sidebar |
| A | auto every 10 s, on or off |
| X | stop, and switch auto off |
| F | full screen |

Sound plays on the Triple Zoom (your drama clip) and the monkey (a chimpanzee). The others are silent; the sidebar's ♪ gives any
effect a sound file of your own, and Shift-click removes it.
Click the picture to lock the effects to a spot. Double-click to follow your face again.

## Google Meet and other sites

The extension works on any https site in Chrome that lets you choose a camera (Meet, Zoom in the browser,
Teams, Discord and so on). Pick **Saas Bahu Cam** in that site's camera menu. A site with no camera menu
cannot use it. Because it runs on every site, every site can see the extra camera: switch the extension off
when you are done.

On a site other than Meet, reload once after picking the camera so the music reaches your mic. If the call
sits inside a frame, click in it before using the keys. Settings are saved per site.


1. In Chrome, open `chrome://extensions` and turn on **Developer mode**.
2. Click **Load unpacked** and choose the `extension` folder. Already loaded: click its reload arrow.
3. Reload the call tab, then pick **Saas Bahu Cam** (in Meet: **Settings → Video → Camera**).
4. Nothing extra shows in the meeting. Keys are the same with **Option** held: **Option+M** opens the
   settings sidebar, **Option+M** or Escape closes it. Auto is off in Meet.

Turn Meet's noise cancellation off (Settings → Audio), or it may remove the music. **Others hear music** is
on by default and feeds them straight into your mic, so no screen or system audio sharing is needed.

Meet mirrors your own tile, so **Write text backwards** is on there: captions read correctly to you, and
reversed to the others. Switch it off when the people judging watch from another device.

## Limits

- The extension works only inside Chrome, not in desktop apps. A site's changes could break it.
- Face detection wants your face towards the camera. In poor light it may lose you.
- The effects flash and shake, which can bother people who are sensitive to flashing light.

## Credits

Face detection: the [pico](https://github.com/nenadmarkus/pico) method and cascade by Nenad Markuš (MIT).

Monkey voice: ["Pant-hoot call made by a male chimpanzee"](https://commons.wikimedia.org/wiki/File:Pant-hoot_call_made_by_a_male_chimpanzee.ogg)
by Pawel Fedurek et al., [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Trimmed to 6.5 seconds and made mono.

## Test

    node test/run.mjs

Runs headless Chrome with a drawn face and a stand-in Meet page. It does not sign in to real Meet.
