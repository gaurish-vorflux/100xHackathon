# Limbu Mirchi for GitHub

A Chrome extension that hangs a swinging limbu mirchi on your good repos, so there is no nazar.

## Install

1. Open `chrome://extensions`.
2. Turn on **Developer mode**.
3. Click **Load unpacked** and pick this folder.
4. Reload any open GitHub tab.

## Which repos get one

Only repos owned by the account you are signed in to, on every page of the repo.

| Signal | Points |
| --- | --- |
| At least one star | 2 |
| Website in About | 2 |
| Description | 1 |
| README | 1 |
| At least one fork | 1 |

4 points or more is good enough. `wispr-blow` is always protected. Change `ALWAYS` and
`GOOD_ENOUGH` at the top of `content.js`.

This charm is visible only in your own browser.

## Develop

- `node --test` runs the tests.
- `node make-art.js` redraws `limbu-mirchi.svg`.
