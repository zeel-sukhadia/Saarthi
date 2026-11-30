"""Rule-based extractor: turns the transcript so far into structured facts.

This is what runs in demo mode and whenever no language-model key is set. Its output has the same
shape as the language model's (see llm_extractor.py), so everything downstream is identical in both modes.

Two rules keep it honest:
  * Facts and alert words are read from the CALLER's lines only. The call taker asking
    "Kya koi behosh hai?" must not itself count as someone being unconscious.
  * Every fact carries its evidence: the words it came from, the second they were said, and how
    sure the speech-to-text was about them.
"""

from __future__ import annotations

import re
from typing import Any

# --- alert words -------------------------------------------------------------------------------
# "danger" phrases describe a person's condition; they make the call an emergency and always win.
# "incident" words name the kind of event; they raise an alert and set the category (decision D30).
DANGER_PATTERNS = [
    r"saans\s+nahi(?:\s+le\s+(?:pa\s+)?rah\w+)?",
    r"saans\s+dheere(?:\s+dheere)?",
    r"not\s+breathing",
    r"can'?t\s+breathe",
    r"behosh",
    r"unconscious",
    r"hil\s+nahi\s+rah\w+",
    r"not\s+moving",
    r"u+t+h+\s+nahi\s+rah\w+",
    r"khoon",
    r"bleeding",
    r"\bblood\b",
    r"heart\s+attack",
    r"chest\s+pain",
    r"seene\s+mein\s+(?:\w+\s+){0,2}dard",
    r"doob\w*",
    r"drowning",
    r"bachao",
    r"zeher",
    r"poison\w*",
    r"saanp",
    r"snake",
    r"jhatke",
    r"\bfits\b",
    # The same danger phrases in Devanagari, for speech-to-text that writes Hindi in its own script.
    r"सा[ंँ]स\s+नहीं",
    r"बेहोश",
    r"होश\s+नहीं",
    r"खून",
    r"बचाओ",
    r"(?:ज़|ज़|ज)हर",
    r"सा[ंँ]प",
]
INCIDENT_PATTERNS = [r"accident", r"takkar", r"\baag\b", r"\bfire\b", r"delivery", r"jal\s+gay[ai]", r"gir\s+gay[ai]", r"एक्सीडेंट", r"आग\s+लग"]

_DANGER_RE = re.compile("|".join(f"(?:{p})" for p in DANGER_PATTERNS), re.IGNORECASE)
_INCIDENT_RE = re.compile("|".join(f"(?:{p})" for p in INCIDENT_PATTERNS), re.IGNORECASE)


def find_alerts(text: str) -> list[dict]:
    """Alert phrases in one line of text, with character positions so the screen can colour them."""
    found = [{"phrase": m.group(0), "tier": "danger", "start": m.start(), "end": m.end()} for m in _DANGER_RE.finditer(text)]
    for m in _INCIDENT_RE.finditer(text):
        if not any(a["start"] < m.end() and m.start() < a["end"] for a in found):
            found.append({"phrase": m.group(0), "tier": "incident", "start": m.start(), "end": m.end()})
    return sorted(found, key=lambda a: a["start"])


