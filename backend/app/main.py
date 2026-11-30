"""The Saarthi server.

One process serves everything on one port: the API, the call WebSockets, and the built frontend.
That keeps the Docker setup to a single container and a single address (http://localhost:3000).

Two kinds of call run through the same pipeline (app/pipeline/session.py):
  /ws/call/{id}   a scripted demo call, played in real time (no keys needed)
  /ws/live        a live call: microphone audio through Gnani, or lines typed by hand
"""

from __future__ import annotations

import asyncio
import contextlib
import itertools
import json
import logging
from pathlib import Path

from fastapi import FastAPI, HTTPException, WebSocket, WebSocketDisconnect
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

from .config import load_settings
from .pipeline.llm_extractor import ClaudeExtractor
from .pipeline.session import CallSession
from .pipeline.speakers import SAME_SPEAKER_GAP_S, turn_guess
from .playback import play
from .report import build_report
from .store import Store, mask_phone, random_phone, script_end
from .stt.gnani import LANGUAGES, GnaniError, GnaniStream

settings = load_settings()
store = Store()
app = FastAPI(title="Saarthi", version="0.3.0")

# The built frontend: baked into the image at backend/static, or the local Vite build during development.
_HERE = Path(__file__).resolve().parent
STATIC_DIR = next((p for p in (_HERE.parent / "static", _HERE.parent.parent / "frontend" / "dist") if (p / "index.html").exists()), None)

_live_calls = itertools.count(1)
log = logging.getLogger("uvicorn.error")  # shows up in the server's own log

# Reconnecting to speech-to-text in the middle of a call.
STT_RECONNECT_TRIES = 4        # attempts each time the connection drops
STT_SHORT_LIVED_S = 10         # a connection that lasts less than this counts as a failed one
STT_BACKLOG_BYTES = 16000 * 2 * 8  # keep at most the last 8 seconds of audio while reconnecting


def report_event(session: CallSession, title: str | None, language: str, dropped: bool = False) -> dict:
    report = build_report(session, title, language, dropped)
    return {"type": "report.update", "report": {**report, "caller_phone": mask_phone(report["caller_phone"])}}


class Channel:
    """Sends events to one browser. Several tasks send at once (playback, clock, Claude), so sends take turns."""

    def __init__(self, ws: WebSocket) -> None:
        self.ws = ws
        self.open = True
        self._lock = asyncio.Lock()

    async def send(self, event: dict) -> None:
        if not self.open:
            return
        async with self._lock:
            try:
                await self.ws.send_json(event)
            except Exception:  # noqa: BLE001 - the browser went away; nothing more to send
                self.open = False

    async def emit(self, events: list[dict]) -> None:
        for event in events:
            await self.send(event)


def new_session(call_id: str, phone: str, link_to_open_incident: bool = True) -> CallSession:
    return CallSession(
        call_id=call_id,
        caller_phone=phone,
        history=store.history_for(phone),
        open_incident=store.open_incident_for(phone) if link_to_open_incident else None,
        threshold=settings.verify_threshold,
        on_link_facts=store.add_facts,
        on_dispatch=lambda s: store.create_incident(s.call_id, s.caller_phone, s.brief()),
        on_prank=store.watchlist,
    )


def meta_event(session: CallSession, **extra) -> dict:
    history = session.history
    return {
        "type": "call.meta",
        "call_id": session.call_id,
        "caller_phone": mask_phone(session.caller_phone),
        "history": {"prank_count": history["prank_count"], "last_calls": history["last_calls"], "watchlist_until": history["watchlist_until"]},
        "stt_key_set": settings.stt_ready,
        "llm_key_set": settings.llm_ready,
        **extra,
    }


# How many live calls and speech-to-text connections are open right now. Shown by /health, so a
# connection that was not cleaned up after a call is easy to spot.
_open = {"live_calls": 0, "stt_streams": 0}


@app.get("/health")
def health() -> dict:
    return {"status": "ok", **_open}


@app.get("/api/config")
def config() -> dict:
    return {**settings.public(), "languages": list(LANGUAGES)}


@app.get("/api/demo-calls")
def demo_calls() -> list[dict]:
    return store.demo_calls()


@app.get("/api/incidents")
def incidents() -> list[dict]:
    return [{**i, "caller_phone": mask_phone(i["caller_phone"])} for i in store.incidents.values()]


