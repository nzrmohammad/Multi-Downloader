"""Add channel_bridges, group_configs tables and community playlist columns.

Revision ID: 0011_bridges_groups_community
Revises: 0010_collections_giftdrops
Create Date: 2026-12-11 09:40:00
"""
from __future__ import annotations

import sqlalchemy as sa

from alembic import op

revision = "0011_bridges_groups_community"
down_revision = "0010_collections_giftdrops"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("library_collections", sa.Column("is_public", sa.Boolean(), nullable=False, server_default=sa.false()))
    op.add_column("library_collections", sa.Column("share_slug", sa.String(length=32), nullable=True))
    op.add_column("library_collections", sa.Column("upvotes", sa.Integer(), nullable=False, server_default="0"))
    op.add_column("library_collections", sa.Column("voters_json", sa.JSON(), nullable=False, server_default="[]"))
    op.create_index("ix_library_collections_share_slug", "library_collections", ["share_slug"], unique=True)

    op.create_table(
        "channel_bridges",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("user_telegram_id", sa.BigInteger(), nullable=False),
        sa.Column("source_chat_id", sa.String(length=64), nullable=False),
        sa.Column("target_chat_id", sa.String(length=64), nullable=False),
        sa.Column("caption_template", sa.Text(), nullable=False, server_default=""),
        sa.Column("strip_links", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("delay_minutes", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("forwarded_count", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["user_telegram_id"], ["users.telegram_id"]),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_channel_bridges_user_telegram_id", "channel_bridges", ["user_telegram_id"])
    op.create_index("ix_channel_bridges_source_chat_id", "channel_bridges", ["source_chat_id"])

    op.create_table(
        "group_configs",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("chat_id", sa.BigInteger(), nullable=False),
        sa.Column("owner_telegram_id", sa.BigInteger(), nullable=False),
        sa.Column("allowed_platforms_json", sa.JSON(), nullable=False),
        sa.Column("max_file_mb", sa.Integer(), nullable=False, server_default="100"),
        sa.Column("vip_only", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("admin_tag", sa.String(length=64), nullable=False, server_default=""),
        sa.Column("is_enabled", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["owner_telegram_id"], ["users.telegram_id"]),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("chat_id"),
    )
    op.create_index("ix_group_configs_chat_id", "group_configs", ["chat_id"])
    op.create_index("ix_group_configs_owner_telegram_id", "group_configs", ["owner_telegram_id"])


def downgrade() -> None:
    op.drop_index("ix_group_configs_owner_telegram_id", table_name="group_configs")
    op.drop_index("ix_group_configs_chat_id", table_name="group_configs")
    op.drop_table("group_configs")
    op.drop_index("ix_channel_bridges_source_chat_id", table_name="channel_bridges")
    op.drop_index("ix_channel_bridges_user_telegram_id", table_name="channel_bridges")
    op.drop_table("channel_bridges")
    op.drop_index("ix_library_collections_share_slug", table_name="library_collections")
    op.drop_column("library_collections", "voters_json")
    op.drop_column("library_collections", "upvotes")
    op.drop_column("library_collections", "share_slug")
    op.drop_column("library_collections", "is_public")
