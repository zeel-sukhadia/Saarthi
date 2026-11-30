"""Records the pipeline reads and writes: scripted demo calls, caller history and open incidents.

Everything lives in memory and is seeded from the JSON files in app/data. That is enough for a
prototype that runs in one container; a real centre would back this with its own call-centre database.
"""

from __future__ import annotations

import copy
import json
import random
from datetime import datetime, timedelta
from pathlib import Path

DATA_DIR = Path(__file__).parent / "data"


def _mask(phone: str) -> str:
    """+919800000101 -> +91 98000 00101, the way a number is shown on screen.

    Numbers are shown in full (the user's choice): every number in this prototype is made up.
    """
    digits = phone.replace("+91", "")
    return f"+91 {digits[:5]} {digits[5:]}" if len(digits) == 10 else phone


def random_phone() -> str:
    """A made-up Indian mobile number for a live call. A real centre gets the number from the phone line."""
    return "+91" + random.choice("6789") + "".join(random.choice("0123456789") for _ in range(9))


class Store:
    def __init__(self) -> None:
        self.scripts: dict[str, dict] = {}
        for path in sorted((DATA_DIR / "scripts").glob("*.json")):
            script = json.loads(path.read_text(encoding="utf-8"))
            self.scripts[script["call_id"]] = script
        history = json.loads((DATA_DIR / "caller_history.json").read_text(encoding="utf-8"))
        self.history: dict[str, dict] = {k: v for k, v in history.items() if not k.startswith("_")}
        self.incidents: dict[str, dict] = {}
        self._seed()

    def _seed(self) -> None:
        # The road accident from demo call A, already dispatched, so the follow-up call (E) has
        # something to link to even when it is the first call someone plays.
        self.incidents["108-4821"] = {
            "incident_id": "108-4821",
            "opened_at": "9:42 pm",
            "status": "dispatched",
            "category": "road_traffic_injury",
            "triage_tier": "life_threatening",
            "caller_phone": "+919800000101",
            "location": "under MG Road flyover, opp. Shiv Mandir",
            "summary": "Bike and car collision. 2 patients, 1 unconscious with slow breathing.",
            "ambulance": {"id": "KA-01-G-1234", "status": "en_route", "eta_min": 4},
            "linked_calls": [],
            "added_facts": [],
        }

    # --- demo calls
    def demo_calls(self) -> list[dict]:
        order = sorted(self.scripts.values(), key=lambda s: s["letter"])
        return [
            {
                "call_id": s["call_id"],
                "letter": s["letter"],
                "title": s["title"],
                "story": s["story"],
                "language": s["language"],
                "expected_flag": s["expected_flag"],
                "duration_s": script_end(s),
                "caller_phone": _mask(s["caller_phone"]),
            }
            for s in order
        ]

    # --- caller history
    def history_for(self, phone: str) -> dict:
        return copy.deepcopy(self.history.get(phone, {"prank_count": 0, "last_calls": [], "watchlist_until": None}))

    # --- incidents
    def open_incident_for(self, phone: str) -> dict | None:
        for incident in self.incidents.values():
            if incident["caller_phone"] == phone and incident["status"] in ("open", "dispatched"):
                return incident
        return None

    def create_incident(self, call_id: str, caller_phone: str, brief: dict) -> dict:
        """Opens an incident when the call taker dispatches, and assigns the next free ambulance (simulated)."""
        self._counter = getattr(self, "_counter", 4821) + 1
        incident_id = f"108-{self._counter}"
        ambulances = ["KA-01-G-2207", "KA-01-G-3145", "KA-01-G-1876", "KA-01-G-4410"]
        incident = {
            "incident_id": incident_id,
            "opened_at": datetime.now().strftime("%I:%M %p").lstrip("0").lower(),
            "status": "dispatched",
            "category": brief["category"],
            "triage_tier": brief["triage_tier"],
            "caller_phone": caller_phone,
            "location": brief["location"] or "Location not known",
            "summary": brief.get("summary") or f"{brief['category'].replace('_', ' ').capitalize()}. {brief['patients_count'] or 'Unknown number of'} patient(s).",
            "ambulance": {"id": ambulances[self._counter % len(ambulances)], "status": "en_route", "eta_min": 8},
            "linked_calls": [call_id],
            "added_facts": [],
        }
        self.incidents[incident_id] = incident
        return {**incident, "caller_phone": _mask(caller_phone)}

    def watchlist(self, phone: str) -> str:
        """Puts a number on the 24-hour watchlist after a confirmed prank. Never a permanent block."""
        record = self.history.setdefault(phone, {"prank_count": 0, "last_calls": [], "watchlist_until": None})
        until = datetime.now() + timedelta(hours=24)
        record["prank_count"] += 1
        record["last_calls"].insert(0, f"{datetime.now():%Y-%m-%d} prank (confirmed)")
        record["watchlist_until"] = until.isoformat(timespec="minutes")
        return until.strftime("%d %b, %I:%M %p")

    def add_facts(self, incident_id: str, call_id: str, facts: list[dict]) -> None:
        incident = self.incidents.get(incident_id)
        if not incident:
            return
        if call_id not in incident["linked_calls"]:
            incident["linked_calls"].append(call_id)
        known = {(f["field"], f["value"]) for f in incident["added_facts"]}
        incident["added_facts"].extend(f for f in facts if (f["field"], f["value"]) not in known)


def script_end(script: dict) -> float:
    """When a scripted call finishes, in seconds."""
    if script.get("drop_at") is not None:
        return float(script["drop_at"])
    if script.get("end_at") is not None:
        return float(script["end_at"])
    last = script["lines"][-1]
    return float(last["t"]) + 0.3 * len(last["text"].split()) + 3


mask_phone = _mask
