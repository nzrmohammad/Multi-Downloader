"""Add library_collections and gift_drop_links tables.

Revision ID: 0010_collections_giftdrops
Revises: 0009_watcher_filters
Create Date: 2026-12-11 09:05:00
"""
from __future__ import annotations

import sqlalchemy as sa

from alembic import op

revision = "0010_collections_giftdrops"
down_revision = "0009_watcher_filters"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "library_collections",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("user_telegram_id", sa.BigInteger(), nullable=False),
        sa.Column("name", sa.String(length=64), nullable=False),
        sa.Column("job_uids_json", sa.JSON(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["user_telegram_id"], ["users.telegram_id"]),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_library_collections_user_telegram_id", "library_collections", ["user_telegram_id"])

    op.create_table(
        "gift_drop_links",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("code", sa.String(length=48), nullable=False),
        sa.Column("creator_telegram_id", sa.BigInteger(), nullable=False),
        sa.Column("downloads_per_claim", sa.Integer(), nullable=False, server_default="5"),
        sa.Column("max_claims", sa.Integer(), nullable=False, server_default="1"),
        sa.Column("claimed_count", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("claimers_json", sa.JSON(), nullable=False),
        sa.Column("total_cost_toman", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["creator_telegram_id"], ["users.telegram_id"]),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("code"),
    )
    op.create_index("ix_gift_drop_links_code", "gift_drop_links", ["code"])
    op.create_index("ix_gift_drop_links_creator_telegram_id", "gift_drop_links", ["creator_telegram_id"])


def downgrade() -> None:
    op.drop_index("ix_gift_drop_links_creator_telegram_id", table_name="gift_drop_links")
    op.drop_index("ix_gift_drop_links_code", table_name="gift_drop_links")
    op.drop_table("gift_drop_links")
    op.drop_index("ix_library_collections_user_telegram_id", table_name="library_collections")
    op.drop_table("library_collections")
