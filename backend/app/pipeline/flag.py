"""The flag engine: decides which of the four flags a call shows, and why.

  EMERGENCY      any danger signal, a serious incident, or not sure yet (the default)
  NON_EMERGENCY  clear other intent and no danger signals
  VERIFY         suspicion score at the threshold or above, or a silent line
  LINKED         a follow-up about an incident that is already open

It is a pure function of the signals and the previous state, so every rule can be unit-tested.
The safety rules (project spec, section 9.3) are enforced here and nowhere else:

  * A danger signal always wins, even when the number has a prank history.
  * The flag moves up to EMERGENCY on its own, but an emergency that rests on a danger signal (or
    that the call taker set) never moves down on its own; the call taker has to confirm (decision D31).
  * History alone cannot reach the threshold: its points are capped.
  * Signs that the caller is vulnerable lower suspicion.
  * Saarthi never says "fake". It shows the dispatcher what doesn't add up and carries on suggesting the
    usual questions; it never tells them to quiz the caller. If still unsure, dispatch.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any

EMERGENCY, NON_EMERGENCY, VERIFY, LINKED = "EMERGENCY", "NON_EMERGENCY", "VERIFY", "LINKED"

POINTS = {"contradiction": 2, "vague": 2, "laughter": 3, "prank_each": 1, "prank_cap": 3, "vulnerable": -2}
VAGUE_AFTER_S = 30
SILENT_AFTER_S = 10


@dataclass
class Signals:
    """Everything the flag engine looks at, gathered from the extractor, the audio events and the records."""

    danger_hits: list[dict] = field(default_factory=list)       # [{phrase, t}]
    incident_hits: list[dict] = field(default_factory=list)     # [{phrase, t}]
    life_threat: bool = False
    life_threat_reasons: list[str] = field(default_factory=list)
    category: str = "unclear"
    non_emergency_intent: bool = False
    redirect_to: str | None = None
    is_follow_up: bool = False
    contradictions: list[dict] = field(default_factory=list)    # [{text, t}]
    vulnerability_signs: list[dict] = field(default_factory=list)
    facts_filled: int = 0
    caller_spoke: bool = False
    anyone_spoke: bool = False      # the dispatcher has at least answered the call
    quiet_seconds: float = 0.0      # how long it has been since anyone last spoke
    call_seconds: float = 0.0
    laughter_t: float | None = None
    prior_pranks: int = 0
    open_incident: dict | None = None
    evidence_quotes: list[dict] = field(default_factory=list)   # [{text, t}] the strongest facts, for the reasons list

    @property
    def vague(self) -> bool:
        return self.caller_spoke and self.call_seconds > VAGUE_AFTER_S and self.facts_filled == 0

    @property
    def silent(self) -> bool:
        # The dispatcher answered, and then nothing came back. A call nobody has spoken on yet is not
        # a silent line: it has only just connected.
        return self.anyone_spoke and not self.caller_spoke and self.quiet_seconds > SILENT_AFTER_S

    @property
    def danger(self) -> bool:
        return bool(self.danger_hits) or self.life_threat


@dataclass
class FlagState:
    """What the engine remembers between decisions."""

    flag: str = EMERGENCY
    basis: str = "default"              # why it is red: "default", "danger" or "ero"
    confirmed_downgrade: bool = False   # the call taker agreed to step down from a danger-based red
    locked: str | None = None           # a flag the call taker set by hand; Saarthi keeps suggesting but doesn't change it
    locked_reason: str | None = None    # why the call taker set it, shown as the first reason
    locked_t: float | None = None


def suspicion_score(s: Signals) -> tuple[int, list[dict]]:
    """The score and how it adds up. Never below zero."""
    parts: list[dict] = []
    if s.contradictions:
        parts.append({"label": f"{len(s.contradictions)} contradiction(s)", "points": POINTS["contradiction"] * len(s.contradictions)})
    if s.vague:
        parts.append({"label": f"No specific details after {VAGUE_AFTER_S}s", "points": POINTS["vague"]})
    if s.laughter_t is not None:
        parts.append({"label": "Laughter or coaching in the background", "points": POINTS["laughter"]})
    if s.prior_pranks:
        parts.append({"label": f"{s.prior_pranks} earlier prank call(s), capped", "points": min(s.prior_pranks * POINTS["prank_each"], POINTS["prank_cap"])})
    if s.vulnerability_signs:
        parts.append({"label": "Vulnerable caller (lowers suspicion)", "points": POINTS["vulnerable"]})
    return max(sum(p["points"] for p in parts), 0), parts


def _suggest(s: Signals, threshold: int) -> tuple[str, str, list[dict]]:
    """What the rules alone say, ignoring history: (flag, basis, reasons). Checked in order, safety first."""
    score, _ = suspicion_score(s)
    reasons: list[dict] = []

    # 0. A follow-up about an open incident, with no new danger.
    if s.open_incident and s.is_follow_up and not s.danger:
        inc = s.open_incident
        reasons.append({"text": f"Follow-up on open incident #{inc['incident_id']}", "t": None})
        return LINKED, "linked", reasons

    # 1. Any danger signal. This always wins, even with a prank history.
    if s.danger:
        if s.danger_hits:
            phrases = list(dict.fromkeys(h["phrase"].lower() for h in s.danger_hits))
            reasons.append({"text": "Critical words: " + ", ".join(f"“{p}”" for p in phrases[:4]), "t": s.danger_hits[0]["t"]})
        if s.life_threat_reasons:
            reasons.append({"text": "Life-threatening signs: " + ", ".join(s.life_threat_reasons), "t": None})
        reasons.extend(s.evidence_quotes[:2])
        if s.vulnerability_signs:
            reasons.append({"text": s.vulnerability_signs[0]["text"] + ": suspicion lowered", "t": s.vulnerability_signs[0]["t"]})
        if s.prior_pranks:
            reasons.append({"text": f"Number has {s.prior_pranks} earlier prank call(s). Dispatch anyway", "t": None})
        return EMERGENCY, "danger", reasons

    # 2. Clear non-emergency intent and no danger.
    if s.non_emergency_intent:
        reasons.append({"text": f"Caller intent: {s.category.replace('_', ' ')}", "t": None})
        reasons.append({"text": "No danger words heard", "t": None})
        if s.redirect_to:
            reasons.append({"text": f"Suggested: transfer to the {s.redirect_to}", "t": None})
        return NON_EMERGENCY, "intent", reasons

    # 3. A silent line, or enough doubt to show the dispatcher.
    if s.silent or score >= threshold:
        reasons.extend(s.contradictions)
        if s.laughter_t is not None:
            reasons.append({"text": "Laughter heard in the background", "t": s.laughter_t})
        if s.vague:
            reasons.append({"text": f"No specific details after {VAGUE_AFTER_S}s", "t": None})
        if s.prior_pranks:
            reasons.append({"text": f"Number has {s.prior_pranks} earlier prank call(s)", "t": None})
        if s.silent:
            reasons.append({"text": "Silent line. Call back", "t": None})
        reasons.append({"text": "If still unclear, dispatch anyway", "t": None})
        return VERIFY, "doubt", reasons

    # 4. Not sure yet: treat as an emergency.
    if s.incident_hits:
        words = list(dict.fromkeys(h["phrase"].lower() for h in s.incident_hits))
        reasons.append({"text": "Serious incident reported: " + ", ".join(f"“{w}”" for w in words[:3]), "t": s.incident_hits[0]["t"]})
    else:
        reasons.append({"text": "Not enough information yet. Treated as an emergency by default", "t": None})
    if s.vulnerability_signs:
        reasons.append({"text": s.vulnerability_signs[0]["text"] + ": suspicion lowered", "t": s.vulnerability_signs[0]["t"]})
    return EMERGENCY, "default", reasons


def decide_flag(s: Signals, state: FlagState, threshold: int = 5) -> dict[str, Any]:
    """Applies the rules and the no-step-down rule. Updates `state` and returns what the screen shows."""
    score, breakdown = suspicion_score(s)
    suggested, basis, reasons = _suggest(s, threshold)
    pending: str | None = None

    if state.locked:
        # The call taker chose this flag. A new danger signal still overrides it; nothing else does.
        if suggested == EMERGENCY and basis == "danger" and state.locked != EMERGENCY:
            state.locked = None
            flag = EMERGENCY
        else:
            flag = state.locked
            if suggested != flag:
                pending = suggested
            basis = "ero"
            reasons.insert(0, {"text": state.locked_reason or "Set by the dispatcher", "t": state.locked_t})
    elif state.flag == EMERGENCY and state.basis in ("danger", "ero") and suggested in (NON_EMERGENCY, VERIFY) and not state.confirmed_downgrade:
        # Red for a real reason never steps down on its own.
        flag, pending, basis = EMERGENCY, suggested, state.basis
        reasons.insert(0, {"text": f"Saarthi suggests {suggested.replace('_', '-').title()}, but this call was an emergency. Confirm to step down", "t": None})
    else:
        flag = suggested

    state.flag, state.basis = flag, basis
    return {
        "flag": flag,
        "basis": basis,
        "reasons": reasons,
        "score": score,
        "threshold": threshold,
        "breakdown": breakdown,
        "pending_suggestion": pending,
        "redirect_to": s.redirect_to if flag == NON_EMERGENCY or pending == NON_EMERGENCY else None,
        "suggested": suggested,
    }
