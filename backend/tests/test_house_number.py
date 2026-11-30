"""The house number: suggested only when the patient is at home and nobody has asked for it yet."""

from app.pipeline import llm_extractor
from app.pipeline.checklist import ask_next, build_checklist
from app.pipeline.extractor import extract
from app.pipeline.llm_extractor import merge
from app.pipeline.session import CallSession
from app.store import Store

from .test_calls import run


def talk(*lines: tuple[str, str]) -> CallSession:
    session = CallSession(call_id="t", caller_phone="+919800000000", history={"prank_count": 0, "last_calls": [], "watchlist_until": None}, open_incident=None)
    session.start()
    for i, (speaker, text) in enumerate(lines):
        session.add_line(speaker, text, i * 4)
    return session


def keys(session: CallSession) -> list[str]:
    return [item["key"] for item in session.checklist]


# --- at home: ask for it ----------------------------------------------------------------------------
def test_a_fall_at_home_makes_saarthi_suggest_the_house_number():
    session = talk(("ero", "108 emergency, boliye kya hua hai?"), ("caller", "Papa ghar pe gir gaye hain, Shanti Nagar mein"))
    assert session.extraction["at_home"] is True
    assert "house_number" in keys(session)
    assert session.ask["key"] == "house_number"
    assert "Ghar ka number" in session.ask["question_hi"]


def test_the_location_is_still_asked_first():
    session = talk(("ero", "108 emergency, boliye kya hua hai?"), ("caller", "Mummy bathroom mein gir gayi hain"))
    assert session.extraction["at_home"] is True
    assert session.ask["key"] == "location"  # where the home is comes before its number


def test_no_suggestion_while_the_dispatcher_is_asking_for_it():
    session = talk(
        ("ero", "108 emergency, boliye kya hua hai?"),
        ("caller", "Papa ghar pe gir gaye hain, Shanti Nagar mein"),
        ("ero", "Ghar ka number kya hai?"),
    )
    assert session.ask is None


def test_once_the_caller_gives_it_the_number_is_filled_and_not_asked_again():
    session = talk(
        ("ero", "108 emergency, boliye kya hua hai?"),
        ("caller", "Papa ghar pe gir gaye hain, Shanti Nagar mein"),
        ("ero", "Ghar ka number kya hai?"),
        ("caller", "Makaan number 42"),
    )
    assert session.extraction["facts"]["house_number"] == "Makaan number 42"
    assert session.ask is None or session.ask["key"] != "house_number"
    assert session.brief()["location"].startswith("Makaan number 42")  # the crew reads it first


def test_a_caller_who_does_not_know_the_number_is_not_asked_again():
    session = talk(
        ("ero", "108 emergency, boliye kya hua hai?"),
        ("caller", "Dada ji ghar pe gir gaye hain, Shanti Nagar mein"),
        ("ero", "Ghar ka number kya hai?"),
        ("caller", "Pata nahi"),
    )
    item = next(i for i in session.checklist if i["key"] == "house_number")
    assert item["status"] == "unknown"
    assert session.ask is None or session.ask["key"] != "house_number"


# --- outside: never ask for it ------------------------------------------------------------------------
def test_a_road_accident_never_asks_for_a_house_number():
    session, events = run(Store(), "demo-accident")
    assert session.extraction["at_home"] is False
    assert "house_number" not in keys(session)
    assert not any(e.get("key") == "house_number" for e in events if e["type"] == "asknext.update")


def test_an_accident_near_the_callers_home_is_still_outside():
    session = talk(("ero", "108 emergency, boliye kya hua hai?"), ("caller", "Mere ghar ke paas accident ho gaya hai, do log gire hain"))
    assert session.extraction["at_home"] is not True
    assert "house_number" not in keys(session)


# --- Claude ---------------------------------------------------------------------------------------------
def test_the_system_prompt_tells_claude_when_the_house_number_matters():
    prompt = llm_extractor.SYSTEM
    assert "house number" in prompt and "at_home" in prompt
    assert "suggests" in prompt and "road" in prompt  # ask at home, never for a road or public place
    assert "house_number" in llm_extractor.SCHEMA["properties"]["facts"]["required"]
    assert "at_home" in llm_extractor.SCHEMA["required"]


def test_the_schema_stays_inside_the_apis_limit_on_nullable_fields():
    # The API rejects a schema with more than 16 nullable or union-typed fields (it answered 400 when this reached 17).
    import json

    assert json.dumps(llm_extractor.SCHEMA).count('"anyOf"') <= 16


def test_an_unclear_answer_from_claude_leaves_the_rules_reading_alone():
    lines = [{"id": 1, "speaker": "caller", "text": "Papa ghar pe gir gaye hain", "t": 3}]
    base = extract(lines, [], "+919800000000")
    assert merge(base, {"category": "other_trauma", "at_home": "unclear", "facts": {}}, lines)["at_home"] is True


def test_claudes_reading_of_where_the_patient_is_decides_the_question():
    lines = [{"id": 1, "speaker": "caller", "text": "Dadi seedhiyon se gir gayi", "t": 3}]
    base = extract(lines, [], "+919800000000")
    assert base["at_home"] is None  # the rules can't tell from this sentence
    overlay = {"category": "other_trauma", "at_home": "home", "facts": {"location_text": "Shanti Nagar", "house_number": None}}
    at_home = merge(base, overlay, lines)
    assert [i["status"] for i in build_checklist(at_home) if i["key"] == "house_number"] == ["missing"]
    assert ask_next(at_home, build_checklist(at_home), lines)["key"] == "house_number"

    outside = merge(base, {**overlay, "at_home": "outside"}, lines)
    assert all(i["key"] != "house_number" for i in build_checklist(outside))

    given = merge(base, {**overlay, "facts": {"location_text": "Shanti Nagar", "house_number": "Flat 3B, 2nd floor"}}, lines)
    assert [i["value"] for i in build_checklist(given) if i["key"] == "house_number"] == ["Flat 3B, 2nd floor"]


def test_claude_can_correct_the_rules_when_the_patient_is_not_really_at_home():
    lines = [{"id": 1, "speaker": "caller", "text": "Main ghar pe hoon, bhai ka road pe accident hua hai", "t": 3}]
    base = extract(lines, [], "+919800000000")
    merged = merge(base, {"category": "road_traffic_injury", "at_home": "outside", "facts": {}}, lines)
    assert merged["at_home"] is False
    assert all(i["key"] != "house_number" for i in build_checklist(merged))


# --- the demo ------------------------------------------------------------------------------------------
def test_call_d_shows_the_house_number_being_suggested_asked_and_captured():
    session, events = run(Store(), "demo-child")
    asked = [e["key"] for e in events if e["type"] == "asknext.update"]
    assert "house_number" in asked
    assert session.extraction["facts"]["house_number"] == "Makaan number 14"
