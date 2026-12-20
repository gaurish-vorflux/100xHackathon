"""Turns calendar events into statuses and station-style announcements.

No I/O here, so it can be tested without a calendar or a speaker.
"""
import math
import re
from datetime import datetime

# Minutes before the start at which an event is announced.
STAGES = (10, 5, 0)
# How long after the start an unannounced event is still worth announcing.
LATE_GRACE = 90

MEETING_LINK = re.compile(
    r"https?://[^\s<>\"']*(?:zoom\.us|meet\.google\.com|teams\.microsoft\.com|"
    r"teams\.live\.com|webex\.com)[^\s<>\"']*",
    re.IGNORECASE,
)
MEETING_WORDS = re.compile(
    r"\b(meet|meeting|call|sync|standup|stand-up|review|interview|1:1|discussion)\b",
    re.IGNORECASE,
)


def is_meeting(event):
    """A meeting has a call link or a meeting-like title; anything else is an event."""
    return bool(MEETING_LINK.search(" ".join(event.get(f, "") for f in ("url", "location", "notes")))
                or MEETING_WORDS.search(event["title"]))


def join_link(event):
    for field in ("url", "location", "notes"):
        found = MEETING_LINK.search(event.get(field, ""))
        if found:
            return found.group(0).rstrip(".,)")
    url = event.get("url", "")
    return url if url.startswith(("https://", "http://")) else ""


def speakable(title):
    """Clean a calendar title so the speech engine reads it as plain words."""
    title = re.sub(r"https?://\S+", "", title)
    # `say` treats [[...]] as commands, and titles can come from other people.
    title = re.sub(r"[\[\]<>]", " ", title)
    title = re.sub(r"[_|/\\]+", " ", title)
    return " ".join(title.split())[:80] or "Untitled"


def status(event, now):
    seconds = event["start"] - now
    if now >= event["end"]:
        return "ENDED"
    if seconds <= 0:
        return "IN PROGRESS"
    if seconds <= 5 * 60:
        return "STARTING SOON"
    if seconds <= 15 * 60:
        return "SOON"
    return "UPCOMING"


def due_stage(event, now, done):
    """Return the stage to announce now, or None.

    `done` holds (id, start, stage) and is updated. When several stages are
    overdue at once (the app just started), only the nearest one is spoken.
    """
    if now > event["start"] + LATE_GRACE:
        return None
    due = [s for s in STAGES
           if now >= event["start"] - s * 60
           and (event["id"], event["start"], s) not in done]
    if not due:
        return None
    done.update((event["id"], event["start"], s) for s in due)
    return min(due)


def changes(old, new, now, horizon=12 * 3600):
    """Compare two fetches. Returns [(kind, event)] for moved or removed events."""
    fresh = {e["id"]: e for e in new}
    result = []
    for before in old:
        if not now < before["start"] <= now + horizon:
            continue
        after = fresh.get(before["id"])
        if after is None:
            result.append(("cancelled", before))
        elif abs(after["start"] - before["start"]) >= 60:
            result.append(("rescheduled", after))
    return result


def _clock(ts, lang):
    t = datetime.fromtimestamp(ts)
    hour = t.hour % 12 or 12
    if lang == "hi":
        part = ("रात" if t.hour < 4 or t.hour >= 20 else
                "सुबह" if t.hour < 12 else
                "दोपहर" if t.hour < 16 else "शाम")
        minutes = f" बजकर {t.minute} मिनट" if t.minute else " बजे"
        return f"{part} के {hour}{minutes}"
    suffix = "A M" if t.hour < 12 else "P M"
    minutes = "" if t.minute == 0 else f" {t.minute}" if t.minute >= 10 else f" oh {t.minute}"
    return f"{hour}{minutes} {suffix}"


def announcement(kind, event, now, lang):
    """kind: 'arrival' (a reminder), 'cancelled' or 'rescheduled'. lang: 'en' or 'hi'."""
    name = speakable(event["title"])
    at = _clock(event["start"], lang)
    minutes = math.ceil((event["start"] - now) / 60)
    meeting = is_meeting(event)

    if lang == "hi":
        head = "कृपया ध्यान दें। "
        # Meeting is feminine in Hindi and event is masculine.
        what = f"आपकी मीटिंग, {name}," if meeting else f"आपका इवेंट, {name},"
        if kind == "cancelled":
            done = "रद्द कर दी गई है" if meeting else "रद्द कर दिया गया है"
            return head + f"{what} जो {at} पर {'थी' if meeting else 'था'}, {done}।"
        if kind == "rescheduled":
            return head + f"{what} का समय बदल गया है। नया समय है {at}।"
        if minutes <= 0:
            return head + f"{what} अभी शुरू हो {'रही' if meeting else 'रहा'} है।"
        starts = "शुरू होने वाली है" if meeting else "शुरू होने वाला है"
        return head + f"{what} {minutes} मिनट में, {at} पर {starts}।"

    head = "May I have your attention please. "
    what = f"Your {'meeting' if meeting else 'event'}, {name},"
    if kind == "cancelled":
        return head + f"{what} scheduled at {at}, has been cancelled."
    if kind == "rescheduled":
        return head + f"{what} has been rescheduled to {at}."
    if minutes <= 0:
        return head + f"{what} is starting now."
    unit = "minute" if minutes == 1 else "minutes"
    return head + f"{what} starts in {minutes} {unit}, at {at}."
