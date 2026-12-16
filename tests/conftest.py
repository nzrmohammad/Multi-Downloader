"""Shared pytest fixtures with fast template SQLite DB cloning."""
from __future__ import annotations

import asyncio
import shutil
from pathlib import Path

import pytest
import pytest_asyncio

from bot.db.base import create_engine_and_session, init_db


@pytest.fixture(scope="session")
def _sqlite_template_db(tmp_path_factory: pytest.TempPathFactory) -> Path:
    """Build the empty SQLite schema once per test session and clone per test (<1ms)."""
    tpl_path = tmp_path_factory.mktemp("db_template") / "template.db"

    async def _build() -> None:
        engine, _ = create_engine_and_session(f"sqlite+aiosqlite:///{tpl_path}")
        await init_db(engine)
        await engine.dispose()

    asyncio.run(_build())
    return tpl_path


@pytest_asyncio.fixture
async def db_session_factory(tmp_path: Path, _sqlite_template_db: Path):
    db_file = tmp_path / "test.db"
    shutil.copy2(_sqlite_template_db, db_file)
    engine, session_factory = create_engine_and_session(f"sqlite+aiosqlite:///{db_file}")
    yield session_factory
    await engine.dispose()
