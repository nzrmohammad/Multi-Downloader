"""Add multi-platform cookie pool & 7-tier plan entitlement columns.

Revision ID: 0003_multiplatform_tiers
Revises: 0002_composite_perf_indexes
Create Date: 2026-12-23 09:05:00
"""
from __future__ import annotations

import sqlalchemy as sa

from alembic import op

revision = "0003_multiplatform_tiers"
down_revision = "0002_composite_perf_indexes"
branch_labels = None
depends_on = None

_PLAN_COLUMNS: tuple[sa.Column, ...] = (
    sa.Column("allowed_platforms_json", sa.Text(), nullable=False, server_default=""),
    sa.Column("allow_pooled_cookies", sa.Boolean(), nullable=False, server_default=sa.false()),
    sa.Column("allow_restricted_tg", sa.Boolean(), nullable=False, server_default=sa.false()),
    sa.Column("allow_adult", sa.Boolean(), nullable=False, server_default=sa.false()),
)

_SESSION_COLUMNS: tuple[sa.Column, ...] = (
    sa.Column("platform", sa.String(length=32), nullable=False, server_default="instagram"),
    sa.Column("max_daily_requests", sa.Integer(), nullable=False, server_default="25"),
    sa.Column("used_today", sa.Integer(), nullable=False, server_default="0"),
    sa.Column("last_reset_date", sa.String(length=16), nullable=False, server_default=""),
    sa.Column("min_interval_seconds", sa.Integer(), nullable=False, server_default="45"),
)


def _add_columns_if_missing(table: str, cols: tuple[sa.Column, ...]) -> None:
    bind = op.get_bind()
    insp = sa.inspect(bind)
    if not insp.has_table(table):
        return
    existing = {c["name"] for c in insp.get_columns(table)}
    for col in cols:
        if col.name not in existing:
            op.add_column(table, col)


def _drop_columns_if_present(table: str, col_names: tuple[str, ...]) -> None:
    bind = op.get_bind()
    insp = sa.inspect(bind)
    if not insp.has_table(table):
        return
    existing = {c["name"] for c in insp.get_columns(table)}
    for name in col_names:
        if name in existing:
            op.drop_column(table, name)


def upgrade() -> None:
    _add_columns_if_missing("subscription_plans", _PLAN_COLUMNS)
    _add_columns_if_missing("ig_sessions", _SESSION_COLUMNS)
    bind = op.get_bind()
    insp = sa.inspect(bind)
    if insp.has_table("ig_sessions"):
        existing_idx = {idx["name"] for idx in insp.get_indexes("ig_sessions")}
        if "ix_ig_sessions_platform" not in existing_idx:
            op.create_index("ix_ig_sessions_platform", "ig_sessions", ["platform"], unique=False)


def downgrade() -> None:
    bind = op.get_bind()
    insp = sa.inspect(bind)
    if insp.has_table("ig_sessions"):
        existing_idx = {idx["name"] for idx in insp.get_indexes("ig_sessions")}
        if "ix_ig_sessions_platform" in existing_idx:
            op.drop_index("ix_ig_sessions_platform", table_name="ig_sessions")
    _drop_columns_if_present("ig_sessions", tuple(c.name for c in _SESSION_COLUMNS))
    _drop_columns_if_present("subscription_plans", tuple(c.name for c in _PLAN_COLUMNS))
