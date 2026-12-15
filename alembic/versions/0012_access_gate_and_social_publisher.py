"""Add access_invite_codes, waitlist_requests, pending_moderation_items, and watcher social-to-channel columns.

Revision ID: 0012_access_gate_and_social_publisher
Revises: 0011_bridges_groups_community
Create Date: 2026-12-11 10:05:00
"""
from __future__ import annotations

import sqlalchemy as sa

from alembic import op

revision = "0012_access_gate_and_social_publisher"
down_revision = "0011_bridges_groups_community"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("watch_subscriptions", sa.Column("target_chat_id", sa.String(length=64), nullable=False, server_default=""))
    op.add_column("watch_subscriptions", sa.Column("require_moderation", sa.Boolean(), nullable=False, server_default=sa.false()))
    op.add_column("watch_subscriptions", sa.Column("auto_translate", sa.Boolean(), nullable=False, server_default=sa.false()))
    op.add_column("watch_subscriptions", sa.Column("digest_mode", sa.Boolean(), nullable=False, server_default=sa.false()))

    op.create_table(
        "access_invite_codes",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("code", sa.String(length=32), nullable=False),
        sa.Column("creator_telegram_id", sa.BigInteger(), nullable=True),
        sa.Column("max_uses", sa.Integer(), nullable=False, server_default="1"),
        sa.Column("used_count", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_access_invite_codes_code", "access_invite_codes", ["code"], unique=True)
    op.create_index("ix_access_invite_codes_creator_telegram_id", "access_invite_codes", ["creator_telegram_id"])

    op.create_table(
        "waitlist_requests",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("user_telegram_id", sa.BigInteger(), nullable=False),
        sa.Column("status", sa.String(length=20), nullable=False, server_default="pending"),
        sa.Column("note", sa.String(length=200), nullable=False, server_default=""),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["user_telegram_id"], ["users.telegram_id"]),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_waitlist_requests_user_telegram_id", "waitlist_requests", ["user_telegram_id"], unique=True)
    op.create_index("ix_waitlist_requests_status", "waitlist_requests", ["status"])

    op.create_table(
        "pending_moderation_items",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("watcher_id", sa.Integer(), nullable=False),
        sa.Column("owner_telegram_id", sa.BigInteger(), nullable=False),
        sa.Column("target_chat_id", sa.String(length=64), nullable=False),
        sa.Column("platform", sa.String(length=32), nullable=False),
        sa.Column("item_id", sa.String(length=128), nullable=False),
        sa.Column("title", sa.Text(), nullable=False, server_default=""),
        sa.Column("caption", sa.Text(), nullable=False, server_default=""),
        sa.Column("media_url", sa.Text(), nullable=False, server_default=""),
        sa.Column("source_url", sa.String(length=500), nullable=False, server_default=""),
        sa.Column("status", sa.String(length=20), nullable=False, server_default="pending"),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["watcher_id"], ["watch_subscriptions.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["owner_telegram_id"], ["users.telegram_id"]),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_pending_moderation_items_watcher_id", "pending_moderation_items", ["watcher_id"])
    op.create_index("ix_pending_moderation_items_owner_telegram_id", "pending_moderation_items", ["owner_telegram_id"])
    op.create_index("ix_pending_moderation_items_status", "pending_moderation_items", ["status"])


def downgrade() -> None:
    op.drop_table("pending_moderation_items")
    op.drop_table("waitlist_requests")
    op.drop_table("access_invite_codes")
    op.drop_column("watch_subscriptions", "digest_mode")
    op.drop_column("watch_subscriptions", "auto_translate")
    op.drop_column("watch_subscriptions", "require_moderation")
    op.drop_column("watch_subscriptions", "target_chat_id")
