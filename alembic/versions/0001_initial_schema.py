"""Squashed initial database schema matching all SQLAlchemy models.

Revision ID: 0001_initial_schema
Revises: None
Create Date: 2026-12-16 20:25:00
"""
from __future__ import annotations

import sqlalchemy as sa

from alembic import op
from bot.db.models import Base

revision = "0001_initial_schema"
down_revision = None
branch_labels = None
depends_on = None


def ensure_additive_columns(bind: sa.Connection) -> None:
    """Apply additive column migrations safely on pre-existing databases."""
    insp = sa.inspect(bind)
    if insp.has_table("users"):
        user_cols = {col["name"] for col in insp.get_columns("users")}
        if "email" not in user_cols:
            with op.batch_alter_table("users") as batch_op:
                batch_op.add_column(sa.Column("email", sa.String(length=254), nullable=True))
                batch_op.create_unique_constraint("uq_users_email", ["email"])


def upgrade() -> None:
    bind = op.get_bind()
    Base.metadata.create_all(bind=bind, checkfirst=True)
    ensure_additive_columns(bind)


def downgrade() -> None:
    bind = op.get_bind()
    Base.metadata.drop_all(bind=bind)
