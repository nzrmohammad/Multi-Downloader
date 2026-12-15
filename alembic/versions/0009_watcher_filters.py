"""Add filters_json column to watch_subscriptions.

Revision ID: 0009_watcher_filters
Revises: 0008_ops_proxy_and_schedule
Create Date: 2026-12-11 01:00:00
"""
from __future__ import annotations

import sqlalchemy as sa

from alembic import op

revision = "0009_watcher_filters"
down_revision = "0008_ops_proxy_and_schedule"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "watch_subscriptions",
        sa.Column("filters_json", sa.JSON(), nullable=False, server_default="{}"),
    )


def downgrade() -> None:
    op.drop_column("watch_subscriptions", "filters_json")
