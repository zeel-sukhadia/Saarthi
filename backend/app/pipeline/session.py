"""One call, from the first word to the last.

A CallSession takes finished transcript lines and audio events, runs the extractor, the checklist and
the flag engine, and returns the events the call taker's screen needs. It sends an event only when
something actually changed, so the screen never flickers.

It does not know where the lines come from: scripted playback (demo mode) and live speech-to-text
(live mode) both feed it the same way.
"""

from __future__ import annotations

from typing import Any, Callable

from .checklist import ask_next, build_checklist
from .extractor import extract, find_alerts
from .flag import EMERGENCY, LINKED, NON_EMERGENCY, VERIFY, FlagState, Signals, decide_flag
from .llm_extractor import merge
from .speakers import realign, roles_settled

FORM_FACTS = [
    "location_text", "landmark", "house_number", "patients_count", "patient_age", "conscious", "breathing", "bleeding",
    "trapped", "fits", "pregnancy", "child", "vehicles", "time_of_incident", "callback_number",
]
# Facts worth quoting as reasons for an emergency, strongest first.
QUOTE_FACTS = ["patients_count", "conscious", "location_text"]
# What a follow-up call can add to an open incident: changes in the patient's condition, and how to say them.
LINK_FACT_LABELS = {
    "conscious": lambda v: "Patient is now conscious" if v else "Patient is now unconscious",
    "breathing": lambda v: {"none": "Patient is not breathing", "abnormal": "Breathing is abnormal", "normal": "Breathing is normal"}.get(v, f"Breathing: {v}"),
    "bleeding": lambda v: "Patient is bleeding" if v else "Bleeding has stopped",
    "trapped": lambda v: "Someone is trapped" if v else "No one is trapped",
    "fits": lambda v: "Patient is having fits",
    "patients_count": lambda v: f"Number of patients: {v}",
}

Event = dict[str, Any]


def full_location(facts: dict) -> str | None:
    """The address as one line for the crew: house number first when there is one, then the place and the landmark."""
    return ", ".join(str(p) for p in (facts.get("house_number"), facts["location_text"], facts["landmark"]) if p) or None


def _word_confidences(text: str, low_conf: list[dict]) -> list[dict]:
    """Per-word confidence for a scripted line: the marked phrases are low, the rest are high."""
    low_words: dict[str, float] = {}
    for item in low_conf:
        for w in item["text"].split():
            low_words[w.lower().strip(".,!?")] = item["conf"]
    words = []
    for w in text.split():
        key = w.lower().strip(".,!?")
        # A steady value between 0.88 and 0.99 for ordinary words, so it doesn't change between runs.
        ordinary = 0.88 + (sum(ord(c) for c in key) % 12) / 100
        words.append({"w": w, "conf": round(low_words.get(key, ordinary), 2)})
    return words


