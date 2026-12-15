"""Add team_members table for family/team subscription sharing.

Revision ID: 0007_team_and_retention
Revises: 0006_growth_and_sponsors
Create Date: 2026-12-10 23:55:00
"""
from __future__ import annotations

import sqlalchemy as sa

from alembic import op

revision = "0007_team_and_retention"
down_revision = "0006_growth_and_sponsors"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "team_members",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("owner_telegram_id", sa.BigInteger(), nullable=False),
        sa.Column("member_telegram_id", sa.BigInteger(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["member_telegram_id"], ["users.telegram_id"]),
        sa.ForeignKeyConstraint(["owner_telegram_id"], ["users.telegram_id"]),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("member_telegram_id"),
    )
    op.create_index("ix_team_members_owner_telegram_id", "team_members", ["owner_telegram_id"])
    op.create_index("ix_team_members_member_telegram_id", "team_members", ["member_telegram_id"])


def downgrade() -> None:
    op.drop_index("ix_team_members_member_telegram_id", table_name="team_members")
    op.drop_index("ix_team_members_owner_telegram_id", table_name="team_members")
    op.drop_table("team_members")
