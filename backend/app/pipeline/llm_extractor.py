"""Claude extractor: reads the transcript so far and returns the same structured picture as the rules do.

Used in the live console when ANTHROPIC_API_KEY is set. The rule-based extractor still runs first on
every line, because it is instant and its danger-word list is the safety net; Claude's answer is then
laid over it (see `merge`). If Claude is slow, unavailable, declines or returns something unusable,
the console simply keeps the rules' answer.

Safety choices in `merge`:
  * A life threat found by EITHER the rules or Claude counts. Claude can add danger, never remove it.
  * Alert words stay with the rules, so they appear the instant they are said.
"""

from __future__ import annotations

import json
from typing import Any

import anthropic

CATEGORIES = [
    "obstetric", "newborn", "child", "road_traffic_injury", "other_trauma", "burns", "cardiovascular", "poisoning",
    "hanging_drowning", "snake_bite", "heat_stroke", "other_medical", "info_query", "complaint", "wrong_number",
    "follow_up", "unclear",
]
FACT_KEYS = [
    "caller_name", "location_text", "landmark", "house_number", "patients_count", "patient_age", "conscious", "breathing", "bleeding",
    "trapped", "fits", "pregnancy", "child", "vehicles", "time_of_incident",
]


def _nullable(schema: dict) -> dict:
    return {"anyOf": [schema, {"type": "null"}]}


_STR, _BOOL, _INT = {"type": "string"}, {"type": "boolean"}, {"type": "integer"}

SCHEMA: dict[str, Any] = {
    "type": "object",
    "additionalProperties": False,
    "required": [
        "category", "life_threat", "life_threat_reasons", "facts", "at_home", "unknown", "non_emergency_intent", "redirect_to",
        "is_follow_up", "contradictions", "vulnerability_signs", "evidence", "summary", "speakers",
    ],
    "properties": {
        "speakers": {
            "type": "array",
            "items": {
                "type": "object",
                "additionalProperties": False,
                "required": ["line_id", "speaker"],
                "properties": {"line_id": _INT, "speaker": {"type": "string", "enum": ["caller", "call_taker"]}},
            },
        },
        "category": {"type": "string", "enum": CATEGORIES},
        "life_threat": _BOOL,
        "life_threat_reasons": {"type": "array", "items": _STR},
        "facts": {
            "type": "object",
            "additionalProperties": False,
            "required": FACT_KEYS,
            "properties": {
                "caller_name": _nullable(_STR),
                "location_text": _nullable(_STR),
                "landmark": _nullable(_STR),
                "house_number": _nullable(_STR),
                "patients_count": _nullable(_INT),
                "patient_age": _nullable(_STR),
                "conscious": _nullable(_BOOL),
                "breathing": _nullable({"type": "string", "enum": ["normal", "abnormal", "none"]}),
                "bleeding": _nullable(_BOOL),
                "trapped": _nullable(_BOOL),
                "fits": _nullable(_BOOL),
                "pregnancy": _nullable(_BOOL),
                "child": _nullable(_BOOL),
                "vehicles": _nullable(_STR),
                "time_of_incident": _nullable(_STR),
            },
        },
        # Where the patient is. A plain choice, not a nullable field: the API allows at most 16 nullable
        # fields in one schema, and the facts above already use 15.
        "at_home": {"type": "string", "enum": ["home", "outside", "unclear"]},
        "unknown": {"type": "array", "items": {"type": "string", "enum": ["location", "house_number", "patients_count", "conscious", "breathing", "bleeding", "trapped"]}},
        "non_emergency_intent": _BOOL,
        "redirect_to": _nullable({"type": "string", "enum": ["104 health helpline", "100 police", "municipal helpline"]}),
        "is_follow_up": _BOOL,
        "contradictions": {"type": "array", "items": _STR},
        "vulnerability_signs": {"type": "array", "items": _STR},
        "evidence": {
            "type": "array",
            "items": {
                "type": "object",
                "additionalProperties": False,
                "required": ["field", "line_id", "quote"],
                "properties": {"field": {"type": "string", "enum": FACT_KEYS + ["category"]}, "line_id": _INT, "quote": _STR},
            },
        },
        "summary": _STR,
    },
}