# --- vocabulary --------------------------------------------------------------------------------
CATEGORY_RULES: list[tuple[str, str]] = [
    ("obstetric", r"delivery|pregnan\w+|bachcha\s+hone\s+wala|prasav|pet\s+se\s+hai"),
    ("cardiovascular", r"seene\s+mein\s+(?:\w+\s+){0,2}dard|chest\s+pain|heart\s+attack"),
    ("burns", r"\baag\b|jal\s+gay[ai]|\bfire\b"),
    ("poisoning", r"zeher|poison"),
    ("snake_bite", r"saanp|snake"),
    ("hanging_drowning", r"doob|pani\s+mein|phansi|drown"),
    ("heat_stroke", r"\bloo\b\s+lag|heat\s*stroke"),
    ("road_traffic_injury", r"accident|takkar"),
    ("other_trauma", r"gir\s+gay[ai]|chot\s+lag"),
]
INFO_RE = re.compile(r"\bopd\b|timing|kab\s+khulta|kitne\s+baje|appointment", re.I)
NOT_EMERGENCY_RE = re.compile(r"emergency\s+nahi\s+hai|not\s+an?\s+emergency", re.I)
WRONG_NUMBER_RE = re.compile(r"wrong\s+number|galat\s+number", re.I)
COMPLAINT_RE = re.compile(r"complaint|shikayat", re.I)
FOLLOW_UP_RE = re.compile(r"ambulance\s+kahan|call\s+kiya\s+tha|abhi\s+tak\s+nahi\s+aa|kab\s+(?:tak\s+)?aayegi|kitni\s+der", re.I)

NUMBERS = {"do": 2, "teen": 3, "char": 4, "chaar": 4, "paanch": 5, "panch": 5, "two": 2, "three": 3, "four": 4, "five": 5}
COUNT_RE = re.compile(
    r"\b(do|teen|chaar|char|paanch|panch|two|three|four|five|[2-9])\s+(?:log|logon|people|persons|patients|aadmi|admi|bande|injured)\b", re.I
)
# A single named relative means one patient ("mummy gir gayi hai").
KIN_RE = re.compile(r"\b(mummy|mumma|maa|papa|pitaji|father|mother|wife|husband|biwi|pati|beta|beti|bhai|behen|dada|dadi|nana|nani)\b", re.I)
VEHICLE_RE = re.compile(r"\b(bike|car|truck|auto|bus|scooter|scooty|tempo|tractor|cycle)\b", re.I)
TIME_RE = re.compile(r"(\d+)\s*(minute|min|ghante|ghanta|hour)s?\s*(?:pehle|ago)", re.I)

RELATIONS = {
    "paas": "near", "pass": "near", "saamne": "opp.", "samne": "opp.", "peeche": "behind", "piche": "behind",
    "neeche": "under", "niche": "under", "upar": "above", "andar": "inside", "bagal": "next to",
}
PLACE_RE = re.compile(r"(?P<place>[\w .'-]+?)\s+ke\s+(?P<rel>" + "|".join(RELATIONS) + r")\b", re.I)
AREA_RE = re.compile(r"^\s*(?P<place>(?:[\w ]*\b)?(?:sector|block|ward|phase|gali|colony|nagar|chowk|road|market|gaon|village)\b[\w ]*?)\s+mein\s*$", re.I)
HOME_RE = re.compile(r"\bghar\s+(?:pe|par|mein)\b", re.I)
# The patient is inside a home, so the ambulance needs a house number. "Ghar ke paas" (near home) is not this.
INDOORS_RE = re.compile(
    r"\bghar\s+(?:pe|par|mein|ke\s+andar)\b|\bat\s+home\b|\bin\s+(?:the|my|our|his|her)\s+(?:house|home|flat|room|bathroom|kitchen|bedroom)\b|"
    r"\b(?:bathroom|kitchen|kamre|flat)\s+mein\b",
    re.I,
)
# "Makaan number 42", "flat 3B", "house no. 12/4", "ghar ka number 7". A number is required.
HOUSE_NUMBER_RE = re.compile(
    r"\b(?:(?:house|makaan|makan|flat|door|quarter|plot)\s*(?:number|no\.?|#)?|ghar\s+(?:ka\s+)?(?:number|no\.?))\s*[-:]?\s*"
    r"(?P<n>[a-z]?[-/]?\d+[a-z]?(?:[-/]\d+)?)\b",
    re.I,
)
CORRECTION_RE = re.compile(r"\bnahi\s+nahi\b|\bactually\b|\bsorry\b|\bgalat\b", re.I)
DONT_KNOW_RE = re.compile(r"pata\s+nahi|don'?t\s+know|maloom\s+nahi", re.I)
WHERE_QUESTION_RE = re.compile(r"kahan|landmark|jagah|saamne\s+kya|address|kaunsi", re.I)
FILLERS = {
    "haan", "han", "nahi", "woh", "wo", "yahan", "yeh", "ye", "ji", "aur", "toh", "to", "matlab", "actually", "hai", "hain", "uh", "bhaiya",
    "hum", "main", "mai", "mera", "meri", "hamara", "hamari", "abhi", "bas",
}

