"""The call taker's actions, the Claude overlay, the settings loader, and the live call endpoint."""

import asyncio
import dataclasses

from fastapi.testclient import TestClient

from app import config, main
from app.main import app
from app.pipeline.extractor import extract, find_alerts
from app.pipeline.llm_extractor import merge
from app.pipeline.session import CallSession
from app.pipeline.speakers import cue, guess_speaker, realign, turn_guess
from app.report import build_report
from app.store import Store

from .test_calls import of, run

client = TestClient(app)


def wired(store: Store, call_id: str) -> CallSession:
    """A finished demo call, with the store's dispatch and watchlist hooks attached."""
    session, _ = run(store, call_id)
    session.on_dispatch = lambda s: store.create_incident(s.call_id, s.caller_phone, s.brief())
    session.on_prank = store.watchlist
    return session


# --- dispatch -------------------------------------------------------------------------------------
def test_dispatch_opens_an_incident_and_writes_the_hand_off_brief():
    store = Store()
    session = wired(store, "demo-accident")
    events = session.ero_action("dispatch", 38)
    outcome = of(events, "ero.update")[-1]["outcome"]
    assert outcome["type"] == "dispatched"
    assert outcome["incident"]["ambulance"]["status"] == "en_route"
    assert outcome["incident"]["incident_id"] in store.incidents
    brief = outcome["brief"]
    assert brief["category"] == "road_traffic_injury"
    assert "Shiv Mandir" in brief["location"]
    assert "Unconscious" in brief["risks"] and "Bleeding" in brief["risks"]
    assert brief["check_on_scene"] == ["Anyone trapped?"]
    assert session.actions[-1]["override"] is False


def test_dispatching_against_saarthis_suggestion_is_logged_as_an_override_with_its_reason():
    store = Store()
    session = wired(store, "demo-prank")
    assert session.flag["flag"] == "VERIFY"
    session.ero_action("dispatch", 52, reason="Caller sounded genuinely scared")
    entry = session.actions[-1]
    assert entry["override"] is True
    assert entry["saarthi_suggested"] == "VERIFY"
    assert entry["reason"] == "Caller sounded genuinely scared"
    assert session.flag["flag"] == "EMERGENCY"  # the call taker's decision stands


# --- the verify flow ------------------------------------------------------------------------------
def test_there_is_no_checking_question_step_any_more():
    session = wired(Store(), "demo-prank")
    assert session.ero_action("verify_passed", 50) == []
    assert session.ero_action("verify_failed", 50) == []
    assert session.actions == [] and session.flag["flag"] == "VERIFY"


def test_the_dispatcher_can_confirm_a_prank_which_sets_a_24_hour_watchlist():
    store = Store()
    session = wired(store, "demo-prank")
    phone = session.caller_phone
    before = store.history[phone]["prank_count"]
    events = session.ero_action("confirm_prank", 58)
    outcome = of(events, "ero.update")[-1]["outcome"]
    assert outcome["type"] == "prank" and outcome["watchlist_until"]
    assert store.history[phone]["prank_count"] == before + 1
    assert store.history[phone]["watchlist_until"] is not None


def test_a_confirmed_prank_never_blocks_a_later_danger_word():
    store = Store()
    session = wired(store, "demo-prank")
    session.ero_action("confirm_prank", 58)
    session.add_line("caller", "Sach mein, mere bhai behosh ho gaya hai", 70)
    assert session.flag["flag"] == "EMERGENCY"


def test_redirect_records_the_helpline():
    store = Store()
    session = wired(store, "demo-info")
    events = session.ero_action("redirect", 12)
    assert of(events, "ero.update")[-1]["outcome"] == {"type": "redirected", "t": 12, "to": "104 health helpline"}


def test_an_unknown_action_does_nothing():
    session = wired(Store(), "demo-info")
    assert session.ero_action("delete_everything", 5) == []
    assert session.actions == []


# --- Claude's answer laid over the rules ----------------------------------------------------------
LINES = [
    {"id": 1, "speaker": "ero", "text": "108 emergency, boliye", "t": 0, "low_conf": []},
    {"id": 2, "speaker": "caller", "text": "Mere pitaji ko seene mein dard ho raha hai, Gandhi Chowk ke paas", "t": 4, "low_conf": []},
]