SYSTEM = """You are the extraction step inside Saarthi, a silent copilot for call takers on India's 108 ambulance line. \
You never speak to the caller. You read the transcript of a live call and return structured facts for the dispatch form. \
A person's life may depend on the form being right, so report only what the caller actually said.

The transcript is numbered. Each line is marked CALLER or CALL TAKER. Callers speak Hindi, English, Hinglish, Telugu, \
Tamil, Kannada or Bengali, often mixed, in Roman or native script, and the speech-to-text makes mistakes.

Who is speaking:
- Both voices come through one microphone, so the CALLER / CALL TAKER labels were guessed automatically and some are wrong.
- First decide who really said each line, and return that in `speakers` for EVERY line (line number and "caller" or "call_taker").
- The call taker answers the phone, so the first line is theirs. The call taker greets, asks questions, reassures and gives \
instructions. The caller describes what happened, pleads for help, gives the place and answers the questions.
- Use your corrected speakers, not the given labels, for everything below.

How to fill the fields:
- Take facts from CALLER lines only. A CALL TAKER question ("Kya koi behosh hai?") is not a fact; the caller's answer is.
- Count what is said indirectly. "woh hil nahi raha" or "utth nahi rahi" means conscious is false. "saans dheere" means breathing is abnormal.
- Use null for anything the caller has not said. Never guess a location, a count or an age.
- Write field values in short plain English ("under MG Road flyover", "opp. Shiv Mandir"). Keep place names as spoken.
- location_text is the main place. landmark is a second, nearby reference the caller gives.
- patients_count is the number of people who need help, only when the caller gives it or names one person ("mummy gir gayi").
- life_threat is true for: unconscious, not breathing or breathing abnormally, heavy bleeding, fits, chest pain, \
labour with bleeding, poisoning, snake bite, drowning. List the reasons in life_threat_reasons.
- unknown lists what the call taker asked and the caller answered with "pata nahi" or similar.
- non_emergency_intent is true only when the caller clearly wants something else (information, a complaint, a wrong number) \
and describes no danger. Set redirect_to then.
- is_follow_up is true when the caller is asking about an ambulance or a call they already made.
- contradictions: only when the caller takes back an earlier fact and gives a different one \
("Sector 5... nahi nahi, station ke paas"). Adding detail is not a contradiction. One short English sentence each.
- vulnerability_signs: signs that the caller is a child, elderly, crying, confused or in great distress. These make a caller \
more believable, not less.
- evidence: for every field you fill, and for category, give the line number and the caller's exact words from that line.
- summary: one or two plain English sentences a crew could read in five seconds.

The house number, when the patient is at home:
- An ambulance sent to a home needs the house number to find the door. A road or a public place does not have one. \
So first work out where the patient is, and return it in at_home as "home", "outside" or "unclear".
- at_home is "home" when the caller says the patient is inside a home: fell at home, collapsed in the bathroom, kitchen or \
bedroom, on the stairs of the house, "ghar pe", "ghar mein", "ghar ke andar", in the flat, in their room. A relative's or \
neighbour's house counts too.
- at_home is "outside" when the patient is outside or in a public place: on the road, a highway, a market, a field, a shop, \
a school, a station, a workplace, or anywhere described only by a landmark. A road accident is always "outside", even when it \
happened "ghar ke paas" or "ghar ke saamne" (near or in front of a house is still outside).
- at_home is "unclear" while the caller has not yet said where the patient is. Do not guess it from the kind of emergency.
- house_number is the house, flat, door, plot or quarter number, with the floor or block if given, in the caller's words \
("House 42", "Flat 3B, 2nd floor", "Makaan no. 12/4"). Fill it only when the caller has actually said it. A street, colony \
or landmark is not a house number.
- When at_home is "home" and the caller has not given the house number, leave house_number null. Saarthi then suggests to \
the call taker that the house number be asked, unless the call taker is already asking for it. Never invent one to fill the gap.
- When at_home is "outside" or "unclear", leave house_number null unless the caller gives one unprompted. It will not be asked for.
- If the call taker asked for the house number and the caller said they don't know it, add "house_number" to unknown.

Never judge whether the call is fake. That is not your job, and the call taker decides."""


