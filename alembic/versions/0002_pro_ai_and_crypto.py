"""Add Pro AI tools column and CryptoInvoice table.

Revision ID: 0002_pro_ai_and_crypto
Revises: 0001_initial
Create Date: 2026-12-10 18:35:00
"""
from __future__ import annotations

import sqlalchemy as sa

from alembic import op

revision = "0002_pro_ai_and_crypto"
down_revision = "0001_initial"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "subscription_plans",
        sa.Column("allow_ai_tools", sa.Boolean(), nullable=False, server_default=sa.false()),
    )
    op.create_table(
        "crypto_invoices",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("code", sa.String(length=32), nullable=False),
        sa.Column("user_telegram_id", sa.BigInteger(), nullable=False),
        sa.Column("coin", sa.String(length=12), nullable=False),
        sa.Column("amount_toman", sa.Integer(), nullable=False),
        sa.Column("expected_coin_amount", sa.String(length=32), nullable=False),
        sa.Column("wallet_address", sa.String(length=128), nullable=False),
        sa.Column("memo", sa.String(length=64), nullable=True),
        sa.Column("status", sa.String(length=24), nullable=False),
        sa.Column("tx_hash", sa.String(length=128), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("paid_at", sa.DateTime(timezone=True), nullable=True),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("code"),
    )
    op.create_index("ix_crypto_invoices_code", "crypto_invoices", ["code"], unique=True)
    op.create_index("ix_crypto_invoices_status", "crypto_invoices", ["status"])
    op.create_index("ix_crypto_invoices_user_telegram_id", "crypto_invoices", ["user_telegram_id"])


def downgrade() -> None:
    op.drop_table("crypto_invoices")
    op.drop_column("subscription_plans", "allow_ai_tools")
