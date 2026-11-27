"""Plain-language microcopy for notifications and the timeline.

Rules (ADR 0009): calm and specific; never "fire", "emergency" or
"guaranteed"; always offer a next action; describe cooking *events*, never
minute-by-minute movements of the parent.
"""

from __future__ import annotations

from datetime import datetime
from zoneinfo import ZoneInfo

BANNED_WORDS = ("fire", "emergency", "guarantee")


def clock(ts: datetime, tz: str) -> str:
    """'5:12 pm' in the household's timezone. Naive input is treated as UTC."""
    try:
        zone = ZoneInfo(tz)
    except Exception:  # unknown tz → UTC
        zone = ZoneInfo("UTC")
    aware = ts if ts.tzinfo is not None else ts.replace(tzinfo=ZoneInfo("UTC"))
    local = aware.astimezone(zone)
    hour = local.hour % 12 or 12
    suffix = "am" if local.hour < 12 else "pm"
    return f"{hour}:{local.minute:02d} {suffix}"


def minutes(seconds: int | float | None) -> str:
    if seconds is None:
        return "a few minutes"
    m = max(1, round(seconds / 60))
    return "1 minute" if m == 1 else f"{m} minutes"


def possessive(label: str) -> str:
    """ "Dad" → "Dad's", "Agnes" → "Agnes'", "You" → "Your" (self-buyers)."""
    if label.strip().lower() == "you":
        return "Your"
    return f"{label}'" if label.endswith("s") else f"{label}'s"


def notify_text(
    step: str,
    parent: str,
    hot_s: int | None = None,
    absent_s: int | None = None,
    by: str | None = None,
    who: str | None = None,
    ack_kind: str | None = None,
    late: bool = False,
) -> tuple[str, str]:
    """(title, body) for a notification step."""
    p = possessive(parent)
    delayed = " (Delivered late: the device was offline.)" if late else ""
    if step == "primary":
        return (
            f"{p} stove is still hot",
            f"{p} stove has been hot for {minutes(hot_s)} and no one's been in the kitchen "
            f"for {minutes(absent_s)}. Can you check in?{delayed}",
        )
    if step == "all":
        return (
            f"Still no one in {p} kitchen",
            f"{p} stove has been hot for {minutes(hot_s)} with no one in the kitchen. "
            f"Can someone call {parent} or a neighbour?{delayed}",
        )
    if step == "sms":
        return (
            "StillHot text message",
            f"StillHot: {p} stove has been hot for {minutes(hot_s)} with no one in the kitchen. "
            f"Open the app to respond.{delayed}",
        )
    if step == "resolved":
        reason = {
            "presence": f"someone is back in {p} kitchen",
            "button": f"{parent} pressed “I'm here”",
            "cooling": f"{p} stove is cooling down",
        }.get(by or "", "the alert has closed")
        return ("All good", f"All good: {reason}. No action needed.")
    if step == "fault":
        return (
            f"{p} StillHot needs a check",
            f"{p} StillHot can't read the stove right now. When you next visit or call, "
            "check that nothing is covering it.",
        )
    if step == "fault_urgent":
        return (
            f"StillHot lost sight of {p} stove",
            f"{p} stove was hot with no one around, and then StillHot lost its reading. "
            f"Please call {parent} to check in.",
        )
    if step == "lost_contact":
        return (
            f"Lost contact with {p} StillHot",
            f"We lost contact with {p} StillHot while the stove was hot and no one was around. "
            f"Please call {parent} to check in.",
        )
    if step == "offline":
        return (
            f"{p} StillHot is offline",
            f"{p} StillHot hasn't checked in for a while. It may be unplugged or the Wi-Fi may be down. "
            "Alerts can't reach you until it's back.",
        )
    if step == "unplugged":
        return (
            f"{p} StillHot was unplugged",
            f"{p} StillHot is running on its backup battery. Ask {parent} to plug it back in "
            "when convenient.",
        )
    if step == "battery":
        return (
            f"{p} StillHot battery is low",
            f"The backup battery in {p} StillHot is getting low. Plan to swap it on your next visit.",
        )
    if step == "ack_info":
        name = who or "Someone in the family"
        if ack_kind == "false_alarm":
            return ("Marked as a false alarm", f"{name} marked the alert about {p} stove as a false alarm.")
        if ack_kind == "calling":
            return (
                f"{name} is calling {parent}",
                f"{name} is calling {parent} about the stove. No need to do anything right now.",
            )
        return (
            f"{name} is on it",
            f"{name} acknowledged the alert about {p} stove. "
            "StillHot keeps watching and checks again if nothing changes.",
        )
    if step == "test":
        return (
            "StillHot test message",
            "This is a test from StillHot. If you can read this, alerts will reach you here.",
        )
    if step == "local":
        return (f"{p} StillHot is chiming", f"{p} StillHot is chiming in the kitchen.")
    raise ValueError(step)