# ---------------------------------------------------------------------------------- demo calls
@app.websocket("/ws/call/{call_id}")
async def call_socket(ws: WebSocket, call_id: str, speed: float = 1.0) -> None:
    """Plays one scripted call. The call taker's buttons work on it just as they do on a live call."""
    await ws.accept()
    channel = Channel(ws)
    script = store.scripts.get(call_id)
    if script is None:
        await channel.send({"type": "error", "message": f"No demo call named “{call_id}”."})
        await ws.close()
        return

    session = new_session(call_id, script["caller_phone"], link_to_open_incident=not script.get("ignore_open_incident"))
    await channel.send(meta_event(session, letter=script["letter"], title=script["title"], language=script["language"], live=False, extractor="rules"))

    loop = asyncio.get_running_loop()
    stop = asyncio.Event()
    speed = min(max(speed, 0.5), 8.0)
    end = script_end(script)
    started = loop.time()
    title = f"Call {script['letter']} · {script['title']}"
    dropped = script.get("drop_at") is not None
    over = False

    async def run() -> None:
        nonlocal over
        await play(script, session, channel.send, speed=speed, stop=stop)
        if not stop.is_set():
            over = True
            await channel.send(report_event(session, title, script["language"], dropped))

    player = asyncio.create_task(run())
    try:
        while True:
            message = await ws.receive_json()
            if message.get("type") == "control" and message.get("action") == "stop":
                stop.set()
            elif message.get("type") == "action":
                t = min(end, (loop.time() - started) * speed)
                await channel.emit(session.ero_action(str(message.get("action")), t, message.get("reason")))
                if over:  # a decision made after the call ended belongs in the report too
                    await channel.send(report_event(session, title, script["language"], dropped))
    except (WebSocketDisconnect, RuntimeError):
        pass
    finally:
        channel.open = False
        stop.set()
        player.cancel()
        with contextlib.suppress(asyncio.CancelledError, Exception):
            await player


