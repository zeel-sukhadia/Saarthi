"""Unit tests for the flag engine: one test per rule in the project spec (sections 9.3 and 14.8)."""

from app.pipeline.flag import EMERGENCY, LINKED, NON_EMERGENCY, VERIFY, FlagState, Signals, decide_flag, suspicion_score

DANGER = [{"phrase": "saans nahi", "t": 8}]
OPEN_INCIDENT = {"incident_id": "108-4821"}


def flag(signals: Signals, state: FlagState | None = None, threshold: int = 5) -> dict:
    return decide_flag(signals, state or FlagState(), threshold)


# --- Rule 4: the default --------------------------------------------------------------------------
def test_a_call_starts_as_an_emergency_by_default():
    result = flag(Signals())
    assert result["flag"] == EMERGENCY
    assert result["basis"] == "default"


# --- Rule 1: danger always wins -------------------------------------------------------------------
def test_danger_word_makes_it_an_emergency():
    result = flag(Signals(danger_hits=DANGER, caller_spoke=True))
    assert result["flag"] == EMERGENCY
    assert result["basis"] == "danger"


def test_prank_history_number_saying_saans_nahi_is_still_an_emergency():
    result = flag(Signals(danger_hits=DANGER, prior_pranks=4, caller_spoke=True))
    assert result["flag"] == EMERGENCY
    assert any("Dispatch anyway" in r["text"] for r in result["reasons"])


def test_danger_beats_a_score_far_over_the_threshold():
    signals = Signals(
        danger_hits=DANGER, caller_spoke=True, prior_pranks=9, laughter_t=5,
        contradictions=[{"text": "x", "t": 1}, {"text": "y", "t": 2}, {"text": "z", "t": 3}],
    )
    result = flag(signals)
    assert result["score"] >= 5
    assert result["flag"] == EMERGENCY


def test_danger_beats_non_emergency_intent():
    result = flag(Signals(life_threat=True, life_threat_reasons=["unconscious"], non_emergency_intent=True, caller_spoke=True))
    assert result["flag"] == EMERGENCY


# --- Rule 2: non-emergency ------------------------------------------------------------------------
def test_clear_non_emergency_intent_with_no_danger():
    result = flag(Signals(non_emergency_intent=True, category="info_query", redirect_to="104 health helpline", caller_spoke=True))
    assert result["flag"] == NON_EMERGENCY
    assert result["redirect_to"] == "104 health helpline"


# --- Rule 3: verify -------------------------------------------------------------------------------
def test_score_at_threshold_asks_to_verify():
    signals = Signals(caller_spoke=True, laughter_t=42, contradictions=[{"text": "Location changed", "t": 24}])
    result = flag(signals)
    assert result["score"] == 5
    assert result["flag"] == VERIFY
    assert "checking_questions" not in result  # Saarthi shows its doubts; it never tells the dispatcher to quiz the caller
    assert any("dispatch anyway" in r["text"].lower() for r in result["reasons"])


def test_history_alone_cannot_reach_the_threshold():
    signals = Signals(caller_spoke=True, prior_pranks=50, facts_filled=1)
    score, _ = suspicion_score(signals)
    assert score == 3
    assert flag(signals)["flag"] == EMERGENCY


def test_a_child_or_distressed_caller_lowers_suspicion():
    base = Signals(caller_spoke=True, laughter_t=10, contradictions=[{"text": "x", "t": 5}])
    vulnerable = Signals(caller_spoke=True, laughter_t=10, contradictions=[{"text": "x", "t": 5}], vulnerability_signs=[{"text": "Child's voice", "t": 4}])
    assert suspicion_score(base)[0] == 5
    assert suspicion_score(vulnerable)[0] == 3
    assert flag(base)["flag"] == VERIFY
    assert flag(vulnerable)["flag"] == EMERGENCY


def test_a_silent_call_asks_to_verify_with_a_callback_reason():
    result = flag(Signals(anyone_spoke=True, caller_spoke=False, quiet_seconds=12, call_seconds=15))
    assert result["flag"] == VERIFY
    assert any("call back" in r["text"].lower() for r in result["reasons"])


