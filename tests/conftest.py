"""Shared pytest fixtures."""
from __future__ import annotations

import pytest_asyncio

from bot.db.base import create_engine_and_session, init_db


@pytest_asyncio.fixture
async def db_session_factory(tmp_path):
    db_file = tmp_path / "test.db"
    engine, session_factory = create_engine_and_session(f"sqlite+aiosqlite:///{db_file}")
    await init_db(engine)
    yield session_factory
    await engine.dispose()
