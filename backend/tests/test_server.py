"""The server itself: it must start with no keys and no .env, and play a call over the WebSocket."""

from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)


def test_health_and_config_work_with_no_keys():
    assert client.get("/health").json()["status"] == "ok"
    config = client.get("/api/config").json()
    assert config["mode"] == "demo"
    assert config["verify_threshold"] == 5
    assert config["llm"]["model"] == "claude-opus-5-5"
    # Keys are reported as set or not set, never shown.
    assert set(config["stt"]) == {"provider", "env", "key_set"}


def test_the_six_demo_calls_are_listed_in_order():
    calls = client.get("/api/demo-calls").json()
    assert [c["letter"] for c in calls] == ["A", "B", "C", "D", "E", "F"]
    assert calls[0]["caller_phone"] == "+91 98000 00101"  # shown in full: every number here is made up


def test_a_call_plays_over_the_websocket_to_the_end():
    events = []
    with client.websocket_connect("/ws/call/demo-info?speed=8") as ws:
        while True:
            event = ws.receive_json()
            events.append(event)
            if event["type"] == "call.ended":
                break
    kinds = [e["type"] for e in events]
    assert kinds[0] == "call.meta"
    assert "transcript.partial" in kinds and "transcript.final" in kinds
    # A partial line always comes before its final version.
    assert kinds.index("transcript.partial") < kinds.index("transcript.final")
    last_flag = [e for e in events if e["type"] == "flag.update"][-1]
    assert last_flag["flag"] == "NON_EMERGENCY"


def test_an_unknown_call_gets_a_clear_error():
    with client.websocket_connect("/ws/call/nope") as ws:
        assert ws.receive_json()["type"] == "error"
