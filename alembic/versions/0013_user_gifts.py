"""Add user_gifts table for peer wallet/plan gifting and group cash packets.

Revision ID: 0013_user_gifts
Revises: 0012_access_social_publisher
Create Date: 2026-12-16 12:50:00
"""
from __future__ import annotations

import sqlalchemy as sa

from alembic import op

revision = "0013_user_gifts"
down_revision = "0012_access_social_publisher"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "user_gifts",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("code", sa.String(length=48), nullable=False),
        sa.Column("sender_telegram_id", sa.BigInteger(), nullable=False),
        sa.Column("gift_type", sa.String(length=24), nullable=False),
        sa.Column("delivery_mode", sa.String(length=16), nullable=False),
        sa.Column("recipient_telegram_id", sa.BigInteger(), nullable=True),
        sa.Column("plan_id", sa.Integer(), nullable=True),
        sa.Column("amount_toman", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("remaining_toman", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("max_claims", sa.Integer(), nullable=False, server_default="1"),
        sa.Column("claimed_count", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("split_mode", sa.String(length=16), nullable=False, server_default="equal"),
        sa.Column("claimers_json", sa.JSON(), nullable=False),
        sa.Column("note", sa.Text(), nullable=False, server_default=""),
        sa.Column("status", sa.String(length=24), nullable=False, server_default="active"),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["sender_telegram_id"], ["users.telegram_id"]),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_user_gifts_code", "user_gifts", ["code"], unique=True)
    op.create_index("ix_user_gifts_sender_telegram_id", "user_gifts", ["sender_telegram_id"])
    op.create_index("ix_user_gifts_recipient_telegram_id", "user_gifts", ["recipient_telegram_id"])
    op.create_index("ix_user_gifts_status", "user_gifts", ["status"])


def downgrade() -> None:
    op.drop_table("user_gifts")
