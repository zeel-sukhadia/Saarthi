"""The call report: what happened on one call, built from the call's own record once it ends.

It answers, for a supervisor or for training: what kind of call was this, how did the caller sound,
how fast was help sent, and why did Saarthi flag it the way it did. Every statement points back at a
moment in the transcript.

The "caller distress" reading is an estimate from the caller's WORDS (danger phrases, urgency words,
hesitation). It is not a measurement of their voice, and the report says so.
"""

from __future__ import annotations

import re
from datetime import datetime
from typing import Any

from .pipeline.extractor import find_alerts
from .pipeline.session import CallSession, full_location

FLAG_LABEL = {"EMERGENCY": "Emergency", "NON_EMERGENCY": "Non-emergency", "VERIFY": "Verify", "LINKED": "Linked"}
URGENT_RE = re.compile(r"jaldi|bachao|please|plz|turant|abhi\s+aao|help|come\s+quick|త్వరగా|சீக்கிரம்|ಬೇಗ|তাড়াতাড়ি|जल्दी", re.IGNORECASE)
HESITANT_RE = re.compile(r"pata\s+nahi|\.\.\.|…|uh\b|don'?t\s+know", re.IGNORECASE)
LEVELS = {"calm": 0, "stressed": 1, "panicked": 2}

FIELD_LABELS = {
    "category": "What happened", "triage_tier": "Triage", "location_text": "Location", "landmark": "Landmark", "house_number": "House no.",
    "patients_count": "Patients", "patient_age": "Age", "conscious": "Conscious", "breathing": "Breathing",
    "bleeding": "Bleeding", "trapped": "Trapped", "fits": "Fits", "pregnancy": "Pregnant", "child": "Child",
    "vehicles": "Vehicles", "time_of_incident": "When",
}


def _fmt(t: float) -> str:
    return f"{int(t) // 60}:{int(t) % 60:02d}"


def _humanize(value: str) -> str:
    return value.replace("_", " ").capitalize()


def _show(key: str, value: Any) -> str:
    if key == "conscious":
        return "Yes" if value else "No (unconscious)"
    if key == "breathing":
        return {"none": "Not breathing", "abnormal": "Abnormal", "normal": "Normal"}.get(value, str(value))
    if isinstance(value, bool):
        return "Yes" if value else "No"
    if key in ("category", "triage_tier"):
        return _humanize(str(value))
    return str(value)


SETTLED_RE = re.compile(r"theek\s+hai|thank|shukriya|dhanyavaad|\bok(ay)?\b|haan\s+yahi", re.IGNORECASE)


def _distress(line: dict, previous: str = "calm") -> str:
    """How distressed one caller line reads, from its words alone.

    People don't calm down between two sentences, so a plain line after a panicked one only steps
    down one level. Words of acknowledgement ("theek hai", "thank you") are what mark a caller as calm.
    """
    text = line["text"]
    alerts = find_alerts(text)
    if any(a["tier"] == "danger" for a in alerts) or "!" in text or URGENT_RE.search(text):
        return "panicked"
    if alerts or HESITANT_RE.search(text):
        return "stressed"
    if SETTLED_RE.search(text):
        return "calm"
    return "stressed" if previous in ("panicked", "stressed") else "calm"