def overlay(**changes) -> dict:
    base = {
        "category": "cardiovascular", "life_threat": True, "life_threat_reasons": ["chest pain"],
        "facts": {"patient_age": "elderly", "patients_count": 1, "location_text": "near Gandhi Chowk"},
        "unknown": [], "non_emergency_intent": False, "redirect_to": None, "is_follow_up": False,
        "contradictions": [], "vulnerability_signs": [], "summary": "Elderly man with chest pain near Gandhi Chowk.",
        "evidence": [{"field": "patient_age", "line_id": 2, "quote": "Mere pitaji"}, {"field": "patient_age", "line_id": 1, "quote": "boliye"}],
    }
    return {**base, **changes}


def test_claude_adds_facts_with_evidence_pointing_at_the_callers_line():
    merged = merge(extract(LINES, [], "+919800000777"), overlay(), LINES)
    assert merged["source"] == "claude"
    assert merged["facts"]["patient_age"] == "elderly"
    assert merged["evidence"]["patient_age"]["line_id"] == 2  # evidence on the call taker's line was ignored
    assert merged["evidence"]["patient_age"]["t"] == 4
    assert merged["triage_tier"] == "life_threatening"
    assert merged["summary"].startswith("Elderly man")


def test_claude_can_add_danger_but_never_remove_it():
    rules = extract(LINES, [], "+919800000777")
    assert find_alerts(LINES[1]["text"])[0]["tier"] == "danger"
    calm = overlay(life_threat=False, life_threat_reasons=[], non_emergency_intent=True, redirect_to="104 health helpline")
    merged = merge({**rules, "life_threat": True, "life_threat_reasons": ["chest pain"]}, calm, LINES)
    assert merged["life_threat"] is True
    assert merged["non_emergency_intent"] is False
    assert merged["redirect_to"] is None


def test_with_no_answer_from_claude_the_rules_stand():
    rules = extract(LINES, [], "+919800000777")
    assert merge(rules, None, LINES) is rules


def test_danger_words_in_devanagari_are_caught():
    assert find_alerts("मेरे पापा सांस नहीं ले रहे")[0]["tier"] == "danger"
    assert find_alerts("वो बेहोश हो गए हैं")[0]["tier"] == "danger"


# --- settings -------------------------------------------------------------------------------------
def test_placeholder_keys_from_env_example_count_as_not_set(monkeypatch):
    monkeypatch.setattr(config, "_load_env_file", lambda: None)  # ignore the developer's real .env
    monkeypatch.setenv("GNANI_API_KEY", "your-gnani-api-key-here")
    monkeypatch.setenv("ANTHROPIC_API_KEY", "")
    settings = config.load_settings()
    assert settings.stt_ready is False and settings.llm_ready is False
    assert "your-" not in str(settings.public())


# --- the live call endpoint -----------------------------------------------------------------------
def collect(ws, until: str) -> list[dict]:
    events = []
    while True:
        event = ws.receive_json()
        events.append(event)
        if event["type"] == until:
            return events


def test_a_live_call_runs_from_typed_lines_with_no_keys():
    with client.websocket_connect("/ws/live?language=hinglish") as ws:
        opening = collect(ws, "asknext.update")
        meta = opening[0]
        assert meta["type"] == "call.meta" and meta["live"] is True and meta["extractor"] == "rules"
        assert meta["stt_key_set"] is False

        ws.send_json({"type": "text", "speaker": "caller", "text": "Jaldi aao, mere papa saans nahi le rahe, Gandhi Chowk ke paas"})
        heard = collect(ws, "asknext.update")
        flag = [e for e in heard if e["type"] == "flag.update"][-1]
        assert flag["flag"] == "EMERGENCY" and flag["basis"] == "danger"
        assert any(e["type"] == "alert.critical" for e in heard)
        assert any(e["type"] == "form.update" and e["field"] == "location_text" and e["value"] == "near Gandhi Chowk" for e in heard)

        ws.send_json({"type": "action", "action": "dispatch"})
        done = collect(ws, "ero.update")
        assert done[-1]["outcome"]["type"] == "dispatched"

        ws.send_json({"type": "end"})
        assert collect(ws, "call.ended")[-1]["summary"]["flag"] == "EMERGENCY"
        report = collect(ws, "report.update")[-1]["report"]
        assert report["banner"]["ending"].startswith("Ambulance dispatched at")
        assert report["dispatch"]["dispatched"] is True
        assert report["caller_phone"].startswith("+91 ") and "X" not in report["caller_phone"]


# --- who is speaking, on one microphone -----------------------------------------------------------
def line(n: int, text: str, turn: int = 0, gap: float | None = 1.5) -> dict:
    return {"id": n, "speaker": "ero", "text": text, "t": n * 3, "turn": turn, "gap": gap, "low_conf": []}


