"""Checks that the keys in .env work, without ever printing them.

Run from the backend folder:   .venv/Scripts/python scripts/check_keys.py

It sends one short made-up transcript to Claude and opens (then closes) one Gnani speech-to-text
connection with a second of silence. Both cost next to nothing.
"""

from __future__ import annotations

import asyncio
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.config import load_settings  # noqa: E402
from app.pipeline.llm_extractor import ClaudeExtractor  # noqa: E402
from app.stt.gnani import GnaniError, GnaniStream  # noqa: E402

LINES = [
    {"id": 1, "speaker": "ero", "text": "108 emergency, boliye kya hua hai?", "t": 0},
    {"id": 2, "speaker": "caller", "text": "Jaldi aao, mere pitaji ko seene mein dard ho raha hai, paseena bhi aa raha hai", "t": 3},
    {"id": 3, "speaker": "caller", "text": "Hum Gandhi Chowk ke paas hain, medical store ke saamne", "t": 9},
]


async def check_claude(settings) -> None:
    if not settings.llm_ready:
        print("Claude : key not set")
        return
    extractor = ClaudeExtractor(settings.anthropic_api_key, settings.llm_model)
    loop = asyncio.get_running_loop()
    started = loop.time()
    result = await extractor.extract(LINES)
    took = loop.time() - started
    if result is None:
        print(f"Claude : FAILED after {took:.1f}s -> {extractor.last_error}")
        return
    facts = {k: v for k, v in result["facts"].items() if v is not None}
    print(f"Claude : OK in {took:.1f}s  model={settings.llm_model}")
    print(f"         category={result['category']} life_threat={result['life_threat']} facts={facts}")
    print(f"         summary={result['summary']}")


async def check_gnani(settings) -> None:
    if not settings.stt_ready:
        print("Gnani  : key not set")
        return
    for text_format in ("transliterate", "codemix", "verbatim"):
        stream = GnaniStream(settings.gnani_api_key, "hinglish", text_format)
        try:
            await stream.connect()
        except GnaniError as exc:
            print(f"Gnani  : format={text_format} connect FAILED -> {exc}")
            continue
        seen = []
        try:
            async def read() -> None:
                async for event in stream.events():
                    seen.append({k: v for k, v in event.items() if k in ("type", "message", "config")})
                    if event.get("type") in ("connected", "error"):
                        return

            await asyncio.wait_for(read(), timeout=8)
            await stream.send_audio(bytes(32000))  # one second of silence
            await asyncio.sleep(0.5)
        except Exception as exc:  # noqa: BLE001
            seen.append({"type": "exception", "message": f"{type(exc).__name__}: {exc}"})
        finally:
            await stream.close()
        print(f"Gnani  : format={text_format} -> {seen}")
        if seen and seen[0].get("type") == "connected":
            return


async def main() -> None:
    settings = load_settings()
    await check_claude(settings)
    await check_gnani(settings)


if __name__ == "__main__":
    asyncio.run(main())
