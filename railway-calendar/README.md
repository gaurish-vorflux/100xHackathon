# Railway Calendar

Your meetings and events, announced out loud like a station announcement:
a chime, then Hindi and English, plus a board in the browser.

## Run

```sh
./run.sh          # your real calendar
./run.sh --demo   # made-up events, no calendar access needed
```

The board opens at http://127.0.0.1:8765. Keep the terminal running:
announcements come from the Mac, even if the browser tab is closed.

## Connect your calendar

The first run asks for calendar access for **Railway Calendar**. Choose
**Allow Full Access**. It only reads events.

For Google Calendar, add the account to the Mac once:
System Settings > Internet Accounts > Add Account > Google, with **Calendars**
switched on. No API keys needed.

## What gets announced

- 10 minutes before, 5 minutes before, and at the start of each event
- an upcoming event that is moved or deleted ("rescheduled", "cancelled")

All-day and declined events are skipped. Everything stays on your Mac.

## Test

```sh
python3 -m unittest
```
