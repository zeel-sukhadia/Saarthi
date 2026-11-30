"""Working out who is speaking on a live call, when both voices come through one microphone.

A real 108 desk has the caller and the dispatcher on separate audio channels, so this problem doesn't
exist there. In the live console one microphone hears both, so Saarthi works it out from what is said.

Each line is judged on its own evidence, strongest first:

  1. Lines only a dispatcher says: the greeting, the location question ("Aap kahan ho?") and the
     house-number question. These are certain.
  2. Claude's label, once it has read the call (a moment after the line is spoken).
  3. The line's wording. A dispatcher asks, instructs and reassures; a caller pleads, talks about
     "mere papa" and describes what happened.
  4. Where the line sits in the conversation, for lines whose wording says nothing ("Shanti Nagar
     mein", "Two people", "Teen"):
       - the first voice on a call is the dispatcher answering;
       - what follows a dispatcher's question is the caller's answer, however quickly it comes;
       - a dispatcher who carries straight on without a pause is still the dispatcher;
       - a bare "theek hai", "okay" or "ji" is the other person acknowledging;
       - anything else is the caller. Dispatchers speak in questions and instructions, which rule 3
         recognises, so plain statements are almost always the caller's.

A label depends only on the line itself, Claude, and the line before it. So a new line never causes
a chain of earlier labels to flip, which the older turn-counting approach did.

THE REFERENCE POINT. Once the location has been asked and answered, the roles are settled: the one
who asked is the dispatcher, the one who answered is the caller. Until then a label may still be
corrected. From then on every label on screen is final, and each new line is labelled once, when it
is spoken, and never changed (not even by Claude).
"""

from __future__ import annotations

import re

from .extractor import find_alerts

# A pause shorter than this means the same person may still be talking.
SAME_SPEAKER_GAP_S = 0.9

# --- lines only a dispatcher says ---------------------------------------------------------------
LOCATION_QUESTION_RE = re.compile(
    r"aap\s+kahan|kahan\s+(?:ho|par\s+ho|se\s+bol|hua)\b|exact\s+jagah|jagah\s+bata|address\s+(?:bata|kya|pata)|"
    r"(?:koi|kya)\s+landmark|landmark\s+(?:bata|kya)|location\s+(?:bata|kya)|where\s+are\s+you|your\s+(?:location|address)|"
    r"what(?:'s|\s+is)\s+the\s+(?:location|address)|"
    # the house-number question belongs here too: only the dispatcher asks for it
    r"(?:ghar|makaan|makan|flat|house)\s+(?:ka\s+)?(?:number|no\.?)\s+(?:kya|bata)|what(?:'s|\s+is)\s+(?:the|your)\s+(?:house|flat)\s+number",
    re.IGNORECASE,
)
GREETING_RE = re.compile(r"^\s*(?:108|one\s+zero\s+eight|ek\s+sau\s+aath)\b|emergency\W+(?:boli|tell)", re.IGNORECASE)

