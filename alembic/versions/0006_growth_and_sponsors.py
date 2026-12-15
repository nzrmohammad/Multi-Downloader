"""Add gift_codes and gift_redemptions tables.

Revision ID: 0006_growth_and_sponsors
Revises: 0005_watch_subscriptions
Create Date: 2026-12-10 23:35:00
"""
from __future__ import annotations

import sqlalchemy as sa

from alembic import op

revision = "0006_growth_and_sponsors"
down_revision = "0005_watch_subscriptions"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "gift_codes",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("code", sa.String(length=48), nullable=False),
        sa.Column("bonus_downloads", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("bonus_days", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("max_uses", sa.Integer(), nullable=False, server_default="100"),
        sa.Column("used_count", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("code"),
    )
    op.create_index("ix_gift_codes_code", "gift_codes", ["code"])

    op.create_table(
        "gift_redemptions",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("gift_code_id", sa.Integer(), nullable=False),
        sa.Column("user_telegram_id", sa.BigInteger(), nullable=False),
        sa.Column("redeemed_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["gift_code_id"], ["gift_codes.id"]),
        sa.ForeignKeyConstraint(["user_telegram_id"], ["users.telegram_id"]),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("gift_code_id", "user_telegram_id", name="uq_gift_user_once"),
    )
    op.create_index("ix_gift_redemptions_gift_code_id", "gift_redemptions", ["gift_code_id"])
    op.create_index("ix_gift_redemptions_user_telegram_id", "gift_redemptions", ["user_telegram_id"])


def downgrade() -> None:
    op.drop_index("ix_gift_redemptions_user_telegram_id", table_name="gift_redemptions")
    op.drop_index("ix_gift_redemptions_gift_code_id", table_name="gift_redemptions")
    op.drop_table("gift_redemptions")
    op.drop_index("ix_gift_codes_code", table_name="gift_codes")
    op.drop_table("gift_codes")
