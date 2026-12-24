"""Add drifted subscription_plans/coupons cols, shared_payment_links.coupon_code, and perf index.

Revision ID: 0004_drift_and_paylink_coupon
Revises: 0003_multiplatform_tiers
Create Date: 2026-12-24 12:30:00
"""
from __future__ import annotations

import sqlalchemy as sa

from alembic import op

revision = "0004_drift_and_paylink_coupon"
down_revision = "0003_multiplatform_tiers"
branch_labels = None
depends_on = None


def _add_columns_if_missing(table: str, cols: tuple[sa.Column, ...]) -> None:
    bind = op.get_bind()
    insp = sa.inspect(bind)
    if not insp.has_table(table):
        return
    existing = {c["name"] for c in insp.get_columns(table)}
    for col in cols:
        if col.name not in existing:
            op.add_column(table, col)


def upgrade() -> None:
    _add_columns_if_missing(
        "subscription_plans",
        (
            sa.Column("max_purchases", sa.Integer(), nullable=True),
            sa.Column("purchases_count", sa.Integer(), nullable=False, server_default="0"),
            sa.Column("badge_text", sa.String(length=48), nullable=True),
            sa.Column("original_price_toman", sa.Integer(), nullable=True),
            sa.Column("sale_ends_at", sa.DateTime(timezone=True), nullable=True),
        ),
    )
    _add_columns_if_missing(
        "coupons",
        (sa.Column("bound_telegram_id", sa.BigInteger(), nullable=True),),
    )
    _add_columns_if_missing(
        "shared_payment_links",
        (sa.Column("coupon_code", sa.String(length=48), nullable=True),),
    )

    bind = op.get_bind()
    insp = sa.inspect(bind)
    if insp.has_table("coupons"):
        existing_idx = {ix["name"] for ix in insp.get_indexes("coupons")}
        if "ix_coupons_bound_telegram_id" not in existing_idx:
            op.create_index("ix_coupons_bound_telegram_id", "coupons", ["bound_telegram_id"])
    if insp.has_table("download_jobs"):
        existing_idx = {ix["name"] for ix in insp.get_indexes("download_jobs")}
        if "ix_download_jobs_user_created" not in existing_idx:
            op.create_index(
                "ix_download_jobs_user_created",
                "download_jobs",
                ["user_telegram_id", "created_at"],
            )


def _drop_columns_if_present(table: str, cols: tuple[str, ...]) -> None:
    bind = op.get_bind()
    insp = sa.inspect(bind)
    if not insp.has_table(table):
        return
    existing = {c["name"] for c in insp.get_columns(table)}
    to_drop = [c for c in cols if c in existing]
    if not to_drop:
        return
    if bind.dialect.name == "sqlite":
        with op.batch_alter_table(table) as batch_op:
            for col_name in to_drop:
                batch_op.drop_column(col_name)
    else:
        for col_name in to_drop:
            op.drop_column(table, col_name)


def downgrade() -> None:
    bind = op.get_bind()
    insp = sa.inspect(bind)
    if insp.has_table("download_jobs"):
        existing_idx = {ix["name"] for ix in insp.get_indexes("download_jobs")}
        if "ix_download_jobs_user_created" in existing_idx:
            op.drop_index("ix_download_jobs_user_created", table_name="download_jobs")
    if insp.has_table("coupons"):
        existing_idx = {ix["name"] for ix in insp.get_indexes("coupons")}
        if "ix_coupons_bound_telegram_id" in existing_idx:
            op.drop_index("ix_coupons_bound_telegram_id", table_name="coupons")
    _drop_columns_if_present("shared_payment_links", ("coupon_code",))
    _drop_columns_if_present("coupons", ("bound_telegram_id",))
    _drop_columns_if_present(
        "subscription_plans",
        ("max_purchases", "purchases_count", "badge_text", "original_price_toman", "sale_ends_at"),
    )