# --- how a dispatcher talks: questions, instructions, reassurance -----------------------------
QUESTION_RE = re.compile(
    # Hindi and Hinglish
    r"^\s*(?:kya|kahan|kitn[aei]|kaun|kab|kaise|kyun|kyon|aapka|aapke|aapki|aap|unki|unka|unke|unhe|koi|kisi)\b|"
    r"\bkya\s+(?:hua|koi|woh|wo|aap|unhe|unko|kisi|ho\s+raha)\b|\bkitn[aei]\s+(?:log|saal|der|mahine)\b|\bumar\b|"
    r"\b(?:kisi|koi)\b.*\bha(?:i|in)\s*\??\s*$|\bkisi\s+(?:ko|ka|ki)\b|\bpehle\s+kabhi\b|\bkya\s*\??\s*$|"
    r"\b(?:kisko|kiska|kiski|kisne|kaun\s*s[aie])\b|"
    r"\b(?:saans|hosh)\b.*\b(?:le\s+rah\w+|mein)\s+ha(?:i|in)\s*\??\s*$|"
    # English
    # ("do", "is" and "has" are also Hindi words, so they only count when an English subject follows)
    r"^\s*(?:what|where|when|who|how)\b\s+\w+|\bhow\s+(?:many|old|long)\b|\bwhat\s+happened\b|"
    r"^\s*(?:is|are|does|do|did|can|could|has|have)\s+(?:he|she|they|you|it|anyone|anybody|someone|there|the|your|his|her)\b|"
    r"\?\s*$",
    re.IGNORECASE,
)
INSTRUCTION_RE = re.compile(
    r"boliye|batai?ye|batao|rakhi?ye|dabai?ye|dijiye|kijiye|rahiye|litai?ye|bithai?ye|dekhiye|suniye|"
    r"\b(?:hilana|ghabra(?:iye|o)|dena|dijiye|uthana)\s+mat\b|\bmat\s+(?:dijiye|hilai?ye|ghabrai?ye|kijiye)\b|"
    r"line\s+pe\s+rah|ambulance\s+(?:bhej|nikal|aa\s+rahi|pahunch|\w+\s+minute)|\bpahunch\s+(?:rahi|jayegi|jaayegi)\b|"
    r"\bminute\s+mein\b|aapka\s+(?:naam|number)|"
    r"^\s*(?:turn|keep|lay|put|make|check|hold|press|do\s+not|don'?t)\b|ambulance\s+is\s+(?:coming|on)\b|"
    r"stay\s+on\s+the\s+line|on\s+(?:the|its)\s+way|don'?t\s+(?:move|worry|panic)|keep\s+(?:him|her|them|pressure)|tell\s+me\b|"
    r"is\s+(?:he|she|anyone)|are\s+(?:they|you)",
    re.IGNORECASE,
)

# --- how a caller talks: pleading, "my…", asking where the ambulance is --------------------------
CALLER_RE = re.compile(
    r"jaldi|bachao|please|bhaiya|\bsir\b|madam|\bmer[aie]\b|hamar[aie]|humar[aie]|mujhe|ho\s+gay[aie]|gir\s+gay[aie]|pata\s+nahi|"
    r"ambulance\s+(?:kahan|kab|chahiye)|kab\s+(?:tak\s+)?aa?yegi|kitni\s+der|abhi\s+tak|come\s+quick|help\s+(?:me|us)|\bmy\b|\bhurry\b|"
    r"\bkya\s+kar(?:u|un|oon|ein|en)\b|thank\s+you|shukriya|dhanyavaad",
    re.IGNORECASE,
)
# A line that is nothing but an acknowledgement: it answers whoever spoke before.
_ACK = r"(?:(?:theek|thik)\s+hai|ok(?:ay)?|achh?a|ji(?:\s+haan)?|haan\s+ji|haan|hmm+|samajh\s+gay[ai]|alright|all\s+right|sure|yes)"
ACK_RE = re.compile(rf"^\W*{_ACK}(?:\W+{_ACK})*\W*$", re.IGNORECASE)  # "okay", "theek hai theek hai", "haan ji okay"
HELLO_RE = re.compile(r"^\W*(?:haan\s+)?(?:hello|hallo|helo)\b", re.IGNORECASE)
# A caller's own question: the line after it is the dispatcher answering.
CALLER_QUESTION_RE = re.compile(r"kitni\s+der|kab\s+(?:tak\s+)?aa|ambulance\s+kahan|how\s+long|\?\s*$", re.IGNORECASE)

# How much each kind of evidence counts. A higher number wins when two disagree.
LOCATION, CLAUDE, WORDING = 4, 3, 2


def other(speaker: str) -> str:
    return "caller" if speaker == "ero" else "ero"


def is_question(text: str) -> bool:
    return bool(QUESTION_RE.search(text) or LOCATION_QUESTION_RE.search(text))


