"""Add extra_quota_balance, AddonPack, and ResellerApiKey tables.

Revision ID: 0003_addons_reseller_analytics
Revises: 0002_pro_ai_and_crypto
Create Date: 2026-12-10 19:05:00
"""
from __future__ import annotations

import sqlalchemy as sa

from alembic import op

revision = "0003_addons_reseller_analytics"
down_revision = "0002_pro_ai_and_crypto"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "users",
        sa.Column("extra_quota_balance", sa.Integer(), nullable=False, server_default="0"),
    )
    op.create_table(
        "addon_packs",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("slug", sa.String(length=48), nullable=False),
        sa.Column("name_fa", sa.String(length=96), nullable=False),
        sa.Column("name_en", sa.String(length=96), nullable=False),
        sa.Column("downloads_count", sa.Integer(), nullable=False),
        sa.Column("price_toman", sa.Integer(), nullable=False),
        sa.Column("is_active", sa.Boolean(), nullable=False),
        sa.Column("sort_order", sa.Integer(), nullable=False),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("slug"),
    )
    op.create_table(
        "reseller_api_keys",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("user_telegram_id", sa.BigInteger(), nullable=False),
        sa.Column("name", sa.String(length=64), nullable=False),
        sa.Column("key_prefix", sa.String(length=16), nullable=False),
        sa.Column("key_hash", sa.String(length=64), nullable=False),
        sa.Column("is_active", sa.Boolean(), nullable=False),
        sa.Column("requests_count", sa.Integer(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["user_telegram_id"], ["users.telegram_id"]),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("key_hash"),
    )
    op.create_index("ix_reseller_api_keys_key_hash", "reseller_api_keys", ["key_hash"], unique=True)
    op.create_index("ix_reseller_api_keys_user_telegram_id", "reseller_api_keys", ["user_telegram_id"])


def downgrade() -> None:
    op.drop_table("reseller_api_keys")
    op.drop_table("addon_packs")
    op.drop_column("users", "extra_quota_balance")