def test_a_call_that_has_only_just_started_is_not_silent():
    assert flag(Signals(anyone_spoke=True, caller_spoke=False, quiet_seconds=4, call_seconds=6))["flag"] == EMERGENCY


def test_a_call_nobody_has_spoken_on_yet_is_not_a_silent_line():
    # A live call where the microphone is still being allowed, or the dispatcher hasn't answered yet.
    assert flag(Signals(anyone_spoke=False, caller_spoke=False, quiet_seconds=40, call_seconds=40))["flag"] == EMERGENCY


def test_the_dispatcher_talking_does_not_count_as_a_silent_line():
    assert flag(Signals(anyone_spoke=True, caller_spoke=False, quiet_seconds=2, call_seconds=25))["flag"] == EMERGENCY


def test_vague_after_thirty_seconds_adds_points_but_is_not_enough_alone():
    signals = Signals(caller_spoke=True, call_seconds=31, facts_filled=0)
    assert suspicion_score(signals)[0] == 2
    assert flag(signals)["flag"] == EMERGENCY


def test_the_score_never_goes_below_zero():
    assert suspicion_score(Signals(vulnerability_signs=[{"text": "Caller is crying", "t": 3}]))[0] == 0


# --- Rule 0: linked -------------------------------------------------------------------------------
def test_a_follow_up_on_an_open_incident_is_linked():
    result = flag(Signals(is_follow_up=True, open_incident=OPEN_INCIDENT, caller_spoke=True))
    assert result["flag"] == LINKED


def test_a_follow_up_with_new_danger_is_an_emergency_not_linked():
    result = flag(Signals(is_follow_up=True, open_incident=OPEN_INCIDENT, danger_hits=DANGER, caller_spoke=True))
    assert result["flag"] == EMERGENCY


def test_a_follow_up_with_no_open_incident_is_not_linked():
    assert flag(Signals(is_follow_up=True, open_incident=None, caller_spoke=True))["flag"] == EMERGENCY


# --- never steps down from red on its own ---------------------------------------------------------
def test_default_red_may_move_to_verify_on_its_own():
    state = FlagState()
    flag(Signals(), state)
    result = flag(Signals(caller_spoke=True, laughter_t=3, contradictions=[{"text": "x", "t": 2}]), state)
    assert result["flag"] == VERIFY


def test_danger_red_never_steps_down_on_its_own():
    state = FlagState()
    assert flag(Signals(danger_hits=DANGER, caller_spoke=True), state)["flag"] == EMERGENCY
    # The danger signal is withdrawn and the caller now sounds like a non-emergency.
    later = flag(Signals(non_emergency_intent=True, category="info_query", caller_spoke=True), state)
    assert later["flag"] == EMERGENCY
    assert later["pending_suggestion"] == NON_EMERGENCY
    assert "Confirm to step down" in later["reasons"][0]["text"]


def test_danger_red_steps_down_once_the_call_taker_confirms():
    state = FlagState()
    flag(Signals(danger_hits=DANGER, caller_spoke=True), state)
    state.confirmed_downgrade = True
    later = flag(Signals(non_emergency_intent=True, category="info_query", caller_spoke=True), state)
    assert later["flag"] == NON_EMERGENCY


def test_the_flag_moves_up_to_red_on_its_own():
    state = FlagState()
    doubtful = Signals(caller_spoke=True, laughter_t=3, contradictions=[{"text": "x", "t": 2}])
    assert flag(doubtful, state)["flag"] == VERIFY
    doubtful.danger_hits = DANGER
    assert flag(doubtful, state)["flag"] == EMERGENCY


def test_a_flag_set_by_the_call_taker_holds_until_a_danger_signal():
    state = FlagState(locked=VERIFY)
    assert flag(Signals(caller_spoke=True), state)["flag"] == VERIFY
    assert flag(Signals(caller_spoke=True, danger_hits=DANGER), state)["flag"] == EMERGENCY


def test_the_threshold_is_configurable():
    signals = Signals(caller_spoke=True, laughter_t=3)
    assert flag(signals, threshold=5)["flag"] == EMERGENCY
    assert flag(signals, threshold=3)["flag"] == VERIFY
