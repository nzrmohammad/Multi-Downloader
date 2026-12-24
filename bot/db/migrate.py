"""Programmatic Alembic migration runner (auto-upgrade at startup)."""
from __future__ import annotations

import asyncio
import logging
from pathlib import Path

from alembic.config import Config
from alembic.script import ScriptDirectory
from sqlalchemy import inspect, text

from alembic import command
from bot.config import get_settings
from bot.db.base import create_engine_and_session

logger = logging.getLogger(__name__)


def _alembic_cfg() -> Config:
    root = Path(__file__).resolve().parents[2]
    cfg = Config(str(root / "alembic.ini"))
    cfg.set_main_option("script_location", str(root / "alembic"))
    return cfg


async def _rebase_stale_revision(database_url: str, valid_revs: set[str], target_rev: str) -> None:
    """Reset legacy squashed revision IDs (e.g. 0013_user_gifts) in alembic_version before upgrade."""
    engine, _ = create_engine_and_session(database_url)
    try:
        async with engine.begin() as conn:

            def _check_and_fix(sync_conn) -> str | None:
                insp = inspect(sync_conn)
                if not insp.has_table("alembic_version"):
                    return None
                row = sync_conn.execute(text("SELECT version_num FROM alembic_version LIMIT 1")).first()
                if not row:
                    return None
                current = str(row[0])
                if current not in valid_revs:
                    sync_conn.execute(
                        text("UPDATE alembic_version SET version_num = :rev"),
                        {"rev": target_rev},
                    )
                    return current
                return None

            old_rev = await conn.run_sync(_check_and_fix)
            if old_rev:
                logger.warning("Re-based legacy Alembic revision %s -> %s", old_rev, target_rev)
    finally:
        await engine.dispose()


def upgrade_head_sync() -> None:
    cfg = _alembic_cfg()
    command.upgrade(cfg, "head")


async def upgrade_head() -> None:
    cfg = _alembic_cfg()
    scripts = ScriptDirectory.from_config(cfg)
    valid_revs = {rev.revision for rev in scripts.walk_revisions()}
    base_rev = "0001_initial_schema" if "0001_initial_schema" in valid_revs else (scripts.get_current_head() or "0001_initial_schema")
    settings = get_settings()
    if settings.DATABASE_URL and ":memory:" not in settings.DATABASE_URL:
        await _rebase_stale_revision(settings.DATABASE_URL, valid_revs, base_rev)
    await asyncio.to_thread(upgrade_head_sync)
