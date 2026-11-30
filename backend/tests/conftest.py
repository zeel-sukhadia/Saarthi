"""Shared test setup.

The tests must never use real keys or call a real service, even when the developer's .env holds keys.
So before each test the server's settings are replaced with a copy that has no keys.
"""

import dataclasses

import pytest

from app import main


@pytest.fixture(autouse=True)
def no_real_keys(monkeypatch):
    monkeypatch.setattr(main, "settings", dataclasses.replace(main.settings, gnani_api_key="", anthropic_api_key=""))
