"""Add provider health tracking and user 18+ age verification columns.

Revision ID: 0004_health_archive_agegate
Revises: 0003_addons_reseller_analytics
Create Date: 2026-12-10 19:28:00
"""
from __future__ import annotations

import sqlalchemy as sa

from alembic import op

revision = "0004_health_archive_agegate"
down_revision = "0003_addons_reseller_analytics"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("users", sa.Column("is_age_verified", sa.Boolean(), nullable=False, server_default=sa.false()))
    op.add_column("users", sa.Column("birth_date_jalali", sa.String(length=16), nullable=True))
    op.add_column(
        "provider_configs",
        sa.Column("health_status", sa.String(length=24), nullable=False, server_default="healthy"),
    )
    op.add_column(
        "provider_configs",
        sa.Column("consecutive_failures", sa.Integer(), nullable=False, server_default="0"),
    )
    op.add_column("provider_configs", sa.Column("last_error", sa.String(length=255), nullable=True))
    op.add_column("provider_configs", sa.Column("last_error_at", sa.DateTime(timezone=True), nullable=True))


def downgrade() -> None:
    op.drop_column("provider_configs", "last_error_at")
    op.drop_column("provider_configs", "last_error")
    op.drop_column("provider_configs", "consecutive_failures")
    op.drop_column("provider_configs", "health_status")
    op.drop_column("users", "birth_date_jalali")
    op.drop_column("users", "is_age_verified")
