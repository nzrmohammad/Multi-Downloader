"""Add safe foreign keys on legacy user-owned tables and widen scheduled_posts.job_uid.

Revision ID: 0005_fks_and_bridge_width
Revises: 0004_drift_and_paylink_coupon
Create Date: 2026-12-24 13:55:00
"""
from __future__ import annotations

import sqlalchemy as sa

from alembic import op

revision = "0005_fks_and_bridge_width"
down_revision = "0004_drift_and_paylink_coupon"
branch_labels = None
depends_on = None

_USER_FK_SPECS: tuple[tuple[str, str, str], ...] = (
    ("wallet_ledger", "fk_wallet_ledger_user", "user_telegram_id"),
    ("topup_requests", "fk_topup_requests_user", "user_telegram_id"),
    ("orders", "fk_orders_user", "user_telegram_id"),
    ("support_tickets", "fk_support_tickets_user", "user_telegram_id"),
    ("lucky_wheel_spins", "fk_lucky_wheel_spins_user", "user_telegram_id"),
    ("shared_payment_links", "fk_shared_paylinks_creator", "creator_telegram_id"),
    ("crypto_invoices", "fk_crypto_invoices_user", "user_telegram_id"),
)


def upgrade() -> None:
    bind = op.get_bind()
    insp = sa.inspect(bind)
    dialect = bind.dialect.name

    if insp.has_table("scheduled_posts"):
        if dialect == "postgresql":
            op.alter_column(
                "scheduled_posts",
                "job_uid",
                existing_type=sa.String(length=32),
                type_=sa.String(length=64),
                existing_nullable=False,
            )
        else:
            with op.batch_alter_table("scheduled_posts") as batch_op:
                batch_op.alter_column(
                    "job_uid",
                    existing_type=sa.String(length=32),
                    type_=sa.String(length=64),
                    existing_nullable=False,
                )

    if dialect == "postgresql":
        for table, fk_name, col in _USER_FK_SPECS:
            if not insp.has_table(table):
                continue
            existing_fks = {fk["name"] for fk in insp.get_foreign_keys(table) if fk.get("name")}
            if fk_name not in existing_fks:
                op.create_foreign_key(
                    fk_name,
                    table,
                    "users",
                    [col],
                    ["telegram_id"],
                )
        if insp.has_table("user_gifts"):
            existing_fks = {fk["name"] for fk in insp.get_foreign_keys("user_gifts") if fk.get("name")}
            if "fk_user_gifts_sender" not in existing_fks:
                op.create_foreign_key(
                    "fk_user_gifts_sender",
                    "user_gifts",
                    "users",
                    ["sender_telegram_id"],
                    ["telegram_id"],
                )
            if "fk_user_gifts_plan" not in existing_fks:
                op.create_foreign_key(
                    "fk_user_gifts_plan",
                    "user_gifts",
                    "subscription_plans",
                    ["plan_id"],
                    ["id"],
                    ondelete="SET NULL",
                )


def downgrade() -> None:
    bind = op.get_bind()
    insp = sa.inspect(bind)
    dialect = bind.dialect.name
    if dialect == "postgresql":
        if insp.has_table("user_gifts"):
            existing_fks = {fk["name"] for fk in insp.get_foreign_keys("user_gifts") if fk.get("name")}
            if "fk_user_gifts_sender" in existing_fks:
                op.drop_constraint("fk_user_gifts_sender", "user_gifts", type_="foreignkey")
            if "fk_user_gifts_plan" in existing_fks:
                op.drop_constraint("fk_user_gifts_plan", "user_gifts", type_="foreignkey")
        for table, fk_name, _col in _USER_FK_SPECS:
            if not insp.has_table(table):
                continue
            existing_fks = {fk["name"] for fk in insp.get_foreign_keys(table) if fk.get("name")}
            if fk_name in existing_fks:
                op.drop_constraint(fk_name, table, type_="foreignkey")
    if insp.has_table("scheduled_posts"):
        if dialect == "postgresql":
            op.alter_column(
                "scheduled_posts",
                "job_uid",
                existing_type=sa.String(length=64),
                type_=sa.String(length=32),
                existing_nullable=False,
            )
        else:
            with op.batch_alter_table("scheduled_posts") as batch_op:
                batch_op.alter_column(
                    "job_uid",
                    existing_type=sa.String(length=64),
                    type_=sa.String(length=32),
                    existing_nullable=False,
                )
