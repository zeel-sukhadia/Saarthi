"""Gnani AI (Vachana) streaming speech-to-text.

Written from Gnani's public docs (docs.gnani.ai/api/STT/stt-websocket):

  * One WebSocket: wss://api.vachana.ai/stt/v3/stream
  * All settings go in the connection headers. Browsers can't set those, which is why the
    browser's microphone audio comes to this server first and is passed on from here.
  * Audio: raw PCM, signed 16-bit little-endian, mono, in frames of exactly 1,024 bytes, at real-time pace.
  * The service finds the pauses itself and sends one finished transcript per utterance.
    It sends no partial text, no per-word timing and no confidence scores.

This has been run against the live service. A connection can still end in the middle of a call (the
network, or Gnani closing it); `events()` then stops or raises, and the live call in main.py opens a
new connection and carries on.
"""

from __future__ import annotations

import asyncio
import json
from typing import AsyncIterator

import websockets

GNANI_URL = "wss://api.vachana.ai/stt/v3/stream"
FRAME_BYTES = 1024
SAMPLE_RATE = 16000

# What the console's language menu offers -> Gnani's language_code header.
# Gnani accepts exactly one locale here (checked against the live service). The Hindi model also
# handles English words mixed into Hindi speech, which is how most 108 callers in the north speak.
LANGUAGES = {
    "hinglish": "hi-IN",
    "hindi": "hi-IN",
    "english": "en-IN",
    "telugu": "te-IN",
    "tamil": "ta-IN",
    "kannada": "kn-IN",
    "bengali": "bn-IN",
}


class GnaniError(Exception):
    """Anything that stops speech-to-text from working, with a message fit to show the call taker."""


class GnaniStream:
    def __init__(self, api_key: str, language: str = "hinglish", text_format: str = "transliterate") -> None:
        self.api_key = api_key
        self.language_code = LANGUAGES.get(language, LANGUAGES["hinglish"])
        # "transliterate" writes Indian languages in Roman letters, the way call takers type Hinglish.
        self.text_format = text_format
        self._ws = None
        self._buffer = bytearray()
        self._sending = asyncio.Lock()  # audio is sent from more than one place; frames must stay in order

    @property
    def close_code(self) -> int | None:
        """The WebSocket close code once the connection has ended (1000 is a normal close)."""
        return getattr(self._ws, "close_code", None)

    async def connect(self) -> None:
        headers = {
            "x-api-key-id": self.api_key,
            "language_code": self.language_code,
            "model": "prisma-v3.0",
            "format": self.text_format,
            "x-sample-rate": str(SAMPLE_RATE),
            "x-idle-timeout-sec": "300",
        }
        try:
            try:
                self._ws = await websockets.connect(GNANI_URL, additional_headers=headers, open_timeout=10)
            except TypeError:  # websockets older than 13 names the argument differently
                self._ws = await websockets.connect(GNANI_URL, extra_headers=headers, open_timeout=10)
        except Exception as exc:  # noqa: BLE001 - every failure here means the same thing to the call taker
            status = getattr(getattr(exc, "response", None), "status_code", None) or getattr(exc, "status_code", None)
            if status == 401:
                raise GnaniError("Gnani rejected the API key. Check GNANI_API_KEY in your .env file.") from exc
            if status == 429:
                raise GnaniError("Gnani's rate limit was reached. Wait a moment and start the call again.") from exc
            raise GnaniError(f"Could not connect to Gnani speech-to-text ({type(exc).__name__}).") from exc

    async def send_audio(self, pcm: bytes) -> None:
        """Takes audio in pieces of any size and passes it on in the 1,024-byte frames Gnani requires."""
        if self._ws is None:
            return
        async with self._sending:
            self._buffer.extend(pcm)
            while len(self._buffer) >= FRAME_BYTES:
                frame = bytes(self._buffer[:FRAME_BYTES])
                del self._buffer[:FRAME_BYTES]
                await self._ws.send(frame)

    async def commit(self) -> None:
        """Ends the current utterance now, without waiting for a pause (used when the speaker is switched)."""
        if self._ws is not None:
            await self._ws.send(json.dumps({"type": "commit"}))

    async def events(self) -> AsyncIterator[dict]:
        """Yields Gnani's messages: connected, speech_start, processing, transcript, error."""
        if self._ws is None:
            return
        async for message in self._ws:
            if isinstance(message, (bytes, bytearray)):
                continue
            try:
                yield json.loads(message)
            except json.JSONDecodeError:
                continue

    async def close(self) -> None:
        # The socket is kept after closing so that `close_code` can still be read.
        if self._ws is not None:
            await self._ws.close()
