"""Settings, read from the environment with safe defaults.

The app must start with no .env file and no secret keys (hackathon rule), so every value here has a
default and a missing key is never an error: the feature that needs it reports "key not set" instead.

When a `.env` file exists next to docker-compose.yml it is read here too, so the same file works for
`docker compose up` and for running the server directly during development.
"""

from __future__ import annotations

import os
from dataclasses import dataclass
from pathlib import Path


def _load_env_file() -> None:
    """Reads KEY=value lines from the project's .env into the environment. Real environment variables win."""
    here = Path(__file__).resolve()
    for folder in (here.parents[2], here.parents[1], Path.cwd()):
        path = folder / ".env"
        if not path.is_file():
            continue
        for raw in path.read_text(encoding="utf-8").splitlines():
            line = raw.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            key, _, value = line.partition("=")
            value = value.strip().strip('"').strip("'")
            if key.strip() and value and not os.environ.get(key.strip()):
                os.environ[key.strip()] = value
        return


def _env(name: str, default: str = "") -> str:
    return os.environ.get(name, default).strip()


def _key(name: str) -> str:
    """A secret key, or "" when it is missing or still the placeholder from .env.example."""
    value = _env(name)
    return "" if value.lower().startswith("your-") else value


def _int(name: str, default: int) -> int:
    try:
        return int(_env(name, str(default)))
    except ValueError:
        return default


@dataclass(frozen=True)
class Settings:
    verify_threshold: int
    gnani_api_key: str
    """Speech-to-text for the live console (Gnani AI)."""
    anthropic_api_key: str
    """Language model for live extraction (Claude)."""
    llm_model: str
    port: int

    @property
    def stt_ready(self) -> bool:
        return bool(self.gnani_api_key)

    @property
    def llm_ready(self) -> bool:
        return bool(self.anthropic_api_key)

    def public(self) -> dict:
        """What the browser may know. Says whether each key is set, never the key itself."""
        return {
            "mode": "demo",
            "verify_threshold": self.verify_threshold,
            "stt": {"provider": "Gnani AI", "env": "GNANI_API_KEY", "key_set": self.stt_ready},
            "llm": {"provider": "Anthropic", "model": self.llm_model, "env": "ANTHROPIC_API_KEY", "key_set": self.llm_ready},
        }


def load_settings() -> Settings:
    _load_env_file()
    return Settings(
        verify_threshold=_int("VERIFY_THRESHOLD", 5),
        gnani_api_key=_key("GNANI_API_KEY"),
        anthropic_api_key=_key("ANTHROPIC_API_KEY"),
        llm_model=_env("LLM_MODEL", "claude-opus-5-5") or "claude-opus-5-5",
        port=_int("PORT", 3000),
    )