def build_report(session: CallSession, title_hint: str | None = None, language: str | None = None, dropped: bool = False) -> dict:
    ex = session.extraction
    facts = ex["facts"]
    flag = session.flag
    outcome = session.outcome
    duration = max(session.now, session.lines[-1]["t"] if session.lines else 0)
    caller_lines = [l for l in session.lines if l["speaker"] == "caller"]
    location = full_location(facts)
    category = ex["category"]

    # ---- how it ended
    laughter = next((e for e in session.audio_events if e["type"] in ("laughter", "coaching")), None)
    if outcome and outcome["type"] == "dispatched":
        ending = f"Ambulance dispatched at {_fmt(outcome['t'])}"
    elif outcome and outcome["type"] == "prank":
        ending = f"Confirmed as a prank by the dispatcher at {_fmt(outcome['t'])}. No ambulance sent"
    elif outcome and outcome["type"] == "redirected":
        ending = f"Caller redirected to the {outcome['to']} at {_fmt(outcome['t'])}"
    elif flag.get("flag") == "LINKED" and session.open_incident:
        ending = f"Attached to open incident #{session.open_incident['incident_id']}"
    elif dropped:
        ending = f"The line dropped at {_fmt(session.dropped_at or duration)} before a decision was recorded"
    else:
        ending = "The call ended with no decision recorded"
    if outcome and outcome.get("callback_t") is not None:
        ending += f". Callback placed at {_fmt(outcome['callback_t'])}"

    # ---- caller distress over the call
    bands: list[dict] = []
    readings: list[tuple[dict, str]] = []
    for l in caller_lines:
        readings.append((l, _distress(l, readings[-1][1] if readings else "calm")))
    for i, (line, level) in enumerate(readings):
        end = readings[i + 1][0]["t"] if i + 1 < len(readings) else duration
        if bands and bands[-1]["level"] == level:
            bands[-1]["to"] = end
        else:
            bands.append({"from": line["t"], "to": end, "level": level})
    peak = max(readings, key=lambda r: LEVELS[r[1]], default=None)
    overall = peak[1] if peak else "calm"
    calmed = None
    if peak and overall != "calm":
        calmed = next((l for l, level in readings if l["t"] > peak[0]["t"] and level == "calm"), None)
    inconsistent = flag.get("flag") == "VERIFY" and (laughter is not None or len(ex["contradictions"]) >= 2)
    if not caller_lines:
        distress = {"level": "No speech", "note": "The caller said nothing that was transcribed.", "peak_t": None, "peak_quote": None}
    elif inconsistent:
        distress = {
            "level": "Inconsistent",
            "note": "The words claim a serious incident, but the story kept changing" + (" and there was laughter in the background." if laughter else "."),
            "peak_t": laughter["t"] if laughter else None,
            "peak_quote": None,
        }
    else:
        note = {"panicked": "The caller used danger and urgency words.", "stressed": "The caller sounded unsure or worried.", "calm": "The caller spoke plainly, with no urgency words."}[overall]
        if calmed is not None:
            note += f" Calmer from {_fmt(calmed['t'])}."
        distress = {"level": overall.capitalize(), "note": note, "peak_t": peak[0]["t"] if peak and overall != "calm" else None, "peak_quote": peak[0]["text"] if peak and overall != "calm" else None}

    # ---- the form
    captured = []
    shown = {"category": None if category == "unclear" else category, "triage_tier": None if ex["triage_tier"] == "unknown" else ex["triage_tier"], **facts}
    for key, label in FIELD_LABELS.items():
        value = shown.get(key)
        if value is None:
            continue
        ev = ex["evidence"].get(key)
        captured.append({"label": label, "value": _show(key, value), "t": ev["t"] if ev and ev.get("line_id") else None, "line_id": ev["line_id"] if ev else None, "quote": ev["quote"] if ev and ev.get("line_id") else None})
    core = ["category", "location_text", "patients_count", "conscious", "breathing"]
    filled = sum(1 for k in core if shown.get(k) is not None)

    # ---- moments on the timeline
    markers: list[dict] = []
    seen_phrases: set[str] = set()
    for a in ex["alerts"]:
        phrase = a["phrase"].lower()
        if a["tier"] == "danger" and phrase not in seen_phrases and len(seen_phrases) < 3:
            seen_phrases.add(phrase)
            markers.append({"t": a["t"], "label": f"“{a['phrase']}”", "kind": "critical"})
    loc_ev = ex["evidence"].get("location_text")
    if loc_ev and loc_ev.get("line_id"):
        markers.append({"t": loc_ev["t"], "label": "Location captured", "kind": "fact"})
    for e in session.audio_events:
        if e["type"] in ("laughter", "coaching"):
            markers.append({"t": e["t"], "label": e["type"].capitalize(), "kind": "audio"})
    for h in session.flag_history[1:]:
        markers.append({"t": h["t"], "label": f"Flag: {FLAG_LABEL.get(h['flag'], h['flag'])}", "kind": "flag"})
    if outcome:
        markers.append({"t": outcome["t"], "label": {"dispatched": "Dispatched", "prank": "Prank confirmed", "redirected": "Redirected", "callback": "Callback"}[outcome["type"]], "kind": "decision"})
    if dropped and session.dropped_at is not None:
        markers.append({"t": session.dropped_at, "label": "Line dropped", "kind": "critical"})
    markers.sort(key=lambda m: m["t"])

    # ---- a short summary in plain words
    summary = ex.get("summary")
    if not summary:
        parts = []
        if category not in ("unclear",):
            parts.append(f"{_humanize(category)} call" + (f" at {location}" if location else "") + ".")
        elif caller_lines:
            parts.append("The caller did not say clearly what happened.")
        if facts["patients_count"]:
            parts.append(f"{facts['patients_count']} patient(s).")
        if ex["life_threat_reasons"]:
            parts.append("Reported: " + ", ".join(ex["life_threat_reasons"]) + ".")
        if ex["contradictions"]:
            parts.append(f"The caller's story changed {len(ex['contradictions'])} time(s).")
        summary = " ".join(parts) or "No details were captured on this call."
    summary = f"{summary.rstrip('.')}. {ending}."

    dispatched = bool(outcome and outcome["type"] == "dispatched")
    return {
        "call_id": session.call_id,
        "title": title_hint or (_humanize(category) if category != "unclear" else "Unclear call") + (f" · {location}" if location else ""),
        "duration_s": round(duration, 1),
        "language": language,
        "caller_phone": session.caller_phone,
        "ended_at": datetime.now().strftime("%d %b %Y, %I:%M %p").lstrip("0"),
        "dropped": dropped,
        "banner": {
            "flag": flag.get("flag", "EMERGENCY"),
            "ending": ending,
            "reasons": flag.get("reasons", [])[:5],
        },
        "triage": {
            "flag": flag.get("flag", "EMERGENCY"),
            "tier": None if ex["triage_tier"] == "unknown" else _humanize(ex["triage_tier"]),
            "score": flag.get("score", 0),
            "threshold": flag.get("threshold", session.threshold),
            "breakdown": flag.get("breakdown", []),
            "history": session.flag_history,
        },
        "distress": distress,
        "dispatch": {
            "dispatched": dispatched,
            "t": outcome["t"] if dispatched else None,
            "ambulance": (outcome.get("incident") or {}).get("ambulance", {}).get("id") if dispatched else None,
            "incident_id": (outcome.get("incident") or {}).get("incident_id") if dispatched else None,
            "location_t": loc_ev["t"] if loc_ev and loc_ev.get("line_id") else None,
            "core_filled": filled,
            "core_total": len(core),
        },
        "timeline": {"duration_s": round(duration, 1), "bands": bands, "markers": markers},
        "summary": summary,
        "summary_source": ex.get("source", "rules"),
        "captured": captured,
        "actions": session.actions,
        "transcript": [
            {"id": l["id"], "speaker": l["speaker"], "text": l["text"], "t": l["t"], "alerts": find_alerts(l["text"]) if l["speaker"] == "caller" else []}
            for l in session.lines
        ],
        "audio_tags": [{"kind": e["type"], "t": e["t"], "note": e.get("note")} for e in session.audio_events],
    }
