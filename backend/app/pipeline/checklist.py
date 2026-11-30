"""The must-know checklist and the "ask next" question.

India has no published question script for 108 call takers, so the order here follows the international
protocols (MPDS, Criteria Based Dispatch, NHS Pathways): location first because the line can drop,
then what happened, how many, conscious, breathing, and only then the questions for that kind of incident.

Rules (project spec, section 10):
  * Life-threatening questions come before the rest.
  * Never ask again: anything already said, even indirectly, is ticked with its evidence.
  * A question the caller answered with "pata nahi" is not suggested again.
"""

from __future__ import annotations

import re
from typing import Any

# key -> (label, question in the caller's language, plain-English meaning)
QUESTIONS: dict[str, tuple[str, str, str]] = {
    "location": ("Exact location", "Aap kahan ho? Exact jagah batao", "Where are you? Tell me the exact place"),
    "house_number": ("House number", "Ghar ka number kya hai? Makaan ya flat number bataiye", "What is the house or flat number?"),
    "callback_number": ("Callback number", "Aapka number yahi hai na?", "Is this the number to call you back on?"),
    "what": ("What happened", "Boliye, kya hua hai?", "Tell me exactly what happened"),
    "patients_count": ("Number of patients", "Kitne log hain jinhe madad chahiye?", "How many people need help?"),
    "conscious": ("Conscious?", "Kya koi behosh hai?", "Is anyone unconscious?"),
    "breathing": ("Breathing normally?", "Kya woh theek se saans le rahe hain?", "Are they breathing normally?"),
    "bleeding": ("Heavy bleeding?", "Kisi ko bahut khoon beh raha hai?", "Is anyone bleeding heavily?"),
    "trapped": ("Anyone trapped?", "Kya koi gaadi mein phansa hua hai?", "Is anyone trapped in a vehicle?"),
    "vehicles": ("Vehicles involved", "Kaun si gaadiyan hain? Bike, car?", "Which vehicles are involved?"),
    "weeks_pregnant": ("Months pregnant", "Kitne mahine ka pregnancy hai?", "How many months pregnant?"),
    "fits": ("Fits or convulsions?", "Kya jhatke aa rahe hain?", "Is she having fits?"),
    "delivered": ("Baby delivered?", "Kya bachcha ho gaya hai?", "Has the baby been delivered?"),
    "sweating": ("Sweating?", "Kya unhe paseena aa raha hai?", "Are they sweating?"),
    "heart_patient": ("Known heart patient?", "Kya woh heart ke patient hain?", "Are they a known heart patient?"),
    "patient_age": ("Age", "Unki umar kya hai?", "How old are they?"),
    "fire_out": ("Is the fire out?", "Kya aag bujh gayi hai?", "Is the fire out?"),
    "inside": ("Anyone still inside?", "Kya koi andar phansa hai?", "Is anyone still inside?"),
    "burn_area": ("Burn area", "Kitna hissa jala hai?", "How much of the body is burned?"),
    "face_burn": ("Burns on face or airway?", "Kya chehra ya munh jala hai?", "Are the face or mouth burned?"),
    "substance": ("What substance?", "Kya khaya ya piya hai?", "What did they swallow?"),
    "when": ("How long ago?", "Kitni der pehle hua?", "How long ago did it happen?"),
    "vomiting": ("Vomiting?", "Kya ulti ho rahi hai?", "Are they vomiting?"),
    "bite_site": ("Bite on which part?", "Saanp ne kahan kaata hai?", "Where on the body is the bite?"),
    "swelling": ("Swelling?", "Kya soojan hai?", "Is there swelling?"),
    "drowsy": ("Drowsy?", "Kya neend ya chakkar aa rahe hain?", "Are they drowsy or dizzy?"),
    "out_of_water": ("Out of the water / taken down?", "Kya unhe bahar nikaal liya hai?", "Have they been taken out?"),
    "confused": ("Confused?", "Kya woh behki behki baatein kar rahe hain?", "Are they confused?"),
    "skin_hot": ("Skin hot and dry?", "Kya skin garam aur sookhi hai?", "Is the skin hot and dry?"),
    "fever_fits": ("Fever or fits?", "Kya bukhar ya jhatke hain?", "Is there fever or fits?"),
}

UNIVERSAL = ["location", "callback_number", "what", "patients_count", "conscious", "breathing"]

EXTRAS: dict[str, list[str]] = {
    "road_traffic_injury": ["bleeding", "trapped", "vehicles"],
    "other_trauma": ["bleeding"],
    "obstetric": ["weeks_pregnant", "bleeding", "fits", "delivered"],
    "cardiovascular": ["sweating", "heart_patient", "patient_age"],
    "burns": ["fire_out", "inside", "burn_area", "face_burn"],
    "poisoning": ["substance", "when", "vomiting"],
    "snake_bite": ["when", "bite_site", "swelling", "drowsy"],
    "hanging_drowning": ["out_of_water"],
    "heat_stroke": ["confused", "skin_hot"],
    "child": ["patient_age", "fever_fits"],
    "newborn": ["patient_age", "fever_fits"],
}