# What the call taker's question is about, so "pata nahi" can be filed against the right item.
QUESTION_TOPICS: list[tuple[str, str]] = [
    ("house_number", r"(?:ghar|makaan|makan|flat|house|door)\s+(?:ka\s+)?(?:number|no\b)"),
    ("breathing", r"saans"),
    ("conscious", r"behosh|hosh"),
    ("bleeding", r"khoon|bleeding"),
    ("patients_count", r"kitne\s+log|how\s+many"),
    ("trapped", r"phans"),
    ("location", r"kahan|jagah|address"),
]

CHILD_ADDRESS_RE = re.compile(r"\b(uncle|aunty)\b", re.I)


def _confidence(quote: str, line: dict) -> float:
    """How sure the speech-to-text was about the words a fact came from."""
    low = [w["conf"] for w in line.get("low_conf", []) if w["text"].lower() in quote.lower()]
    return min(low) if low else 0.92


def _clean_place(raw: str) -> str:
    words = raw.strip(" .'-").split()
    while words and words[0].lower() in FILLERS:
        words.pop(0)
    return " ".join(words)


def _places(text: str) -> list[tuple[str, str]]:
    """Places named in a line, as (label, the words they came from)."""
    found: list[tuple[str, str]] = []
    for clause in re.split(r"\.{2,}|[,.!?…]+", text):
        m = PLACE_RE.search(clause)
        if m:
            place = _clean_place(m.group("place"))
            if place:
                found.append((f"{RELATIONS[m.group('rel').lower()]} {place}", clause.strip()))
            continue
        m = AREA_RE.match(clause)
        if m:
            found.append((_clean_place(m.group("place")), clause.strip()))
            continue
        if HOME_RE.search(clause):
            found.append(("At home", clause.strip()))
    return found


