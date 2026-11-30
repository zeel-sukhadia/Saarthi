"""End-to-end tests: each scripted demo call is run through the whole pipeline (project spec, 14.6 and 14.8)."""

import pytest

from app.pipeline.session import CallSession
from app.store import Store, script_end


@pytest.fixture()
def store() -> Store:
    return Store()


def run(store: Store, call_id: str, until: float | None = None) -> tuple[CallSession, list[dict]]:
    """Plays a script through a session, in time order, with a tick every second like the real playback."""
    script = store.scripts[call_id]
    phone = script["caller_phone"]
    session = CallSession(
        call_id=call_id,
        caller_phone=phone,
        history=store.history_for(phone),
        open_incident=None if script.get("ignore_open_incident") else store.open_incident_for(phone),
        on_link_facts=store.add_facts,
    )
    end = script_end(script) if until is None else until
    timeline: list[tuple[float, int, str, dict]] = []
    for line in script["lines"]:
        timeline.append((line["t"], 1, "line", line))
    for ev in script["audio_events"]:
        timeline.append((ev["t"], 0, "audio", ev))
    for second in range(1, int(end) + 1):
        timeline.append((second, 2, "tick", {}))
    events = session.start()
    for t, _, kind, item in sorted(timeline, key=lambda x: (x[0], x[1])):
        if t > end:
            break
        if kind == "line":
            events += session.add_line(item["speaker"], item["text"], item["t"], low_conf=item.get("low_conf"))
        elif kind == "audio":
            events += session.add_audio_event(item["type"], item["t"], item.get("note"))
        else:
            events += session.tick(t)
    if script.get("drop_at") is not None:
        events += session.drop(script["drop_at"])
    return session, events


def of(events: list[dict], kind: str) -> list[dict]:
    return [e for e in events if e["type"] == kind]


# --- Call A: a real emergency ---------------------------------------------------------------------
def test_call_a_is_an_emergency_from_the_first_danger_words(store):
    session, events = run(store, "demo-accident")
    assert session.flag["flag"] == "EMERGENCY"
    assert session.flag["basis"] == "danger"
    assert [h["flag"] for h in session.flag_history] == ["EMERGENCY"]
    danger = [a for a in of(events, "alert.critical") if a["tier"] == "danger"]
    assert danger[0]["t"] == 8 and "saans nahi" in danger[0]["phrase"].lower()


def test_call_a_fills_the_form(store):
    session, _ = run(store, "demo-accident")
    facts = session.extraction["facts"]
    assert session.extraction["category"] == "road_traffic_injury"
    assert session.extraction["triage_tier"] == "life_threatening"
    assert facts["patients_count"] == 2
    assert facts["location_text"] == "under MG Road flyover"
    assert facts["landmark"] == "opp. Shiv Mandir"
    assert facts["conscious"] is False
    assert facts["breathing"] == "abnormal"
    assert facts["bleeding"] is True
    assert facts["vehicles"] == "bike, car"
    assert facts["trapped"] is None


def test_call_a_links_every_field_to_its_evidence(store):
    session, _ = run(store, "demo-accident")
    evidence = session.extraction["evidence"]
    assert evidence["landmark"]["t"] == 19 and "Shiv Mandir" in evidence["landmark"]["quote"]
    assert evidence["landmark"]["confidence"] == 0.58
    assert evidence["patients_count"]["t"] == 14
    assert evidence["bleeding"]["t"] == 45


def test_call_a_checklist_ends_with_only_trapped_missing(store):
    session, _ = run(store, "demo-accident")
    missing = [i["key"] for i in session.checklist if i["status"] == "missing"]
    assert missing == ["trapped"]


def test_call_a_asks_the_right_question_at_each_moment_and_never_repeats(store):
    session, events = run(store, "demo-accident")
    prompts = [e["key"] for e in of(events, "asknext.update")]
    asked = [k for k in prompts if k]
    # Location first, then consciousness (breathing was already said at 0:08), then bleeding, then trapped.
    assert asked == ["location", "conscious", "bleeding", "trapped"]
    assert len(asked) == len(set(asked))
    # Saarthi stays quiet before the caller speaks, and each time the call taker asks the question himself.
    assert prompts[0] is None
    assert prompts == [None, "location", None, "conscious", None, "bleeding", None, "trapped"]
    # "Anyone trapped?" was never asked on this call, so that prompt is still up at the end.
    assert session.ask["key"] == "trapped"