class ClaudeExtractor:
    def __init__(self, api_key: str, model: str = "claude-opus-5-5") -> None:
        self.model = model
        self.client = anthropic.AsyncAnthropic(api_key=api_key, timeout=25.0, max_retries=1)
        self.last_error: str | None = None

    async def extract(self, lines: list[dict]) -> dict | None:
        """Asks Claude for the structured picture. Returns None (and sets last_error) when it can't be used."""
        self.last_error = None
        transcript = "\n".join(
            f"[{l['id']}] {int(l['t']) // 60}:{int(l['t']) % 60:02d} {'CALLER' if l['speaker'] == 'caller' else 'CALL TAKER'}: {l['text']}" for l in lines
        )
        try:
            response = await self.client.beta.messages.create(
                model=self.model,
                max_tokens=8000,
                system=SYSTEM,
                messages=[{"role": "user", "content": f"Transcript so far:\n\n{transcript}"}],
                # The call is still in progress, so favour a quick answer over deep deliberation.
                output_config={"effort": "low", "format": {"type": "json_schema", "schema": SCHEMA}},
                # If a safety classifier declines the request, let the API retry it on a fallback model.
                betas=["server-side-fallback-2026-07-01"],
                fallbacks="default",
            )
        except anthropic.AuthenticationError:
            self.last_error = "Anthropic rejected the API key. Check ANTHROPIC_API_KEY in your .env file."
            return None
        except anthropic.RateLimitError:
            self.last_error = "Claude's rate limit was reached. Using the built-in rules for now."
            return None
        except anthropic.APIStatusError as exc:
            self.last_error = f"Claude returned an error ({exc.status_code}). Using the built-in rules for now."
            return None
        except anthropic.APIConnectionError:
            self.last_error = "Could not reach Claude. Using the built-in rules for now."
            return None

        if response.stop_reason == "refusal":
            self.last_error = "Claude declined this transcript. Using the built-in rules for now."
            return None
        text = next((block.text for block in response.content if block.type == "text"), None)
        if not text:
            self.last_error = "Claude returned no answer. Using the built-in rules for now."
            return None
        try:
            return json.loads(text)
        except json.JSONDecodeError:
            self.last_error = "Claude's answer could not be read. Using the built-in rules for now."
            return None


def merge(base: dict, overlay: dict | None, lines: list[dict]) -> dict:
    """Lays Claude's answer over the rules' answer. `base` is the rules' extraction for the same lines."""
    if not overlay:
        return base
    by_id = {l["id"]: l for l in lines}
    latest_t = lines[-1]["t"] if lines else 0
    out = {**base, "facts": dict(base["facts"]), "evidence": dict(base["evidence"]), "source": "claude"}

    for key, value in overlay.get("facts", {}).items():
        if value is not None:
            out["facts"][key] = value
    for ev in overlay.get("evidence", []):
        line = by_id.get(ev["line_id"])
        if line is None or line["speaker"] != "caller":
            continue  # evidence must point at something the caller really said
        target = out["evidence"] if ev["field"] == "category" or out["facts"].get(ev["field"]) is not None else None
        if target is not None:
            target[ev["field"]] = {"quote": ev["quote"], "t": line["t"], "line_id": line["id"], "confidence": 0.9}

    if overlay.get("category") and overlay["category"] != "unclear":
        out["category"] = overlay["category"]
    # Whether the patient is at home decides if the house number is asked for. Claude reads the whole
    # sentence ("ghar ke saamne road pe" is not at home), so its answer is used when it gives one.
    if overlay.get("at_home") in ("home", "outside"):
        out["at_home"] = overlay["at_home"] == "home"
    out["is_follow_up"] = base["is_follow_up"] or bool(overlay.get("is_follow_up"))
    if out["is_follow_up"]:
        out["category"] = "follow_up"

    # Danger can be added by Claude but never taken away.
    reasons = list(dict.fromkeys(base["life_threat_reasons"] + list(overlay.get("life_threat_reasons", []))))
    out["life_threat"] = base["life_threat"] or bool(overlay.get("life_threat"))
    out["life_threat_reasons"] = reasons if out["life_threat"] else []

    out["non_emergency_intent"] = bool(overlay.get("non_emergency_intent")) and not out["life_threat"]
    out["redirect_to"] = overlay.get("redirect_to") or base["redirect_to"] if out["non_emergency_intent"] else None

    # Contradictions add suspicion points, so count them once: the rules' own (tied to exact lines)
    # when they found any, otherwise Claude's, capped at three.
    out["contradictions"] = base["contradictions"] or [{"text": c, "t": latest_t} for c in overlay.get("contradictions", [])[:3]]
    known_signs = {v["text"] for v in base["vulnerability_signs"]}
    out["vulnerability_signs"] = base["vulnerability_signs"] + [
        {"text": v[:1].upper() + v[1:], "t": latest_t} for v in overlay.get("vulnerability_signs", []) if v and v not in known_signs
    ]
    out["unknown"] = {**{k: latest_t for k in overlay.get("unknown", []) if out["facts"].get("location_text" if k == "location" else k) is None}, **base["unknown"]}

    if out["life_threat"]:
        out["triage_tier"] = "life_threatening"
    elif out["non_emergency_intent"]:
        out["triage_tier"] = "non_emergency"
    elif out["category"] not in ("unclear", "follow_up"):
        out["triage_tier"] = "urgent"
    else:
        out["triage_tier"] = "unknown"
    out["summary"] = overlay.get("summary")
    return out
