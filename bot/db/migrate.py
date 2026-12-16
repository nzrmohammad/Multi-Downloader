"""Programmatic Alembic migration runner (auto-upgrade at startup)."""
from __future__ import annotations

import asyncio
import logging
from pathlib import Path

from alembic.config import Config
from alembic.util import CommandError

from alembic import command

logger = logging.getLogger(__name__)


def _alembic_cfg() -> Config:
    root = Path(__file__).resolve().parents[2]
    cfg = Config(str(root / "alembic.ini"))
    cfg.set_main_option("script_location", str(root / "alembic"))
    return cfg


def upgrade_head_sync() -> None:
    cfg = _alembic_cfg()
    try:
        command.upgrade(cfg, "head")
    except CommandError as exc:
        if "Can't locate revision identified by" not in str(exc):
            raise
        logger.warning("Re-basing legacy Alembic revision onto squashed 0001_initial_schema")
        command.stamp(cfg, "head")


async def upgrade_head() -> None:
    await asyncio.to_thread(upgrade_head_sync)