def test_call_taker_questions_do_not_count_as_facts(store):
    session, _ = run(store, "demo-accident", until=28)  # the call taker has just asked "Kya koi behosh hai?"
    assert session.extraction["facts"]["conscious"] is None


# --- Call B: a changing story ---------------------------------------------------------------------
def test_call_b_moves_from_default_red_to_verify(store):
    session, _ = run(store, "demo-prank")
    assert [h["flag"] for h in session.flag_history] == ["EMERGENCY", "VERIFY"]
    assert session.flag["flag"] == "VERIFY"
    assert "checking_questions" not in session.flag
    assert not any("colour" in l["text"].lower() for l in session.lines)  # the old checking question is gone for good


def test_call_b_score_adds_up(store):
    session, _ = run(store, "demo-prank")
    assert len(session.extraction["contradictions"]) == 2
    assert session.flag["score"] == 10  # 2 contradictions (4) + laughter (3) + prank history capped (3)
    assert session.flag["threshold"] == 5


def test_call_b_would_still_be_an_emergency_if_the_caller_named_a_danger(store):
    session, _ = run(store, "demo-prank")
    session.add_line("caller", "Mere papa saans nahi le rahe", 60)
    assert session.flag["flag"] == "EMERGENCY"


# --- Call C: an information request ---------------------------------------------------------------
def test_call_c_is_a_non_emergency_with_a_redirect(store):
    session, events = run(store, "demo-info")
    assert session.flag["flag"] == "NON_EMERGENCY"
    assert session.flag["redirect_to"] == "104 health helpline"
    assert session.checklist == []
    assert of(events, "asknext.update")[-1]["key"] is None


# --- Call D: a child caller -----------------------------------------------------------------------
def test_call_d_a_child_is_never_treated_as_a_prank(store):
    session, _ = run(store, "demo-child")
    assert [h["flag"] for h in session.flag_history] == ["EMERGENCY"]
    assert session.flag["basis"] == "danger"
    assert session.extraction["facts"]["conscious"] is False
    assert session.extraction["vulnerability_signs"]
    assert session.flag["score"] == 0


def test_call_d_pata_nahi_is_not_asked_again(store):
    session, events = run(store, "demo-child")
    breathing = next(i for i in session.checklist if i["key"] == "breathing")
    assert breathing["status"] == "unknown"
    asked = [e["key"] for e in of(events, "asknext.update")]
    assert asked.count("breathing") == 1  # suggested once, then dropped after "pata nahi"
    assert session.ask is None or session.ask["key"] != "breathing"


def test_call_d_a_plain_answer_to_where_becomes_the_landmark(store):
    session, _ = run(store, "demo-child")
    assert "Sharma kirana store" in session.extraction["facts"]["landmark"]


# --- Call E: a follow-up --------------------------------------------------------------------------
def test_call_e_links_to_the_open_incident_and_adds_the_new_fact(store):
    session, events = run(store, "demo-followup")
    assert session.flag["flag"] == "LINKED"
    link = of(events, "link.update")[-1]
    assert link["incident_id"] == "108-4821"
    assert link["ambulance"]["eta_min"] == 4
    assert any(f["field"] == "conscious" and f["value"] is True for f in link["new_facts"])
    added = store.incidents["108-4821"]["added_facts"]
    assert any(f["field"] == "conscious" and f["value"] is True for f in added)


# --- Call F: a dropped call -----------------------------------------------------------------------
def test_call_f_keeps_what_was_captured_when_the_line_drops(store):
    session, events = run(store, "demo-dropped")
    dropped = of(events, "call.dropped")[0]
    summary = dropped["captured_summary"]
    assert dropped["t"] == 22
    assert summary["flag"] == "EMERGENCY"
    assert summary["category"] == "road_traffic_injury"
    assert summary["patients_count"] == 2
    assert "Shiv Mandir" in summary["location"]
    assert summary["critical_words"]


# --- across all calls -----------------------------------------------------------------------------
@pytest.mark.parametrize("call_id", ["demo-accident", "demo-prank", "demo-info", "demo-child", "demo-followup", "demo-dropped"])
def test_every_call_reaches_its_expected_flag(store, call_id):
    session, _ = run(store, call_id)
    assert session.flag["flag"] == store.scripts[call_id]["expected_flag"]


def test_events_are_only_sent_when_something_changes(store):
    _, events = run(store, "demo-accident")
    flags = of(events, "flag.update")
    assert all(a != b for a, b in zip(flags, flags[1:]))