# Calls that are not about a patient get no medical checklist.
NO_CHECKLIST = {"info_query", "complaint", "wrong_number", "follow_up"}

# The order "ask next" walks. Callback is captured from the phone line, so it is never asked first.
# The house number is part of the address, so it comes straight after the location (only on calls where the patient is at home).
ASK_ORDER = ["location", "house_number", "what", "patients_count", "conscious", "breathing"]


def _value(key: str, extraction: dict) -> tuple[Any, str | None]:
    """The answer for one checklist item, as (raw value, text to show)."""
    facts = extraction["facts"]
    if key == "location":
        parts = [p for p in (facts.get("location_text"), facts.get("landmark")) if p]
        return (parts or None, ", ".join(parts) if parts else None)
    if key == "what":
        category = extraction["category"]
        return (None, None) if category == "unclear" else (category, category.replace("_", " ").capitalize())
    raw = facts.get(key)
    if raw is None:
        return None, None
    if key == "callback_number":
        digits = str(raw).replace("+91", "")
        return raw, f"+91 {digits[:5]} {digits[5:]}" if len(digits) == 10 else str(raw)
    if key == "conscious":
        return raw, "Conscious" if raw else "Unconscious"
    if key == "breathing":
        return raw, {"none": "Not breathing", "abnormal": "Abnormal", "normal": "Normal"}.get(raw, str(raw))
    if isinstance(raw, bool):
        return raw, "Yes" if raw else "No"
    return raw, str(raw)


def build_checklist(extraction: dict) -> list[dict]:
    """Every must-know item for this call, with its status, answer and evidence time."""
    category = extraction["category"]
    if category in NO_CHECKLIST:
        return []
    keys = UNIVERSAL + [k for k in EXTRAS.get(category, []) if k not in UNIVERSAL]
    # A patient inside a home: the crew needs the house number to find the door. On a road or in a
    # public place there is none to ask for, so the item is left out.
    if extraction.get("at_home") is True or extraction["facts"].get("house_number") is not None:
        keys.insert(keys.index("location") + 1, "house_number")
    evidence = extraction["evidence"]
    items = []
    for key in keys:
        label = QUESTIONS[key][0]
        raw, shown = _value(key, extraction)
        ev_key = {"location": "location_text", "what": "category"}.get(key, key)
        ev = evidence.get(ev_key) or (evidence.get("landmark") if key == "location" else None)
        if raw is not None:
            status = "known"
        elif key in extraction.get("unknown", {}):
            status, shown = "unknown", "Caller doesn't know"
        else:
            status = "missing"
        items.append({
            "key": key,
            "label": label,
            "status": status,
            "value": shown,
            "evidence_t": ev["t"] if ev and status == "known" else extraction.get("unknown", {}).get(key),
            "line_id": ev["line_id"] if ev and status == "known" else None,
        })
    return items


# What a call taker's question is about, so Saarthi can tell when they are already asking it.
ASKED_PATTERNS: list[tuple[str, str]] = [
    ("house_number", r"(?:ghar|makaan|makan|flat|house|door)\s+(?:ka\s+)?(?:number|no\b)|kaun\s*sa\s+(?:makaan|flat)"),
    ("breathing", r"saans|breath"),
    ("conscious", r"behosh|hosh|conscious"),
    ("bleeding", r"khoon|bleed"),
    ("patients_count", r"kitne\s+log|how\s+many"),
    ("trapped", r"phans|trapped"),
    ("location", r"kahan|jagah|address|landmark|where"),
    ("what", r"kya\s+hua|what\s+happened"),
]


def being_asked(lines: list[dict]) -> set[str]:
    """Items the call taker has asked about since the caller last spoke: no need to prompt for those."""
    asked: set[str] = set()
    for line in reversed(lines):
        if line["speaker"] == "caller":
            break
        for key, pattern in ASKED_PATTERNS:
            if re.search(pattern, line["text"], re.IGNORECASE):
                asked.add(key)
    return asked


def ask_next(extraction: dict, checklist: list[dict], lines: list[dict] | None = None) -> dict | None:
    """The single most important question that has been left unasked, or None.

    Saarthi follows the conversation and speaks up only when something important is missing. It stays
    quiet before the caller has said anything, and while the call taker is already asking that question.
    """
    missing = {item["key"] for item in checklist if item["status"] == "missing"}
    if not missing:
        return None
    asking: set[str] = set()
    if lines is not None:
        if not any(l["speaker"] == "caller" for l in lines):
            return None
        asking = being_asked(lines)
    order = ASK_ORDER + [item["key"] for item in checklist if item["key"] not in ASK_ORDER and item["key"] != "callback_number"]
    for key in order:
        if key in missing:
            if key in asking:
                return None  # the call taker is asking exactly this; don't talk over them or jump ahead
            label, question_hi, question_en = QUESTIONS[key]
            return {"key": key, "label": label, "question_hi": question_hi, "question_en": question_en}
    return None
