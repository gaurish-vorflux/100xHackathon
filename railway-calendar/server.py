#!/usr/bin/env python3
"""Announcer server: reads the calendar, speaks announcements, serves the board."""
import argparse
import json
import math
import queue
import struct
import subprocess
import tempfile
import threading
import time
import wave
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

import station

ROOT = Path(__file__).resolve().parent
BRIDGE = ROOT / "build" / "CalBridge.app"
CHIME = ROOT / "build" / "chime.wav"
REFRESH_SECONDS = 30

ERRORS = {
    "permission-pending": "Waiting for you to allow calendar access.",
    "permission-denied": "Calendar access is off. Turn it on in System Settings > "
                         "Privacy & Security > Calendars > Railway Calendar.",
}


def make_chime(path):
    """Synthesize an original four-note station chime."""
    rate = 44100
    notes = (587.33, 739.99, 880.0, 739.99)
    step, ring = 0.28, 1.1
    total = int(rate * (step * (len(notes) - 1) + ring))
    samples = [0.0] * total
    for index, freq in enumerate(notes):
        start = int(rate * step * index)
        for i in range(int(rate * ring)):
            t = i / rate
            envelope = min(1.0, t / 0.01) * math.exp(-3.5 * t)
            tone = math.sin(2 * math.pi * freq * t) + 0.3 * math.sin(4 * math.pi * freq * t)
            samples[start + i] += tone * envelope
    peak = max(abs(s) for s in samples)
    path.parent.mkdir(exist_ok=True)
    with wave.open(str(path), "wb") as out:
        out.setnchannels(1)
        out.setsampwidth(2)
        out.setframerate(rate)
        out.writeframes(b"".join(struct.pack("<h", int(s / peak * 22000)) for s in samples))


def pick_voice(locale, preferred):
    """Choose an installed `say` voice for a locale, or None."""
    listing = subprocess.run(["say", "-v", "?"], capture_output=True, text=True).stdout
    names = [line.split(f" {locale} ")[0].strip()
             for line in listing.splitlines() if f" {locale} " in line]
    for wanted in preferred:
        for name in names:
            if name.startswith(wanted):
                return name
    return names[0] if names else None


class Station:
    def __init__(self, demo=False, silent=False, settings=None):
        self.demo = demo
        self.silent = silent
        self.lock = threading.Lock()
        self.events = []
        self.loaded = False
        self.error = ""
        self.accounts = []
        self.done = set()
        self.log = []
        self.lang = "both"
        self.settings = settings
        try:
            self.muted = json.loads(settings.read_text())["muted"] is True
        except (AttributeError, OSError, ValueError, KeyError, TypeError):
            self.muted = False
        self.playing = None
        self.mutes = 0  # anything queued before the latest mute is dropped
        self.speech = queue.Queue()
        self.voices = {
            "en": pick_voice("en_IN", ("Tara", "Aman", "Rishi")),
            "hi": pick_voice("hi_IN", ("Lekha",)),
        }
        self.demo_events = demo_events(time.time()) if demo else []

    # -- calendar ---------------------------------------------------------

    def fetch(self):
        if self.demo:
            return {"events": self.demo_events}
        with tempfile.TemporaryDirectory() as folder:
            out = Path(folder) / "events.json"
            # `open` makes macOS ask for permission in the app's own name.
            subprocess.run(["open", "-W", "-n", "-g", str(BRIDGE), "--args", str(out)],
                           check=True, capture_output=True, timeout=130)
            return json.loads(out.read_text())

    def refresh(self):
        try:
            data = self.fetch()
        except (OSError, subprocess.SubprocessError, ValueError) as exc:
            data = {"error": f"Could not read the calendar: {exc}"}
        if "error" in data:
            with self.lock:
                self.error = ERRORS.get(data["error"], data["error"])
            return
        events = sorted(data["events"], key=lambda e: e["start"])
        now = time.time()
        with self.lock:
            changed = station.changes(self.events, events, now) if self.loaded else []
            self.events, self.loaded, self.error = events, True, ""
            self.accounts = data.get("accounts", [])
            # A burst of changes means a calendar was re-synced or hidden, not news.
            if len(changed) > 3:
                changed = []
            for kind, event in changed:
                if kind == "rescheduled":
                    station.due_stage(event, now, self.done)
        for kind, event in changed:
            self.announce(kind, event)

    # -- announcements ----------------------------------------------------

    def announce(self, kind, event):
        now = time.time()
        with self.lock:
            languages = ("hi", "en") if self.lang == "both" else (self.lang,)
            texts = [(lang, station.announcement(kind, event, now, lang)) for lang in languages]
            self.log = ([{"at": now, "text": text} for _, text in texts] + self.log)[:8]
            if not self.muted:
                self.speech.put((self.mutes, texts))

    def set_muted(self, muted):
        with self.lock:
            self.muted = muted
            if muted:
                self.mutes += 1
                if self.playing:
                    self.playing.terminate()
            if self.settings:
                self.settings.write_text(json.dumps({"muted": muted}))

    def play(self, command, queued_at):
        """Run one sound command, unless muted since it was queued."""
        with self.lock:
            if queued_at != self.mutes:
                return
            self.playing = subprocess.Popen(command)
        self.playing.wait()
        with self.lock:
            self.playing = None

    def speak_forever(self):
        while True:
            queued_at, texts = self.speech.get()
            if self.silent:
                continue
            self.play(["afplay", str(CHIME)], queued_at)
            for lang, text in texts:
                voice = self.voices.get(lang)
                if lang == "hi" and not voice:
                    continue
                command = ["say", "-r", "160"] + (["-v", voice] if voice else [])
                self.play(command + [text], queued_at)

    def tick(self):
        now = time.time()
        with self.lock:
            due = [e for e in self.events
                   if station.due_stage(e, now, self.done) is not None]
        for event in due:
            self.announce("arrival", event)

    def run_forever(self):
        def poll():
            while True:
                self.refresh()
                time.sleep(REFRESH_SECONDS)

        threading.Thread(target=poll, daemon=True).start()
        threading.Thread(target=self.speak_forever, daemon=True).start()

        def clock():
            while True:
                self.tick()
                time.sleep(2)

        threading.Thread(target=clock, daemon=True).start()

    # -- board ------------------------------------------------------------

    def board(self):
        now = time.time()
        with self.lock:
            upcoming = [{
                "id": e["id"],
                "name": e["title"],
                "start": e["start"],
                "calendar": e["calendar"],
                "status": station.status(e, now),
                "link": station.join_link(e),
            } for e in self.events if e["end"] > now]
            return {"events": upcoming[:12], "log": self.log, "error": self.error,
                    "loading": not self.loaded, "accounts": self.accounts, "lang": self.lang,
                    "muted": self.muted, "demo": self.demo}