# ---------------------------------------------------------------------------------- live calls
@app.websocket("/ws/live")
async def live_socket(ws: WebSocket, language: str = "hinglish") -> None:
    """A live call. The browser sends microphone audio (binary, 16 kHz 16-bit mono) and small JSON messages:

    {"type": "mic.start"} / {"type": "mic.stop"}     start or pause speech-to-text
    {"type": "text", "speaker": ..., "text": ...}    a line typed by hand (testing only; the screen has no typing box)

    Spoken lines are labelled caller or call taker automatically (see pipeline/speakers.py).
    {"type": "action", "action": ..., "reason": ...} a call taker's button
    {"type": "end"}                                  hang up
    """
    await ws.accept()
    channel = Channel(ws)
    loop = asyncio.get_running_loop()
    started = loop.time()
    now = lambda: round(loop.time() - started, 1)  # noqa: E731

    session = new_session(f"live-{next(_live_calls)}", random_phone(), link_to_open_incident=False)
    claude = ClaudeExtractor(settings.anthropic_api_key, settings.llm_model) if settings.llm_ready else None
    language = language if language in LANGUAGES else "hinglish"
    await channel.send(meta_event(session, letter="LIVE", title="Live call", language=language, live=True, extractor="claude" if claude else "rules"))
    await channel.send({"type": "call.started", "call_id": session.call_id, "duration_s": 0, "speed": 1})
    await channel.emit(session.start())

    speaker = "caller"  # only for lines typed by hand; spoken lines are labelled automatically
    last_speaker: str | None = None
    last_end = 0.0
    turn = 0  # which turn of the conversation we are in; turns alternate between the two speakers
    stream: GnaniStream | None = None
    listening = False     # speech-to-text has been started for this call
    reconnecting = False  # the connection to Gnani dropped and is being opened again
    backlog = bytearray() # audio that arrived while reconnecting
    stt_error: str | None = None  # the last error Gnani reported, for the server log
    pending: dict | None = None  # the utterance Gnani is hearing right now
    ended = False
    ended_at = 0.0
    dirty = asyncio.Event()
    tasks: list[asyncio.Task] = []

    async def add_line(who: str, text: str, t_start: float, at_turn: int | None = None, gap: float | None = None) -> None:
        text = " ".join(text.split())
        if not text or ended:
            return
        await channel.emit(session.add_line(who if who in ("caller", "ero") else "caller", text, t_start, now(), turn=at_turn, gap=gap))
        dirty.set()

    async def ticker() -> None:
        while not ended:
            await asyncio.sleep(1)
            await channel.send({"type": "clock", "t": now()})
            await channel.emit(session.tick(now()))

    async def claude_worker() -> None:
        assert claude is not None
        while True:
            await dirty.wait()
            await asyncio.sleep(0.3)  # let lines that arrive together go in one request
            dirty.clear()
            lines = list(session.lines)
            if not any(l["speaker"] == "caller" for l in lines):
                continue
            await channel.send({"type": "extractor.status", "source": "claude", "busy": True, "error": None})
            result = await claude.extract(lines)
            if result is not None:
                await channel.emit(session.set_overlay(result))
            await channel.send({"type": "extractor.status", "source": "claude" if result is not None else "rules", "busy": False, "error": claude.last_error})

    async def read_stt(s: GnaniStream) -> str:
        """Handles everything one Gnani connection sends. Returns, with the reason, when that connection ends."""
        nonlocal pending, last_speaker, last_end, turn, stt_error
        try:
            async for event in s.events():
                kind = event.get("type")
                if kind == "speech_start":
                    # A new utterance. After a pause it starts a new turn; without one, the same person is carrying on.
                    started_at = now()
                    gap = started_at - last_end
                    at_turn = turn + 1 if session.lines and gap >= SAME_SPEAKER_GAP_S else turn
                    guess = turn_guess(not session.lines, last_speaker, gap)
                    pending = {"id": len(session.lines) + 1, "speaker": guess, "t": started_at, "turn": at_turn, "gap": gap if session.lines else None}
                    await channel.send({"type": "transcript.partial", "id": pending["id"], "speaker": guess, "text": "…", "t_start": started_at})
                elif kind == "transcript":
                    heard, pending = pending, None
                    text = str(event.get("text") or "").strip()
                    if not text:
                        if heard:
                            await channel.send({"type": "transcript.drop", "id": heard["id"]})
                        continue
                    started_at = heard["t"] if heard else now()
                    turn = heard["turn"] if heard else turn + (1 if session.lines else 0)
                    # The speaker is worked out inside the session from the wording, the turns and any reference points.
                    await add_line(heard["speaker"] if heard else "ero", text, started_at, at_turn=turn, gap=heard["gap"] if heard else None)
                    last_speaker = session.lines[-1]["speaker"]
                    spoken_for = float(event.get("audio_duration_ms") or 0) / 1000
                    last_end = started_at + spoken_for if spoken_for else now()
                elif kind == "error":
                    # Gnani usually closes the connection after an error; the reconnect below deals with that.
                    stt_error = str(event.get("message") or "error")
                    log.warning("Gnani reported an error on %s: %s", session.call_id, stt_error)
        except Exception as exc:  # noqa: BLE001 - whatever ended the connection, the answer is the same: reconnect
            return f"{type(exc).__name__}: {exc}"
        return f"closed by Gnani (code {s.close_code})"

    async def drop_stream() -> None:
        nonlocal stream
        if stream is None:
            return
        gone, stream = stream, None
        _open["stt_streams"] -= 1
        with contextlib.suppress(Exception):
            await gone.close()

    async def connect_stt() -> GnaniStream:
        candidate = GnaniStream(settings.gnani_api_key, language)
        await candidate.connect()
        return candidate

    async def keep_listening(first: GnaniStream) -> None:
        """Runs speech-to-text for the whole call. If the connection to Gnani drops in the middle, it is
        opened again straight away; the audio spoken in between is kept and sent once it is back."""
        nonlocal stream, pending, reconnecting, stt_error
        s = first
        short_lived = 0
        while True:
            opened = loop.time()
            reason = await read_stt(s)
            if ended:
                return
            lived = loop.time() - opened
            log.warning("Speech-to-text connection for %s ended after %.0fs (%s). Reconnecting.", session.call_id, lived, reason)
            reconnecting = True
            await drop_stream()
            if pending is not None:  # a line that was being heard when the connection went
                await channel.send({"type": "transcript.drop", "id": pending["id"]})
                pending = None
            await channel.send({"type": "stt.status", "ok": True, "listening": True, "reconnecting": True, "message": None})

            # A connection that keeps dying within seconds is not worth retrying forever.
            short_lived = short_lived + 1 if lived < STT_SHORT_LIVED_S else 0
            replacement: GnaniStream | None = None
            failure = stt_error or reason
            if short_lived <= STT_RECONNECT_TRIES:
                for attempt in range(STT_RECONNECT_TRIES):
                    if attempt or short_lived:
                        await asyncio.sleep(min(0.5 * 2 ** (attempt + short_lived - 1), 4))
                    if ended:
                        return
                    try:
                        replacement = await connect_stt()
                        break
                    except GnaniError as exc:
                        failure = str(exc)
            if replacement is None:
                reconnecting = False
                backlog.clear()
                log.error("Speech-to-text for %s could not be reconnected: %s", session.call_id, failure)
                await channel.send({"type": "stt.status", "ok": False, "listening": False, "message": "Speech-to-text lost its connection and could not get it back. Check the internet connection, then start a new call."})
                return
            # Send what was said while the connection was down, then carry on live.
            while backlog:
                held = bytes(backlog)
                backlog.clear()
                with contextlib.suppress(Exception):
                    await replacement.send_audio(held)
            s = stream = replacement
            _open["stt_streams"] += 1
            reconnecting = False
            stt_error = None
            await channel.send({"type": "stt.status", "ok": True, "listening": True, "message": None})

    async def start_stt() -> None:
        nonlocal stream, listening
        if listening:
            await channel.send({"type": "stt.status", "ok": True, "listening": True, "message": None})
            return
        if not settings.stt_ready:
            await channel.send({"type": "stt.status", "ok": False, "listening": False, "code": "key_not_set", "message": "Key not set: add GNANI_API_KEY to your .env file to use the microphone."})
            return
        failure = ""
        for attempt in range(2):  # one quiet retry: a first connection can fail for no lasting reason
            if attempt:
                await asyncio.sleep(0.6)
            try:
                stream = await connect_stt()
                break
            except GnaniError as exc:
                failure = str(exc)
        if stream is None:
            await channel.send({"type": "stt.status", "ok": False, "listening": False, "message": failure})
            return
        listening = True
        _open["stt_streams"] += 1
        tasks.append(asyncio.create_task(keep_listening(stream)))
        await channel.send({"type": "stt.status", "ok": True, "listening": True, "message": None})

    tasks.append(asyncio.create_task(ticker()))
    if claude is not None:
        tasks.append(asyncio.create_task(claude_worker()))
    _open["live_calls"] += 1

    try:
        while True:
            message = await ws.receive()
            if message["type"] == "websocket.disconnect":
                break
            if message.get("bytes") is not None:
                audio = message["bytes"]
                if ended:
                    continue
                if stream is not None:
                    try:
                        await stream.send_audio(audio)
                    except Exception:  # noqa: BLE001 - the connection is going; keep the audio for the next one
                        backlog.extend(audio)
                elif reconnecting:
                    backlog.extend(audio)
                del backlog[:-STT_BACKLOG_BYTES]  # never hold more than the last few seconds
                continue
            try:
                data = json.loads(message.get("text") or "{}")
            except json.JSONDecodeError:
                continue
            kind = data.get("type")
            if kind == "mic.start":
                await start_stt()
            elif kind == "mic.stop":
                if stream is not None:
                    with contextlib.suppress(Exception):
                        await stream.commit()
                await channel.send({"type": "stt.status", "ok": True, "listening": False, "message": None})
            elif kind == "speaker" and data.get("speaker") in ("caller", "ero"):
                if stream is not None and data["speaker"] != speaker:
                    with contextlib.suppress(Exception):
                        await stream.commit()  # close what the previous speaker was saying
                speaker = data["speaker"]
            elif kind == "text":
                text = str(data.get("text", ""))
                who = data.get("speaker")
                if who in ("caller", "ero"):
                    await add_line(who, text, now())
                else:  # no speaker given: each typed line is a new turn, labelled the same way spoken lines are
                    turn = turn + 1 if session.lines else 0
                    await add_line("ero", text, now(), at_turn=turn)
                if session.lines:
                    last_speaker, last_end = session.lines[-1]["speaker"], now()
            elif kind == "action":
                await channel.emit(session.ero_action(str(data.get("action")), ended_at if ended else now(), data.get("reason")))
                if ended:
                    await channel.send(report_event(session, None, language))
            elif kind == "end" and not ended:
                ended = True
                ended_at = now()
                session.tick(ended_at)
                await channel.send({"type": "call.ended", "t": ended_at, "report_id": session.call_id, "summary": session.summary()})
                await channel.send(report_event(session, None, language))
                await drop_stream()  # the call is over: stop listening now, not when the page closes
    except (WebSocketDisconnect, RuntimeError):
        pass
    finally:
        ended = True
        channel.open = False
        for task in tasks:
            task.cancel()
        for task in tasks:
            with contextlib.suppress(asyncio.CancelledError, Exception):
                await task
        await drop_stream()
        _open["live_calls"] -= 1


# ---------------------------------------------------------------------------------- the frontend
if STATIC_DIR is not None:
    app.mount("/assets", StaticFiles(directory=STATIC_DIR / "assets"), name="assets")

    @app.get("/{path:path}", include_in_schema=False)
    def frontend(path: str) -> FileResponse:
        """Serves a built file if it exists; otherwise the app itself, so every page address works on reload."""
        if path.startswith(("api/", "ws/")):
            raise HTTPException(status_code=404)
        file = (STATIC_DIR / path).resolve()
        if path and file.is_file() and STATIC_DIR in file.parents:
            return FileResponse(file)
        return FileResponse(STATIC_DIR / "index.html")
else:

    @app.get("/", include_in_schema=False)
    def no_frontend() -> dict:
        return {"saarthi": "The API is running, but the frontend has not been built. Run `npm --prefix frontend run build`."}