def test_the_first_voice_is_the_dispatcher_unless_it_opens_with_hello():
    assert turn_guess(first=True, last_speaker=None, seconds_since_last=0) == "ero"
    assert realign([line(1, "Namaste")]) == {1: "ero"}
    assert realign([line(1, "Hello hello"), line(2, "Haan ji")]) == {1: "caller", 2: "ero"}  # "haan ji" answers the other person


def test_a_quick_answer_after_a_question_is_the_caller_even_with_no_pause():
    lines = [line(1, "108 emergency, boliye kya hua hai"), line(2, "Accident ho gaya hai"), line(3, "Kitne log hain"), line(4, "Teen", gap=0.3), line(5, "Station Road", gap=1.4)]
    assert realign(lines) == {1: "ero", 2: "caller", 3: "ero", 4: "caller", 5: "caller"}


def test_a_dispatcher_carrying_straight_on_is_still_the_dispatcher():
    lines = [line(1, "Mere papa gir gaye"), line(2, "Ghabraiye mat"), line(3, "seedha rehne do unko", gap=0.3)]
    assert realign(lines)[3] == "ero"


def test_whoever_answers_the_location_question_is_the_caller():
    lines = [line(1, "Aap kahan ho"), line(2, "Kya", gap=0.4)]  # on its wording alone "Kya" would read as a question
    assert realign(lines) == {1: "ero", 2: "caller"}
    lines = [line(1, "Ghar ka number kya hai"), line(2, "Bayalis", gap=0.4)]  # the house-number question counts too
    assert realign(lines) == {1: "ero", 2: "caller"}


def test_the_location_question_outranks_claude_and_claude_outranks_plain_turn_counting():
    lines = [line(1, "Hello", 0), line(2, "Achha theek", 1), line(3, "Aap kahan ho?", 2)]
    lines[1]["claude"] = "caller"
    lines[2]["claude"] = "caller"  # Claude got this one wrong
    labels = realign(lines)
    assert labels[3] == "ero"      # only the call taker asks where the caller is
    assert labels[2] == "caller"   # Claude's label stands where the wording says nothing


def test_a_caller_asking_where_the_ambulance_is_is_not_a_location_question():
    assert cue("Bhaiya ambulance kahan hai, abhi tak nahi aayi") == ("caller", 2)
    assert cue("Aap kahan ho?") == ("ero", 4)
    assert cue("108 emergency, boliye kya hua hai") == ("ero", 4)
    assert cue("Theek hai") is None


def labels(session: CallSession) -> list[str]:
    return [l["speaker"] for l in session.lines]


def test_once_the_location_is_asked_and_answered_no_label_ever_changes_again():
    session = CallSession("live-test", "+919800000777", {"prank_count": 0}, None)
    session.add_line("ero", "Hello hello", 0, turn=0)
    session.add_line("ero", "Haan ji", 3, turn=1, gap=1.5)
    assert labels(session) == ["caller", "ero"]
    # Before the location is asked, a label can still be corrected.
    events = session.set_overlay(overlay(facts={}, evidence=[], speakers=[{"line_id": 2, "speaker": "caller"}]))
    assert labels(session) == ["caller", "caller"] and [e["id"] for e in of(events, "transcript.relabel")] == [2]

    session.add_line("ero", "Aap kahan ho, exact jagah batao", 6, turn=2, gap=1.2)
    assert not session.speakers_settled  # asked, not answered yet
    session.add_line("ero", "Shanti Nagar mein", 9, turn=2, gap=0.3)
    assert labels(session) == ["caller", "caller", "ero", "caller"]  # the asker is the dispatcher, the teller is the caller
    assert session.speakers_settled

    # Claude now disagrees with every label. Nothing on screen moves.
    wrong = [{"line_id": i, "speaker": "call_taker" if l == "caller" else "caller"} for i, l in enumerate(labels(session), 1)]
    events = session.set_overlay(overlay(facts={}, evidence=[], speakers=wrong))
    assert labels(session) == ["caller", "caller", "ero", "caller"]
    assert of(events, "transcript.relabel") == []

    # A later line is labelled once, as it is spoken, and then it is final too.
    events = session.add_line("ero", "Kya koi behosh hai", 12, turn=3, gap=1.3)
    assert of(events, "transcript.final")[0]["speaker"] == "ero" and of(events, "transcript.relabel") == []
    events = session.set_overlay(overlay(facts={}, evidence=[], speakers=[{"line_id": 5, "speaker": "caller"}]))
    assert labels(session)[4] == "ero" and of(events, "transcript.relabel") == []