class CallSession:
    def __init__(
        self,
        call_id: str,
        caller_phone: str,
        history: dict,
        open_incident: dict | None,
        threshold: int = 5,
        extractor: Callable[..., dict] = extract,
        on_link_facts: Callable[[str, str, list[dict]], None] | None = None,
        on_dispatch: Callable[["CallSession"], dict] | None = None,
        on_prank: Callable[[str], str] | None = None,
    ) -> None:
        self.on_dispatch = on_dispatch
        self.on_prank = on_prank
        # Claude's latest answer, laid over the rules' answer on every evaluation (live console only).
        self.overlay: dict | None = None
        # What the call taker did, in order, and how the call ended.
        self.actions: list[dict] = []
        self.outcome: dict | None = None
        self.call_id = call_id
        self.caller_phone = caller_phone
        self.history = history
        self.open_incident = open_incident
        self.threshold = threshold
        self.extractor = extractor
        self.on_link_facts = on_link_facts

        self.lines: list[dict] = []
        self.audio_events: list[dict] = []
        self.now = 0.0
        self.speakers_settled = False  # true once the location has been asked and answered; labels are final from then on
        self._last_heard = 0.0  # when the last line ended; a long quiet after it is how a silent line is noticed
        self._stamp = 0.0  # the moment of the input being processed; used to time-stamp flag changes
        self.extraction: dict = extractor([], [], caller_phone)
        self.flag_state = FlagState()
        self.flag_history: list[dict] = []
        self.dropped_at: float | None = None

        # What the screen has been told so far, to send only changes.
        self._sent_form: dict[str, Any] = {}
        self._sent_alerts: set[tuple] = set()
        self._sent_checklist: list[dict] | None = None
        self._sent_ask: dict | None = {"key": "__none__"}
        self._sent_flag: dict | None = None
        self._sent_link: tuple | None = None
        self.checklist: list[dict] = []
        self.ask: dict | None = None
        self.flag: dict = {}

    # ------------------------------------------------------------------ inputs
    def start(self) -> list[Event]:
        return self._evaluate()

    def add_line(
        self, speaker: str, text: str, t: float, t_end: float | None = None, low_conf: list[dict] | None = None, turn: int | None = None,
        gap: float | None = None,
    ) -> list[Event]:
        """Adds one finished line. `turn` is given on a live call, where the speaker has to be worked out:
        the line is then labelled from everything known so far, and earlier lines may be corrected too.
        `gap` is the pause before the line, in seconds (None when it is not known)."""
        line = {"id": len(self.lines) + 1, "speaker": speaker, "text": text, "t": t, "low_conf": low_conf or []}
        relabelled: list[Event] = []
        if turn is not None:
            line["turn"] = turn
            line["gap"] = gap
        self.lines.append(line)
        if turn is not None:
            relabelled = self._realign(skip=line["id"])
            speaker = line["speaker"]
            self._settle_speakers()
        self._stamp = t
        self.now = max(self.now, t_end if t_end is not None else t)
        self._last_heard = self.now
        final: Event = {
            "type": "transcript.final",
            "id": line["id"],
            "speaker": speaker,
            "text": text,
            "t_start": t,
            "t_end": t_end if t_end is not None else t,
            "words": _word_confidences(text, line["low_conf"]),
            "alerts": find_alerts(text) if speaker == "caller" else [],
        }
        self.extraction = self._extract()
        return relabelled + [final] + self._evaluate()

    def _realign(self, skip: int | None = None) -> list[Event]:
        """Re-labels the automatically labelled lines from all the evidence so far (see speakers.py).
        Returns an event for each earlier line whose speaker changed."""
        events: list[Event] = []
        best = realign(self.lines)
        for line in self.lines:
            speaker = best.get(line["id"])
            if speaker is None or speaker == line["speaker"]:
                continue
            line["speaker"] = speaker
            if line["id"] != skip:
                events.append({"type": "transcript.relabel", "id": line["id"], "speaker": speaker, "alerts": find_alerts(line["text"]) if speaker == "caller" else []})
        return events

    def _settle_speakers(self) -> None:
        """Once the location has been asked and answered, every label is final: the lines so far, and
        each later line from the moment it is added (the user's rule; see speakers.roles_settled)."""
        if not self.speakers_settled and roles_settled(self.lines):
            self.speakers_settled = True
        if self.speakers_settled:
            for line in self.lines:
                if line.get("turn") is not None and "fixed" not in line:
                    line["fixed"] = line["speaker"]

    def add_audio_event(self, kind: str, t: float, note: str | None = None) -> list[Event]:
        event = {"type": kind, "t": t, "note": note}
        self.audio_events.append(event)
        self._stamp = t
        self.now = max(self.now, t)
        self.extraction = self._extract()
        return [{"type": "audio.event", "kind": kind, "t": t, "note": note}] + self._evaluate()

    def _extract(self) -> dict:
        base = self.extractor(self.lines, self.audio_events, self.caller_phone)
        return merge(base, self.overlay, self.lines)

    def set_overlay(self, overlay: dict | None) -> list[Event]:
        """Takes Claude's latest answer and re-evaluates the call with it.

        Claude also says who really spoke each line. Where that differs from the automatic label, the
        line is moved to the right speaker first, because facts are only read from the caller's lines.
        """
        events: list[Event] = []
        by_id = {l["id"]: l for l in self.lines}
        for item in (overlay or {}).get("speakers", []):
            line = by_id.get(item.get("line_id"))
            speaker = "ero" if item.get("speaker") == "call_taker" else "caller"
            if line is None:
                continue
            if line.get("turn") is not None:
                if "fixed" not in line:  # after the location exchange, labels no longer change
                    line["claude"] = speaker  # one more piece of evidence; the re-alignment below weighs it
            elif line["speaker"] != speaker:
                line["speaker"] = speaker
                events.append({"type": "transcript.relabel", "id": line["id"], "speaker": speaker, "alerts": find_alerts(line["text"]) if speaker == "caller" else []})
        events += self._realign()
        self._settle_speakers()
        self.overlay = overlay
        self.extraction = self._extract()
        return events + self._evaluate()

    # ------------------------------------------------------------------ the call taker's actions
    def ero_action(self, action: str, t: float, reason: str | None = None) -> list[Event]:
        """Records something the call taker did and applies it. Saarthi suggests; this is where the human decides."""
        self._stamp = t
        self.now = max(self.now, t)
        suggested = self.flag.get("suggested", self.flag.get("flag", EMERGENCY))
        entry = {"t": round(t, 1), "action": action, "saarthi_suggested": suggested, "reason": (reason or "").strip() or None, "override": False}
        state = self.flag_state

        if action == "dispatch":
            # Sending an ambulance when Saarthi suggested something else is an override, and is logged as one.
            entry["override"] = suggested in (NON_EMERGENCY, VERIFY)
            incident = self.on_dispatch(self) if self.on_dispatch else None
            self.outcome = {"type": "dispatched", "t": round(t, 1), "incident": incident, "brief": self.brief()}
            if state.locked != EMERGENCY and self.flag.get("flag") != EMERGENCY:
                state.locked, state.locked_reason, state.locked_t = EMERGENCY, "Dispatcher sent an ambulance", t
        elif action == "confirm_prank":
            until = self.on_prank(self.caller_phone) if self.on_prank else None
            self.outcome = {"type": "prank", "t": round(t, 1), "watchlist_until": until}
            state.locked, state.locked_reason, state.locked_t = VERIFY, "Dispatcher confirmed this call as a prank", t
        elif action == "confirm_downgrade":
            state.confirmed_downgrade = True
        elif action == "redirect":
            to = self.flag.get("redirect_to") or "104 health helpline"
            entry["override"] = suggested == EMERGENCY and self.flag.get("basis") == "danger"
            self.outcome = {"type": "redirected", "t": round(t, 1), "to": to}
        elif action == "callback":
            self.outcome = {"type": "callback", "t": round(t, 1)} if self.outcome is None else {**self.outcome, "callback_t": round(t, 1)}
        else:
            return []

        self.actions.append(entry)
        return self._evaluate() + [self.ero_event()]

    def ero_event(self) -> Event:
        return {"type": "ero.update", "actions": list(self.actions), "outcome": self.outcome}

    def brief(self) -> dict:
        """The one-screen hand-off for the dispatch officer, the ambulance crew and the doctor."""
        ex = self.extraction
        facts = ex["facts"]
        risks = [label for label, on in (
            ("Unconscious", facts["conscious"] is False),
            ("Not breathing" if facts["breathing"] == "none" else "Breathing abnormal", facts["breathing"] in ("none", "abnormal")),
            ("Bleeding", facts["bleeding"] is True),
            ("Trapped", facts["trapped"] is True),
            ("Fits", facts["fits"] is True),
            ("Pregnant", facts["pregnancy"] is True),
            ("Child", facts["child"] is True),
        ) if on]
        return {
            "category": ex["category"],
            "triage_tier": ex["triage_tier"],
            "location": full_location(facts),
            "patients_count": facts["patients_count"],
            "risks": risks,
            # Location, patients and the risks have their own rows above; this is everything else that is known.
            "known": [
                {"label": i["label"], "value": i["value"]}
                for i in self.checklist
                if i["status"] == "known" and i["key"] not in ("callback_number", "location", "house_number", "what", "patients_count", "conscious", "breathing", "bleeding", "trapped", "fits")
            ],
            "check_on_scene": [i["label"] for i in self.checklist if i["status"] != "known"],
            "critical_words": list(dict.fromkeys(a["phrase"].lower() for a in ex["alerts"] if a["tier"] == "danger")),
            "summary": ex.get("summary"),
            "callback_number": facts["callback_number"],
        }

    def tick(self, t: float) -> list[Event]:
        """Time passing with nothing said: this is what lets a silent or vague call be noticed."""
        self._stamp = t
        self.now = max(self.now, t)
        return self._evaluate()

    def drop(self, t: float) -> list[Event]:
        """The line dropped. Keep everything captured so the call taker can call back or dispatch anyway."""
        self.now = max(self.now, t)
        self.dropped_at = t
        return [{"type": "call.dropped", "t": t, "captured_summary": self.summary()}]

    # ------------------------------------------------------------------ the pipeline
    def signals(self) -> Signals:
        ex = self.extraction
        facts = ex["facts"]
        quotes = []
        for key in QUOTE_FACTS:
            ev = ex["evidence"].get(key)
            if ev and ev.get("line_id") and not any(q["text"] == f"“{ev['quote']}”" for q in quotes):
                quotes.append({"text": f"“{ev['quote']}”", "t": ev["t"]})
        laughter = next((e["t"] for e in self.audio_events if e["type"] in ("laughter", "coaching")), None)
        return Signals(
            danger_hits=[a for a in ex["alerts"] if a["tier"] == "danger"],
            incident_hits=[a for a in ex["alerts"] if a["tier"] == "incident"],
            life_threat=ex["life_threat"],
            life_threat_reasons=ex["life_threat_reasons"],
            category=ex["category"],
            non_emergency_intent=ex["non_emergency_intent"],
            redirect_to=ex["redirect_to"],
            is_follow_up=ex["is_follow_up"],
            contradictions=ex["contradictions"],
            vulnerability_signs=ex["vulnerability_signs"],
            facts_filled=sum(1 for k, v in facts.items() if v is not None and k != "callback_number"),
            caller_spoke=any(l["speaker"] == "caller" for l in self.lines),
            anyone_spoke=bool(self.lines),
            quiet_seconds=self.now - self._last_heard,
            call_seconds=self.now,
            laughter_t=laughter,
            prior_pranks=int(self.history.get("prank_count", 0)),
            open_incident=self.open_incident,
            evidence_quotes=quotes,
        )

    def _evaluate(self) -> list[Event]:
        ex = self.extraction
        events: list[Event] = []

        # Alert words, each announced once.
        for a in ex["alerts"]:
            key = (a["line_id"], a["phrase"].lower())
            if key not in self._sent_alerts:
                self._sent_alerts.add(key)
                # On a follow-up, "accident" is the caller naming their earlier call, not a new incident.
                if a["tier"] == "incident" and ex["is_follow_up"]:
                    continue
                events.append({"type": "alert.critical", "phrase": a["phrase"], "tier": a["tier"], "t": a["t"], "line_id": a["line_id"]})

        # The dispatch form, one event per field that changed.
        classification = "enquiry" if ex["non_emergency_intent"] or ex["is_follow_up"] else "distress"
        fields: dict[str, Any] = {
            "category": None if ex["category"] == "unclear" else ex["category"],
            "triage_tier": None if ex["triage_tier"] == "unknown" else ex["triage_tier"],
            "call_classification": classification if any(l["speaker"] == "caller" for l in self.lines) else None,
        }
        fields.update({k: ex["facts"].get(k) for k in FORM_FACTS})
        for name, value in fields.items():
            if self._sent_form.get(name) != value:
                self._sent_form[name] = value
                ev = ex["evidence"].get(name)
                events.append({
                    "type": "form.update",
                    "field": name,
                    "value": value,
                    "evidence": {"quote": ev["quote"], "t": ev["t"], "line_id": ev["line_id"]} if ev else None,
                    "confidence": ev["confidence"] if ev else None,
                })

        # The checklist and the next question.
        self.checklist = build_checklist(ex)
        if self.checklist != self._sent_checklist:
            self._sent_checklist = self.checklist
            events.append({"type": "checklist.update", "items": self.checklist})

        # The flag.
        self.flag = decide_flag(self.signals(), self.flag_state, self.threshold)
        if not self.flag_history or self.flag_history[-1]["flag"] != self.flag["flag"]:
            first_reason = self.flag["reasons"][0]["text"] if self.flag["reasons"] else ""
            self.flag_history.append({"t": round(self._stamp, 1), "flag": self.flag["flag"], "reason": first_reason})
        if self.flag != self._sent_flag:
            self._sent_flag = self.flag
            events.append({"type": "flag.update", **self.flag, "history": list(self.flag_history)})

        # Ask next: nothing to ask on a call that isn't about a patient.
        resolved = self.outcome is not None and self.outcome["type"] in ("prank", "redirected")
        self.ask = ask_next(ex, self.checklist, self.lines) if self.flag["flag"] in (EMERGENCY, VERIFY) and not resolved else None
        if self.ask != self._sent_ask:
            self._sent_ask = self.ask
            events.append({"type": "asknext.update", **(self.ask or {"key": None, "label": None, "question_hi": None, "question_en": None})})

        # A follow-up: attach it to the open incident and pass on anything new the caller said.
        if self.flag["flag"] == LINKED and self.open_incident:
            new_facts = [
                {"field": k, "value": ex["facts"][k], "label": LINK_FACT_LABELS[k](ex["facts"][k]), "quote": ev["quote"], "t": ev["t"]}
                for k, ev in ex["evidence"].items()
                if ev.get("line_id") and k in LINK_FACT_LABELS and ex["facts"].get(k) is not None
            ]
            signature = (self.open_incident["incident_id"], tuple((f["field"], str(f["value"])) for f in new_facts))
            if signature != self._sent_link:
                self._sent_link = signature
                if self.on_link_facts:
                    self.on_link_facts(self.open_incident["incident_id"], self.call_id, new_facts)
                inc = self.open_incident
                events.append({
                    "type": "link.update",
                    "incident_id": inc["incident_id"],
                    "opened_at": inc["opened_at"],
                    "summary": inc["summary"],
                    "location": inc["location"],
                    "ambulance": inc["ambulance"],
                    "new_facts": new_facts,
                })
        return events

    # ------------------------------------------------------------------ read-outs
    def summary(self) -> dict:
        """What is known so far, in a few lines. Used when the call drops and for the hand-off."""
        ex = self.extraction
        facts = ex["facts"]
        return {
            "flag": self.flag.get("flag", EMERGENCY),
            "category": ex["category"],
            "triage_tier": ex["triage_tier"],
            "location": full_location(facts),
            "patients_count": facts["patients_count"],
            "critical_words": list(dict.fromkeys(a["phrase"].lower() for a in ex["alerts"] if a["tier"] == "danger")),
            "callback_number": facts["callback_number"],
            "missing": [i["label"] for i in self.checklist if i["status"] == "missing"],
        }