def demo_events(now):
    def event(key, title, minutes, calendar):
        start = (int(now) // 60 + minutes) * 60
        return {"id": key, "title": title, "start": start, "end": start + 1800,
                "calendar": calendar, "location": "", "url": "", "notes": ""}

    return [event("demo-1", "Team Standup", 3, "Work"),
            event("demo-2", "Hackathon Review", 12, "Work"),
            event("demo-3", "Lunch with friends", 75, "Home"),
            event("demo-4", "Evening walk", 240, "Home")]


class Handler(BaseHTTPRequestHandler):
    station_app = None

    def log_message(self, *args):
        pass

    def local_request(self):
        # Rejects other web sites reaching this server through a rebound DNS name.
        port = self.server.server_address[1]
        return self.headers.get("Host") in (f"127.0.0.1:{port}", f"localhost:{port}")

    def reply(self, code, body, kind="application/json"):
        data = body if isinstance(body, bytes) else json.dumps(body).encode()
        self.send_response(code)
        self.send_header("Content-Type", kind)
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self):
        if not self.local_request():
            return self.reply(403, {"error": "forbidden"})
        if self.path == "/":
            page = (ROOT / "static" / "index.html").read_bytes()
            return self.reply(200, page, "text/html; charset=utf-8")
        if self.path == "/api/board":
            return self.reply(200, self.station_app.board())
        self.reply(404, {"error": "not found"})

    def do_POST(self):
        # A custom header cannot be sent cross-site without a CORS preflight.
        if not self.local_request() or self.headers.get("X-Station") != "1":
            return self.reply(403, {"error": "forbidden"})
        try:
            body = json.loads(self.rfile.read(int(self.headers.get("Content-Length", 0))) or b"{}")
        except ValueError:
            return self.reply(400, {"error": "bad request"})
        app = self.station_app
        if self.path == "/api/settings":
            with app.lock:
                if body.get("lang") in ("both", "en", "hi"):
                    app.lang = body["lang"]
            if isinstance(body.get("muted"), bool):
                app.set_muted(body["muted"])
            return self.reply(200, {"ok": True})
        if self.path == "/api/announce":
            with app.lock:
                event = next((e for e in app.events if e["id"] == body.get("id")), None)
            if not event:
                return self.reply(404, {"error": "no such event"})
            app.announce("arrival", event)
            return self.reply(200, {"ok": True})
        self.reply(404, {"error": "not found"})


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--demo", action="store_true", help="use made-up events")
    parser.add_argument("--silent", action="store_true", help="no sound")
    parser.add_argument("--port", type=int, default=8765)
    args = parser.parse_args()

    make_chime(CHIME)
    app = Station(demo=args.demo, silent=args.silent,
                  settings=ROOT / "build" / "settings.json")
    Handler.station_app = app
    server = ThreadingHTTPServer(("127.0.0.1", args.port), Handler)
    app.run_forever()
    print(f"Announcer running at http://127.0.0.1:{args.port}  (Ctrl+C to close)", flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nAnnouncer stopped.")


if __name__ == "__main__":
    main()
