"""Scripted playback: the mock speech-to-text used in demo mode.

It plays a demo script in real time. Each line arrives word by word as `transcript.partial` events, the
way a streaming speech-to-text service sends it, and then as one `transcript.final`. The finished line
is handed to the CallSession, which produces everything else.
"""

from __future__ import annotations

import asyncio
from typing import Awaitable, Callable

from .pipeline.session import CallSession
from .store import script_end

Send = Callable[[dict], Awaitable[None]]

SECONDS_PER_WORD = 0.28


def build_timeline(script: dict) -> list[tuple[float, int, str, dict]]:
    """Everything that happens in a scripted call, in time order: (time, tie-break, kind, payload)."""
    end = script_end(script)
    starts = sorted([l["t"] for l in script["lines"]] + [end])
    items: list[tuple[float, int, str, dict]] = []
    for number, line in enumerate(script["lines"], start=1):
        if line["t"] >= end:
            continue
        words = line["text"].split()
        following = next((s for s in starts if s > line["t"]), end)
        # Finish speaking a little before whatever comes next.
        speak_for = max(0.4, min(len(words) * SECONDS_PER_WORD, following - line["t"] - 0.35))
        step = speak_for / len(words)
        for k in range(1, len(words) + 1):
            items.append((line["t"] + step * (k - 1), 1, "partial", {"id": number, "speaker": line["speaker"], "text": " ".join(words[:k]), "t_start": line["t"]}))
        items.append((line["t"] + speak_for, 2, "final", {**line, "t_end": round(line["t"] + speak_for, 2)}))
    for ev in script.get("audio_events", []):
        if ev["t"] < end:
            items.append((ev["t"], 0, "audio", ev))
    for second in range(1, int(end) + 1):
        items.append((float(second), 3, "tick", {}))
    return sorted(items, key=lambda x: (x[0], x[1]))


async def play(script: dict, session: CallSession, send: Send, speed: float = 1.0, stop: asyncio.Event | None = None) -> None:
    """Plays one scripted call to the end (or until `stop` is set), sending events as they happen."""
    loop = asyncio.get_running_loop()
    started = loop.time()
    end = script_end(script)

    async def emit(events: list[dict]) -> None:
        for event in events:
            await send(event)

    async def wait_until(t: float) -> bool:
        """Sleeps until call time `t`. Returns False if the call was stopped meanwhile."""
        delay = t / speed - (loop.time() - started)
        if delay > 0:
            if stop is None:
                await asyncio.sleep(delay)
            else:
                try:
                    await asyncio.wait_for(stop.wait(), timeout=delay)
                except asyncio.TimeoutError:
                    pass
        return not (stop and stop.is_set())

    await send({"type": "call.started", "call_id": session.call_id, "duration_s": end, "speed": speed})
    await emit(session.start())

    for t, _, kind, item in build_timeline(script):
        if not await wait_until(t):
            return
        if kind == "partial":
            await send({"type": "transcript.partial", **item})
        elif kind == "final":
            await emit(session.add_line(item["speaker"], item["text"], item["t"], item["t_end"], item.get("low_conf")))
        elif kind == "audio":
            await emit(session.add_audio_event(item["type"], item["t"], item.get("note")))
        else:
            await send({"type": "clock", "t": t})
            await emit(session.tick(t))

    if not await wait_until(end):
        return
    if script.get("drop_at") is not None:
        await emit(session.drop(end))
    else:
        await send({"type": "call.ended", "t": end, "report_id": session.call_id, "summary": session.summary()})