def extract(lines: list[dict], audio_events: list[dict] | None = None, caller_phone: str | None = None) -> dict[str, Any]:
    """Reads every line so far and returns the structured picture of the call."""
    audio_events = audio_events or []
    facts: dict[str, Any] = {
        "caller_name": None, "callback_number": caller_phone, "location_text": None, "landmark": None, "house_number": None,
        "patients_count": None, "patient_age": None, "conscious": None, "breathing": None, "bleeding": None,
        "pregnancy": None, "child": None, "trapped": None, "fits": None, "vehicles": None, "time_of_incident": None,
    }
    evidence: dict[str, dict] = {}
    if caller_phone:
        evidence["callback_number"] = {"quote": "Captured automatically from the phone line", "t": 0, "line_id": None, "confidence": 1.0}

    alerts: list[dict] = []
    contradictions: list[dict] = []
    vulnerability: list[dict] = []
    unknown: dict[str, float] = {}
    category = "unclear"
    category_t: float | None = None
    is_follow_up = False
    non_emergency = False
    redirect_to: str | None = None
    place_history: list[str] = []
    at_home: bool | None = None  # the patient is inside a home; decides whether the house number is asked for
    vehicles: list[str] = []
    prev_ero: dict | None = None

    def put(key: str, value: Any, quote: str, line: dict) -> None:
        facts[key] = value
        evidence[key] = {"quote": quote.strip(), "t": line["t"], "line_id": line["id"], "confidence": _confidence(quote, line)}
        unknown.pop(key, None)

    for line in lines:
        text: str = line["text"]
        if line["speaker"] != "caller":
            prev_ero = line
            continue
        low = text.lower()

        for a in find_alerts(text):
            alerts.append({"phrase": a["phrase"], "tier": a["tier"], "t": line["t"], "line_id": line["id"]})

        # --- what kind of call this is
        if FOLLOW_UP_RE.search(low):
            is_follow_up = True
        if INFO_RE.search(low):
            non_emergency, redirect_to, category, category_t = True, "104 health helpline", "info_query", line["t"]
            evidence["category"] = {"quote": text, "t": line["t"], "line_id": line["id"], "confidence": _confidence(text, line)}
        elif WRONG_NUMBER_RE.search(low):
            non_emergency, category, category_t = True, "wrong_number", line["t"]
        elif COMPLAINT_RE.search(low):
            non_emergency, redirect_to, category, category_t = True, "104 health helpline", "complaint", line["t"]
        elif NOT_EMERGENCY_RE.search(low):
            non_emergency = True
        if category in ("unclear", "other_trauma"):
            for name, pattern in CATEGORY_RULES:
                m = re.search(pattern, low)
                if m and not (category == "other_trauma" and name == "other_trauma"):
                    category, category_t = name, line["t"]
                    evidence["category"] = {"quote": text, "t": line["t"], "line_id": line["id"], "confidence": _confidence(text, line)}
                    break

        # --- how many people
        m = COUNT_RE.search(low)
        if m:
            word = m.group(1).lower()
            count = NUMBERS.get(word) or int(word)
            if facts["patients_count"] not in (None, count):
                contradictions.append({"text": f"Number of patients changed: {facts['patients_count']} → {count}", "t": line["t"]})
            put("patients_count", count, text, line)
        elif facts["patients_count"] is None and KIN_RE.search(low) and not is_follow_up:
            put("patients_count", 1, text, line)

        # --- the patient's condition
        if re.search(r"\bhosh\s+mein\b", low):
            put("conscious", True, text, line)
        elif re.search(r"behosh|unconscious|hil\s+nahi\s+rah|not\s+moving|u+t+h+\s+nahi\s+rah", low):
            put("conscious", False, text, line)
        if re.search(r"saans\s+nahi", low) and re.search(r"theek\s+se|dheere", low):
            put("breathing", "abnormal", text, line)
        elif re.search(r"saans\s+nahi|not\s+breathing", low):
            put("breathing", "none", text, line)
        elif re.search(r"saans\s+dheere|can'?t\s+breathe", low):
            put("breathing", "abnormal", text, line)
        if re.search(r"khoon|bleeding|\bblood\b", low):
            put("bleeding", True, text, line)
        if re.search(r"koi\s+nahi\s+phans", low):
            put("trapped", False, text, line)
        elif re.search(r"phans\w*|trapped|dab\s+gay", low):
            put("trapped", True, text, line)
        if re.search(r"jhatke|\bfits\b|convulsion", low):
            put("fits", True, text, line)
        if re.search(r"pregnan|delivery|pet\s+se\s+hai", low):
            put("pregnancy", True, text, line)
        if re.search(r"\b(bachcha|bachchi|bachche|baby)\b", low):
            put("child", True, text, line)
            put("patient_age", "child", text, line)
        found_vehicles = [v.lower() for v in VEHICLE_RE.findall(low)]
        if found_vehicles:
            vehicles = list(dict.fromkeys(vehicles + found_vehicles))
            put("vehicles", ", ".join(vehicles), text, line)
        m = TIME_RE.search(low)
        if m:
            put("time_of_incident", f"{m.group(1)} {m.group(2)} ago", m.group(0), line)

        # --- where
        if INDOORS_RE.search(low):
            at_home = True
        m = HOUSE_NUMBER_RE.search(text)
        if m:
            put("house_number", " ".join(m.group(0).split()), m.group(0), line)
        places = _places(text)
        asked_where = bool(prev_ero and WHERE_QUESTION_RE.search(prev_ero["text"]))
        if places:
            first_label, first_quote = places[0]
            corrected = bool(CORRECTION_RE.search(low)) and facts["location_text"] is not None
            if corrected and first_label != facts["location_text"]:
                contradictions.append({"text": f"Location changed: {facts['location_text']} → {first_label}", "t": line["t"]})
                put("location_text", first_label, first_quote, line)
                facts["landmark"] = None
                evidence.pop("landmark", None)
                place_history.append(first_label)
                places = places[1:]
            for label, quote in places:
                if facts["location_text"] is None:
                    put("location_text", label, quote, line)
                    place_history.append(label)
                elif facts["landmark"] is None and label != facts["location_text"]:
                    put("landmark", label, quote, line)
        elif asked_where and not DONT_KNOW_RE.search(low) and len(text.split()) <= 10 and not is_follow_up:
            # A plain answer to "what is in front of you?" is a landmark, even with no "ke paas" in it.
            detail = text.strip(" .")
            put("landmark", f"{facts['landmark']} · {detail}" if facts["landmark"] else detail, text, line)

        # --- "pata nahi" answers are filed against what was asked, so it isn't asked again
        if DONT_KNOW_RE.search(low) and prev_ero:
            for key, pattern in QUESTION_TOPICS:
                if re.search(pattern, prev_ero["text"], re.I):
                    target = "location_text" if key == "location" else key
                    if facts.get(target) is None:
                        unknown[key] = line["t"]
                    break

        # --- signs the caller is vulnerable (these lower suspicion, never raise it)
        if CHILD_ADDRESS_RE.search(low) and KIN_RE.search(low) and not any("Child" in v["text"] for v in vulnerability):
            vulnerability.append({"text": "Child caller (says “uncle”, “mummy”)", "t": line["t"]})

    for ev in audio_events:
        label = {"child_voice": "Child's voice", "crying": "Caller is crying", "slurred": "Slurred speech", "distress": "Caller in distress"}.get(ev["type"])
        if label and not any(v["text"] == label for v in vulnerability):
            vulnerability.append({"text": label, "t": ev["t"]})

    if is_follow_up:
        category = "follow_up"

    # Life-threatening tier, as in the National Ambulance Services guidelines.
    reasons: list[str] = []
    if facts["conscious"] is False:
        reasons.append("unconscious")
    if facts["breathing"] in ("none", "abnormal"):
        reasons.append("not breathing" if facts["breathing"] == "none" else "breathing abnormal")
    if facts["bleeding"]:
        reasons.append("bleeding")
    if facts["fits"]:
        reasons.append("fits")
    life_threat = bool(reasons)

    # A caller who describes a person in danger has said what happened, even without naming an incident.
    danger_alerts = [a for a in alerts if a["tier"] == "danger"]
    if category == "unclear" and (life_threat or danger_alerts) and not non_emergency:
        category = "other_medical"
        source = next((l for l in lines if danger_alerts and l["id"] == danger_alerts[0]["line_id"]), None)
        if source:
            category_t = source["t"]
            evidence["category"] = {"quote": source["text"], "t": source["t"], "line_id": source["id"], "confidence": _confidence(source["text"], source)}

    if life_threat:
        triage = "life_threatening"
    elif non_emergency:
        triage = "non_emergency"
    elif category not in ("unclear", "follow_up"):
        triage = "urgent"
    else:
        triage = "unknown"

    return {
        "category": category,
        "category_t": category_t,
        "triage_tier": triage,
        "life_threat": life_threat,
        "life_threat_reasons": reasons,
        "facts": facts,
        "unknown": unknown,
        "non_emergency_intent": non_emergency,
        "redirect_to": redirect_to,
        "is_follow_up": is_follow_up,
        "contradictions": contradictions,
        "vulnerability_signs": vulnerability,
        "evidence": evidence,
        "alerts": alerts,
        "place_history": place_history,
        # A road accident is outside, wherever the caller happens to be standing.
        "at_home": False if category == "road_traffic_injury" else at_home,
        "source": "rules",
    }
