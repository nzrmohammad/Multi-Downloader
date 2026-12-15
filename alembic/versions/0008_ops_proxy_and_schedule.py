"""Add scheduled_posts table for timed channel publishing.

Revision ID: 0008_ops_proxy_and_schedule
Revises: 0007_team_and_retention
Create Date: 2026-12-11 00:10:00
"""
from __future__ import annotations

import sqlalchemy as sa

from alembic import op

revision = "0008_ops_proxy_and_schedule"
down_revision = "0007_team_and_retention"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "scheduled_posts",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("user_telegram_id", sa.BigInteger(), nullable=False),
        sa.Column("target_chat_id", sa.String(length=64), nullable=False),
        sa.Column("job_uid", sa.String(length=32), nullable=False),
        sa.Column("caption", sa.Text(), nullable=False, server_default=""),
        sa.Column("publish_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("status", sa.String(length=24), nullable=False, server_default="pending"),
        sa.Column("error_message", sa.String(length=255), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["user_telegram_id"], ["users.telegram_id"]),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_scheduled_posts_user_telegram_id", "scheduled_posts", ["user_telegram_id"])
    op.create_index("ix_scheduled_posts_publish_at", "scheduled_posts", ["publish_at"])
    op.create_index("ix_scheduled_posts_status", "scheduled_posts", ["status"])


def downgrade() -> None:
    op.drop_index("ix_scheduled_posts_status", table_name="scheduled_posts")
    op.drop_index("ix_scheduled_posts_publish_at", table_name="scheduled_posts")
    op.drop_index("ix_scheduled_posts_user_telegram_id", table_name="scheduled_posts")
    op.drop_table("scheduled_posts")
