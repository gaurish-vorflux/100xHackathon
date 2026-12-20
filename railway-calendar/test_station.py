import json
import subprocess
import tempfile
import threading
import time
import unittest
import urllib.error
import urllib.request
from pathlib import Path
from unittest import mock

import server
import station


def event(**extra):
    base = {"id": "a", "title": "Standup", "start": 10_000.0, "end": 11_800.0,
            "calendar": "Work", "location": "", "url": "", "notes": ""}
    return {**base, **extra}


class StationTest(unittest.TestCase):
    def test_each_stage_is_announced_once(self):
        done, e = set(), event()
        self.assertIsNone(station.due_stage(e, e["start"] - 601, done))
        for stage in station.STAGES:
            self.assertEqual(station.due_stage(e, e["start"] - stage * 60, done), stage)
            self.assertIsNone(station.due_stage(e, e["start"] - stage * 60 + 1, done))

    def test_late_start_speaks_only_the_nearest_stage(self):
        done, e = set(), event()
        self.assertEqual(station.due_stage(e, e["start"] - 120, done), 5)
        self.assertIsNone(station.due_stage(e, e["start"] - 119, done))

    def test_long_past_event_is_silent(self):
        self.assertIsNone(station.due_stage(event(), 10_000 + 91, set()))

    def test_moved_event_is_announced_again(self):
        done = set()
        station.due_stage(event(), 9_700, done)
        self.assertEqual(station.due_stage(event(start=20_000.0), 19_700, done), 5)

    def test_changes(self):
        old = [event(), event(id="b"), event(id="past", start=10.0)]
        new = [event(start=12_000.0)]
        kinds = [(k, e["id"]) for k, e in station.changes(old, new, 9_000)]
        self.assertEqual(kinds, [("rescheduled", "a"), ("cancelled", "b")])

    def test_status(self):
        e = event()
        for now, expected in ((0, "UPCOMING"), (9_200, "SOON"), (9_800, "STARTING SOON"),
                              (10_000, "IN PROGRESS"), (11_800, "ENDED")):
            self.assertEqual(station.status(e, now), expected)

    def test_announcement_text(self):
        e = event()
        for lang in ("en", "hi"):
            for kind in ("arrival", "cancelled", "rescheduled"):
                self.assertIn("Standup", station.announcement(kind, e, 9_700, lang))
        self.assertIn("in 5 minutes", station.announcement("arrival", e, 9_700, "en"))
        self.assertIn("is starting now", station.announcement("arrival", e, 10_001, "en"))

    def test_announcements_never_talk_about_trains(self):
        for title in ("Standup", "Lunch"):
            for lang in ("en", "hi"):
                for kind in ("arrival", "cancelled", "rescheduled"):
                    text = station.announcement(kind, event(title=title), 9_700, lang)
                    for word in ("rain", "xpress", "latform", "गाड़ी", "एक्सप्रेस", "प्लेटफ़ॉर्म"):
                        self.assertNotIn(word, text)
        self.assertIn("Your meeting, Standup,", station.announcement("arrival", event(), 9_700, "en"))
        self.assertIn("Your event, Lunch,", station.announcement("arrival", event(title="Lunch"), 9_700, "en"))

    def test_titles_cannot_inject_speech_commands(self):
        self.assertNotIn("[[", station.speakable("[[volm 1.0]] hi"))
        self.assertEqual(station.speakable("https://x.test/a"), "Untitled")

    def test_join_link(self):
        e = event(notes="Join: https://meet.google.com/abc-defg-hij.")
        self.assertEqual(station.join_link(e), "https://meet.google.com/abc-defg-hij")
        self.assertEqual(station.join_link(event(url="javascript:alert(1)")), "")


class ServerTest(unittest.TestCase):
    def setUp(self):
        self.app = server.Station(demo=True, silent=True)
        self.app.refresh()
        server.Handler.station_app = self.app
        self.httpd = server.ThreadingHTTPServer(("127.0.0.1", 0), server.Handler)
        threading.Thread(target=self.httpd.serve_forever, daemon=True).start()
        self.base = f"http://127.0.0.1:{self.httpd.server_address[1]}"

    def tearDown(self):
        self.httpd.shutdown()
        self.httpd.server_close()

    def call(self, path, body=None, headers=None):
        data = None if body is None else json.dumps(body).encode()
        request = urllib.request.Request(self.base + path, data=data, headers=headers or {})
        try:
            with urllib.request.urlopen(request, timeout=5) as response:
                return response.status, response.read()
        except urllib.error.HTTPError as error:
            return error.code, error.read()

    def test_board_and_announce(self):
        code, raw = self.call("/api/board")
        events = json.loads(raw)["events"]
        self.assertEqual((code, len(events)), (200, 4))
        code, _ = self.call("/api/announce", {"id": events[0]["id"]}, {"X-Station": "1"})
        self.assertEqual(code, 200)
        self.assertEqual(len(self.app.board()["log"]), 2)
        self.assertEqual(self.call("/")[0], 200)

    def test_rejects_cross_site_requests(self):
        self.assertEqual(self.call("/api/announce", {"id": "demo-1"})[0], 403)
        self.assertEqual(self.call("/api/board", headers={"Host": "evil.test"})[0], 403)

    def test_calendar_error_is_shown(self):
        self.app.fetch = lambda: {"error": "permission-denied"}
        self.app.refresh()
        self.assertIn("System Settings", self.app.board()["error"])

    def test_cancelled_event_is_announced(self):
        remaining = self.app.demo_events[1:]
        self.app.fetch = lambda: {"events": remaining}
        self.app.refresh()
        self.assertIn("cancelled", self.app.log[1]["text"])

    def test_mute_stops_sound_and_drops_the_queue(self):
        real_popen, started = subprocess.Popen, []

        def fake_popen(command):
            started.append(real_popen(["sleep", "30"]))
            return started[-1]

        self.app.silent = False
        with mock.patch.object(server.subprocess, "Popen", fake_popen):
            threading.Thread(target=self.app.speak_forever, daemon=True).start()
            self.app.announce("arrival", self.app.events[0])
            self.app.announce("arrival", self.app.events[1])
            deadline = time.time() + 5
            while not started and time.time() < deadline:
                time.sleep(0.01)
            self.call("/api/settings", {"muted": True}, {"X-Station": "1"})
            self.assertIsNotNone(started[0].wait(timeout=5))
            self.app.set_muted(False)
            time.sleep(0.2)
        self.assertEqual(len(started), 1)

    def test_mute_is_remembered(self):
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "settings.json"
            server.Station(demo=True, silent=True, settings=path).set_muted(True)
            self.assertTrue(server.Station(demo=True, silent=True, settings=path).muted)

    def test_moved_event_is_spoken_once(self):
        moved = dict(self.app.demo_events[0])
        moved["start"] += 120
        self.app.fetch = lambda: {"events": [moved] + self.app.demo_events[1:]}
        self.app.refresh()
        self.app.tick()
        self.assertEqual(self.app.speech.qsize(), 1)

    def test_due_event_is_announced_by_tick(self):
        self.app.tick()
        self.app.tick()
        self.assertEqual(self.app.speech.qsize(), 1)


if __name__ == "__main__":
    unittest.main()
