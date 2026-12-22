"""Add composite performance indexes for download jobs, wallet ledger, and subscriptions.

Revision ID: 0002_composite_perf_indexes
Revises: 0001_initial_schema
Create Date: 2026-12-22 13:10:00
"""
from __future__ import annotations

import sqlalchemy as sa

from alembic import op

revision = "0002_composite_perf_indexes"
down_revision = "0001_initial_schema"
branch_labels = None
depends_on = None

_INDEXES: tuple[tuple[str, str, list[str]], ...] = (
    ("ix_download_jobs_user_status_created", "download_jobs", ["user_telegram_id", "status", "created_at"]),
    ("ix_download_jobs_status_created", "download_jobs", ["status", "created_at"]),
    ("ix_wallet_ledger_user_created", "wallet_ledger", ["user_telegram_id", "created_at"]),
    ("ix_user_subs_user_status_expires", "user_subscriptions", ["user_telegram_id", "status", "expires_at"]),
)


def upgrade() -> None:
    bind = op.get_bind()
    insp = sa.inspect(bind)
    for idx_name, table_name, cols in _INDEXES:
        if not insp.has_table(table_name):
            continue
        existing = {idx["name"] for idx in insp.get_indexes(table_name)}
        if idx_name not in existing:
            op.create_index(idx_name, table_name, cols, unique=False)


def downgrade() -> None:
    bind = op.get_bind()
    insp = sa.inspect(bind)
    for idx_name, table_name, _ in _INDEXES:
        if not insp.has_table(table_name):
            continue
        existing = {idx["name"] for idx in insp.get_indexes(table_name)}
        if idx_name in existing:
            op.drop_index(idx_name, table_name=table_name)