def cue(text: str) -> tuple[str, int] | None:
    """What the wording of one line says about who spoke it: (speaker, how sure), or None if it doesn't say."""
    pleading = bool(CALLER_RE.search(text))
    if not pleading and (LOCATION_QUESTION_RE.search(text) or GREETING_RE.search(text)):
        return "ero", LOCATION
    if pleading and not GREETING_RE.search(text):
        return "caller", WORDING  # "bhaiya", "jaldi", "mere papa", "ambulance kahan hai" mark the caller even inside a question
    if INSTRUCTION_RE.search(text) or QUESTION_RE.search(text):
        return "ero", WORDING  # "Kya koi behosh hai?" has a danger word but is the dispatcher asking
    if any(a["tier"] == "danger" for a in find_alerts(text)):
        return "caller", WORDING
    return None


def flow(text: str, previous: dict | None, previous_speaker: str | None, gap: float | None) -> str:
    """Who said a line whose wording gives nothing away, from where it sits in the conversation."""
    if previous is None or previous_speaker is None:
        # The dispatcher answers the phone. A line that opens with "hello" is the caller checking the line is live.
        return "caller" if HELLO_RE.match(text) else "ero"
    quick = gap is not None and gap < SAME_SPEAKER_GAP_S
    if ACK_RE.match(text):
        return other(previous_speaker)  # "theek hai", "okay", "ji": an answer to whoever spoke before
    if previous_speaker == "ero":
        # After a question comes the answer. After anything else, a dispatcher may simply be carrying on.
        return "ero" if quick and not is_question(previous["text"]) else "caller"
    if CALLER_QUESTION_RE.search(previous["text"]):
        return "ero"  # "Kitni der lagegi?" is answered by the dispatcher
    return "caller"


def turn_guess(first: bool, last_speaker: str | None, seconds_since_last: float) -> str:
    """Who is probably starting to speak, before any of their words are known (used for the "…" placeholder)."""
    if first or last_speaker is None:
        return "ero"
    return last_speaker if seconds_since_last < SAME_SPEAKER_GAP_S else other(last_speaker)


def guess_speaker(text: str, default: str) -> str:
    """Who said this one line, from its wording; falls back to `default` when the wording is unclear."""
    found = cue(text)
    return found[0] if found else default


def realign(lines: list[dict]) -> dict[int, str]:
    """The best speaker for every automatically labelled line, given everything known so far.

    Only lines that carry a "turn" number are considered (lines from a script keep their own speaker).
    Returns {line id: speaker}. Call it after every new line and after Claude answers.
    """
    best: dict[int, str] = {}
    previous: dict | None = None
    previous_speaker: str | None = None
    for line in lines:
        if line.get("turn") is None:
            previous, previous_speaker = line, line["speaker"]
            continue
        found = cue(line["text"])
        if line.get("fixed"):
            speaker = line["fixed"]               # settled for good (see roles_settled)
        elif found and found[1] >= LOCATION:
            speaker = found[0]                    # 1. only a dispatcher says this
        elif previous is not None and previous_speaker == "ero" and LOCATION_QUESTION_RE.search(previous["text"]):
            speaker = "caller"                    #    and whoever answers the location question is the caller
        elif line.get("claude"):
            speaker = line["claude"]              # 2. Claude has read the call
        elif found:
            speaker = found[0]                    # 3. the wording
        else:
            speaker = flow(line["text"], previous, previous_speaker, line.get("gap"))  # 4. the flow
        best[line["id"]] = speaker
        previous, previous_speaker = line, speaker
    return best


def roles_settled(lines: list[dict]) -> bool:
    """True once the location has been asked and answered.

    That exchange is the reference point for the whole call: whoever asks where the caller is, is the
    dispatcher, and whoever answers is the caller. From then on no label changes again.
    """
    for asked, answered in zip(lines, lines[1:]):
        if asked["speaker"] == "ero" and answered["speaker"] == "caller" and LOCATION_QUESTION_RE.search(asked["text"]) and not CALLER_RE.search(asked["text"]):
            return True
    return False