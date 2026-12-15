"""Add watch_subscriptions table for scheduled page/channel auto-archiving.

Revision ID: 0005_watch_subscriptions
Revises: 0004_health_archive_agegate
Create Date: 2026-12-10 23:20:00
"""
from __future__ import annotations

import sqlalchemy as sa

from alembic import op

revision = "0005_watch_subscriptions"
down_revision = "0004_health_archive_agegate"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "watch_subscriptions",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("user_telegram_id", sa.BigInteger(), nullable=False),
        sa.Column("platform", sa.String(length=32), nullable=False),
        sa.Column("source_url", sa.String(length=500), nullable=False),
        sa.Column("label", sa.String(length=120), nullable=False, server_default=""),
        sa.Column("target_format", sa.String(length=24), nullable=False, server_default="original"),
        sa.Column("last_seen_id", sa.String(length=128), nullable=True),
        sa.Column("interval_hours", sa.Integer(), nullable=False, server_default="6"),
        sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("next_run_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("last_run_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["user_telegram_id"], ["users.telegram_id"]),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_watch_subscriptions_user_telegram_id", "watch_subscriptions", ["user_telegram_id"])
    op.create_index("ix_watch_subscriptions_next_run_at", "watch_subscriptions", ["next_run_at"])


def downgrade() -> None:
    op.drop_index("ix_watch_subscriptions_next_run_at", table_name="watch_subscriptions")
    op.drop_index("ix_watch_subscriptions_user_telegram_id", table_name="watch_subscriptions")
    op.drop_table("watch_subscriptions")