def test_a_caller_asking_where_the_ambulance_is_does_not_settle_the_roles():
    session = CallSession("live-test", "+919800000777", {"prank_count": 0}, None)
    session.add_line("ero", "Bhaiya ambulance kahan hai, abhi tak nahi aayi", 0, turn=0)
    session.add_line("ero", "Das minute mein pahunch jayegi", 3, turn=1, gap=1.2)
    assert labels(session) == ["caller", "ero"]
    assert not session.speakers_settled


def test_turns_alternate_after_a_pause_and_continue_without_one():
    assert turn_guess(False, "ero", seconds_since_last=2.5) == "caller"
    assert turn_guess(False, "caller", seconds_since_last=2.5) == "ero"
    assert turn_guess(False, "caller", seconds_since_last=0.4) == "caller"  # same person carrying on


def test_wording_overrides_the_turn_guess():
    assert guess_speaker("Kya koi behosh hai?", default="caller") == "ero"          # a question, despite the danger word
    assert guess_speaker("Aap kahan ho, exact jagah batao", default="caller") == "ero"
    assert guess_speaker("Mere papa saans nahi le rahe", default="ero") == "caller"
    assert guess_speaker("Bhaiya ambulance kahan hai, abhi tak nahi aayi", default="ero") == "caller"
    assert guess_speaker("Theek hai", default="caller") == "caller"                  # unclear: keep the turn guess


def test_claude_can_move_a_line_to_the_right_speaker():
    session = CallSession("live-test", "+919800000777", {"prank_count": 0}, None)
    session.add_line("ero", "Namaste", 0, turn=0)
    session.add_line("ero", "Woh behosh pade hain", 4, turn=0)   # same turn, so it was labelled as the call taker
    session.lines[1]["speaker"] = "ero"                            # (forcing the wrong label, as a quick exchange would)
    session.extraction = session._extract()
    fix = overlay(facts={}, evidence=[], speakers=[{"line_id": 1, "speaker": "call_taker"}, {"line_id": 2, "speaker": "caller"}])
    session.set_overlay(fix)
    assert [l["speaker"] for l in session.lines] == ["ero", "caller"]
    assert session.extraction["facts"]["conscious"] is False
    assert session.flag["flag"] == "EMERGENCY" and session.flag["basis"] == "danger"


def test_live_lines_with_no_speaker_given_are_labelled_automatically():
    with client.websocket_connect("/ws/live") as ws:
        collect(ws, "asknext.update")
        ws.send_json({"type": "text", "text": "108 emergency, boliye kya hua hai"})
        assert collect(ws, "transcript.final")[-1]["speaker"] == "ero"
        ws.send_json({"type": "text", "text": "Jaldi aao, accident ho gaya hai"})
        assert next(e for e in collect(ws, "asknext.update") if e["type"] == "transcript.final")["speaker"] == "caller"


# --- the call report ------------------------------------------------------------------------------
def test_report_for_a_dispatched_emergency():
    store = Store()
    session = wired(store, "demo-accident")
    session.ero_action("dispatch", 38)
    report = build_report(session, "Call A · Road accident", "hi-en")
    assert report["banner"]["flag"] == "EMERGENCY"
    assert report["banner"]["ending"] == "Ambulance dispatched at 0:38"
    assert report["dispatch"] == {**report["dispatch"], "dispatched": True, "t": 38, "location_t": 19, "core_filled": 5, "core_total": 5}
    assert report["distress"]["level"] == "Panicked" and report["distress"]["peak_t"] == 3
    assert "Calmer from" in report["distress"]["note"]
    # Panicked at first, a little steadier while giving the location, panicked again, then calm after instructions.
    assert [b["level"] for b in report["timeline"]["bands"]] == ["panicked", "stressed", "panicked", "calm"]
    assert report["timeline"]["bands"][0]["from"] == 3 and report["timeline"]["bands"][-1]["from"] == 63
    labels = [m["label"] for m in report["timeline"]["markers"]]
    assert "Location captured" in labels and "Dispatched" in labels
    assert any(c["label"] == "Landmark" and c["t"] == 19 for c in report["captured"])
    assert len(report["transcript"]) == 15
    assert report["summary"].endswith("Ambulance dispatched at 0:38.")