def timeline_text(kind: str, parent: str, ts: datetime, tz: str, **kw: object) -> str:
    """One plain sentence per timeline event."""
    at = clock(ts, tz)
    p = possessive(parent)
    if kind == "cooking_started":
        if kw.get("attended", True):
            verb = "were" if parent.strip().lower() == "you" else "was"  # self-buyers: "You were"
            return f"Stove got hot at {at}. {parent} {verb} in the kitchen."
        return f"Stove got hot at {at}."
    if kind == "cooking_ended":
        dur = kw.get("duration_s")
        if isinstance(dur, int | float):
            return f"Stove cooled down at {at}, after about {minutes(dur)} of cooking."
        return f"Stove cooled down at {at}."
    if kind == "alert_local":
        absent = kw.get("absent_s")
        mins = minutes(absent) if isinstance(absent, int | float) else "a few minutes"
        return (
            f"At {at} the stove had been hot with no one around for {mins}. StillHot chimed in the kitchen."
        )
    if kind == "alert_family":
        names = kw.get("names") or "family"
        return f"At {at} StillHot let {names} know."
    if kind == "alert_acknowledged":
        who = kw.get("who") or "A family member"
        what = {"calling": "is calling", "false_alarm": "marked it as a false alarm"}.get(
            str(kw.get("ack_kind")), "acknowledged the alert"
        )
        return f"{who} {what} at {at}."
    if kind == "alert_resolved":
        by = kw.get("by")
        reason = {
            "presence": "someone came back to the kitchen",
            "button": f"{parent} pressed “I'm here”",
            "cooling": "the stove started cooling",
            "sensor_fault": "StillHot lost its reading",
            "device_restarted": "StillHot restarted and is checking the stove again",
        }.get(str(by), "it closed")
        return f"Resolved at {at}: {reason}."
    if kind == "alert_rearmed":
        return f"At {at} the stove was still hot with no one around, so StillHot checked in again."
    if kind == "sensor_fault":
        return f"At {at} StillHot couldn't read the stove."
    if kind == "sensor_recovered":
        return f"StillHot could read the stove again at {at}."
    if kind == "device_offline":
        return f"{p} StillHot went offline at {at}."
    if kind == "device_online":
        return f"{p} StillHot came back online at {at}."
    if kind == "device_unplugged":
        return f"{p} StillHot was unplugged at {at} and switched to its backup battery."
    if kind == "battery_low":
        return f"Backup battery low at {at}."
    if kind == "test_alert":
        return f"Test message sent at {at}."
    if kind == "device_claimed":
        return f"StillHot “{kw.get('name', 'Kitchen')}” was set up at {at}."
    if kind == "consent_recorded":
        return f"{parent} agreed to StillHot at {at}."
    if kind == "feedback":
        label = "a false alarm" if kw.get("label") == "false_alarm" else "a real alert"
        return f"Alert marked as {label} at {at}. Thank you, this helps tune StillHot."
    if kind == "device_restarted":
        return f"{p} StillHot restarted at {at} and is checking the stove again."
    if kind == "lost_contact":
        return f"At {at} StillHot lost contact while the stove was hot."
    return f"{kind.replace('_', ' ').capitalize()} at {at}."
