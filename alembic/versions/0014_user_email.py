"""Add optional unique email column to users table.

Revision ID: 0014_user_email
Revises: 0013_user_gifts
Create Date: 2026-12-16 20:05:00
"""
from __future__ import annotations

import sqlalchemy as sa

from alembic import op

revision = "0014_user_email"
down_revision = "0013_user_gifts"
branch_labels = None
depends_on = None


def upgrade() -> None:
    with op.batch_alter_table("users") as batch_op:
        batch_op.add_column(sa.Column("email", sa.String(length=254), nullable=True))
        batch_op.create_unique_constraint("uq_users_email", ["email"])


def downgrade() -> None:
    with op.batch_alter_table("users") as batch_op:
        batch_op.drop_constraint("uq_users_email", type_="unique")
        batch_op.drop_column("email")