def test_report_for_a_confirmed_prank_reads_as_inconsistent():
    store = Store()
    session = wired(store, "demo-prank")
    session.ero_action("confirm_prank", 56)
    report = build_report(session, None, "hi-en")
    assert report["banner"]["flag"] == "VERIFY"
    assert "Confirmed as a prank" in report["banner"]["ending"]
    assert report["distress"]["level"] == "Inconsistent"
    assert report["dispatch"]["dispatched"] is False
    assert [h["flag"] for h in report["triage"]["history"]] == ["EMERGENCY", "VERIFY"]
    assert report["triage"]["score"] == 10
    assert any(m["label"] == "Laughter" for m in report["timeline"]["markers"])
    assert [a["action"] for a in report["actions"]] == ["confirm_prank"]


def test_report_for_a_dropped_call_says_so():
    session = wired(Store(), "demo-dropped")
    report = build_report(session, None, "hi-en", dropped=True)
    assert report["dropped"] is True
    assert "line dropped at 0:22" in report["banner"]["ending"]
    assert any(m["label"] == "Line dropped" for m in report["timeline"]["markers"])


def test_the_microphone_reports_key_not_set_instead_of_failing():
    with client.websocket_connect("/ws/live") as ws:
        collect(ws, "asknext.update")
        ws.send_json({"type": "mic.start"})
        status = collect(ws, "stt.status")[-1]
        assert status["ok"] is False and status["code"] == "key_not_set"
        assert "GNANI_API_KEY" in status["message"]


# --- speech-to-text dropping in the middle of a call ----------------------------------------------
class FakeGnani:
    """Stands in for Gnani. Each connection hears one line; connections listed in `dies` then drop."""

    made: list["FakeGnani"] = []
    dies: set[int] = set()
    heard = ["108 emergency, boliye kya hua hai?", "Accident ho gaya hai, ek aadmi behosh hai"]

    def __init__(self, api_key: str, language: str = "hinglish") -> None:
        self.n = len(FakeGnani.made)
        FakeGnani.made.append(self)
        self.close_code = None
        self._closed = asyncio.Event()

    async def connect(self) -> None:
        pass

    async def send_audio(self, pcm: bytes) -> None:
        pass

    async def events(self):
        yield {"type": "speech_start"}
        yield {"type": "transcript", "text": self.heard[self.n % 2], "audio_duration_ms": 900}
        if self.n in self.dies:
            raise ConnectionError("no close frame received or sent")
        await self._closed.wait()

    async def close(self) -> None:
        self._closed.set()


def live_with_fake_gnani(monkeypatch, dies: set[int]) -> None:
    FakeGnani.made, FakeGnani.dies = [], dies
    monkeypatch.setattr(main, "settings", dataclasses.replace(main.settings, gnani_api_key="test-key"))
    monkeypatch.setattr(main, "GnaniStream", FakeGnani)


def test_speech_to_text_reconnects_by_itself_when_the_connection_drops(monkeypatch):
    live_with_fake_gnani(monkeypatch, dies={0})
    statuses, lines = [], []
    with client.websocket_connect("/ws/live") as ws:
        ws.send_json({"type": "mic.start"})
        while len(lines) < 2:
            event = ws.receive_json()
            if event["type"] == "stt.status":
                statuses.append(event)
            elif event["type"] == "transcript.final":
                lines.append(event["text"])
        assert main._open["stt_streams"] == 1  # the dropped connection was let go, the new one is in use
    assert len(FakeGnani.made) == 2
    assert lines == FakeGnani.heard  # the call carried on: the line after the drop arrived
    assert all(s["ok"] for s in statuses)  # the dispatcher is never shown an error
    assert any(s.get("reconnecting") for s in statuses)
    assert main._open == {"live_calls": 0, "stt_streams": 0}


def test_speech_to_text_that_keeps_dropping_gives_up_with_a_plain_message(monkeypatch):
    live_with_fake_gnani(monkeypatch, dies={0, 1, 2, 3, 4, 5})
    monkeypatch.setattr(main, "STT_RECONNECT_TRIES", 1)
    with client.websocket_connect("/ws/live") as ws:
        ws.send_json({"type": "mic.start"})
        while True:
            event = ws.receive_json()
            if event["type"] == "stt.status" and not event["ok"]:
                break
    assert "could not get it back" in event["message"]
    assert "Error" not in event["message"] and "type lines" not in event["message"]
    assert main._open == {"live_calls": 0, "stt_streams": 0}
