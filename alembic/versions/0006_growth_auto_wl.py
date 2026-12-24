"""Add AI usage budget/logs, reseller white-label branding fields.

Revision ID: 0006_growth_auto_wl
Revises: 0005_fks_and_bridge_width
Create Date: 2026-12-24 15:25:00
"""
from __future__ import annotations

import sqlalchemy as sa

from alembic import op

revision = "0006_growth_auto_wl"
down_revision = "0005_fks_and_bridge_width"
branch_labels = None
depends_on = None


def upgrade() -> None:
    bind = op.get_bind()
    insp = sa.inspect(bind)

    if insp.has_table("subscription_plans"):
        cols = {c["name"] for c in insp.get_columns("subscription_plans")}
        if "ai_monthly_budget_toman" not in cols:
            op.add_column(
                "subscription_plans",
                sa.Column("ai_monthly_budget_toman", sa.Integer(), nullable=False, server_default="0"),
            )

    if insp.has_table("reseller_api_keys"):
        cols = {c["name"] for c in insp.get_columns("reseller_api_keys")}
        for col_name, length in (
            ("brand_name", 64),
            ("brand_logo_url", 500),
            ("brand_accent", 16),
            ("custom_domain", 128),
        ):
            if col_name not in cols:
                op.add_column(
                    "reseller_api_keys",
                    sa.Column(col_name, sa.String(length=length), nullable=False, server_default=""),
                )

    if not insp.has_table("ai_usage_logs"):
        op.create_table(
            "ai_usage_logs",
            sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
            sa.Column("user_telegram_id", sa.BigInteger(), sa.ForeignKey("users.telegram_id"), nullable=False),
            sa.Column("provider", sa.String(length=24), nullable=False),
            sa.Column("model", sa.String(length=64), nullable=False, server_default=""),
            sa.Column("units", sa.Integer(), nullable=False, server_default="0"),
            sa.Column("estimated_cost_toman", sa.Integer(), nullable=False, server_default="0"),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        )
        op.create_index("ix_ai_usage_logs_user_telegram_id", "ai_usage_logs", ["user_telegram_id"])
        op.create_index("ix_ai_usage_logs_provider", "ai_usage_logs", ["provider"])
        op.create_index("ix_ai_usage_logs_created_at", "ai_usage_logs", ["created_at"])


def downgrade() -> None:
    bind = op.get_bind()
    insp = sa.inspect(bind)
    if insp.has_table("ai_usage_logs"):
        op.drop_table("ai_usage_logs")
    if insp.has_table("reseller_api_keys"):
        with op.batch_alter_table("reseller_api_keys") as batch_op:
            for col_name in ("custom_domain", "brand_accent", "brand_logo_url", "brand_name"):
                batch_op.drop_column(col_name)
    if insp.has_table("subscription_plans"):
        with op.batch_alter_table("subscription_plans") as batch_op:
            batch_op.drop_column("ai_monthly_budget_toman")
