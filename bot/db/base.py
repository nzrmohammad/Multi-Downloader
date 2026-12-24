"""Async database engine and session factory."""
from __future__ import annotations

from pathlib import Path

from sqlalchemy import event, inspect, text
from sqlalchemy.ext.asyncio import (
    AsyncEngine,
    AsyncSession,
    async_sessionmaker,
    create_async_engine,
)

from bot.db.models import Base


def create_engine_and_session(database_url: str) -> tuple[AsyncEngine, async_sessionmaker[AsyncSession]]:
    """Create async SQLAlchemy engine and session factory for PostgreSQL or SQLite."""
    if database_url.startswith("sqlite"):
        # Ensure parent directory exists for SQLite file URLs
        db_part = database_url.split("///", 1)[-1]
        if db_part and db_part != ":memory:":
            Path(db_part).parent.mkdir(parents=True, exist_ok=True)
        engine = create_async_engine(database_url, echo=False, future=True)

        @event.listens_for(engine.sync_engine, "connect")
        def _set_sqlite_pragmas(dbapi_connection: object, _connection_record: object) -> None:
            cursor = dbapi_connection.cursor()  # type: ignore[attr-defined]
            cursor.execute("PRAGMA journal_mode=WAL;")
            cursor.execute("PRAGMA synchronous=NORMAL;")
            cursor.execute("PRAGMA busy_timeout=5000;")
            cursor.close()
    else:
        engine = create_async_engine(
            database_url,
            echo=False,
            pool_size=20,
            max_overflow=20,
            pool_pre_ping=True,
        )
    session_factory = async_sessionmaker(engine, expire_on_commit=False, class_=AsyncSession)
    return engine, session_factory


def _sync_additive_columns(sync_conn) -> None:
    insp = inspect(sync_conn)
    if insp.has_table("users"):
        cols = {c["name"] for c in insp.get_columns("users")}
        if "email" not in cols:
            sync_conn.execute(text("ALTER TABLE users ADD COLUMN email VARCHAR(254)"))
            sync_conn.execute(text("CREATE UNIQUE INDEX IF NOT EXISTS uq_users_email ON users (email)"))
    if insp.has_table("subscription_plans"):
        plan_cols = {c["name"] for c in insp.get_columns("subscription_plans")}
        if "max_purchases" not in plan_cols:
            sync_conn.execute(text("ALTER TABLE subscription_plans ADD COLUMN max_purchases INTEGER"))
        if "purchases_count" not in plan_cols:
            sync_conn.execute(text("ALTER TABLE subscription_plans ADD COLUMN purchases_count INTEGER NOT NULL DEFAULT 0"))
        if "badge_text" not in plan_cols:
            sync_conn.execute(text("ALTER TABLE subscription_plans ADD COLUMN badge_text VARCHAR(48)"))
        if "original_price_toman" not in plan_cols:
            sync_conn.execute(text("ALTER TABLE subscription_plans ADD COLUMN original_price_toman INTEGER"))
        if "sale_ends_at" not in plan_cols:
            ts_type = "TIMESTAMP WITH TIME ZONE" if sync_conn.dialect.name == "postgresql" else "TIMESTAMP"
            sync_conn.execute(text(f"ALTER TABLE subscription_plans ADD COLUMN sale_ends_at {ts_type}"))
    if insp.has_table("coupons"):
        coupon_cols = {c["name"] for c in insp.get_columns("coupons")}
        if "bound_telegram_id" not in coupon_cols:
            sync_conn.execute(text("ALTER TABLE coupons ADD COLUMN bound_telegram_id BIGINT"))
            sync_conn.execute(text("CREATE INDEX IF NOT EXISTS ix_coupons_bound_telegram_id ON coupons (bound_telegram_id)"))
    if insp.has_table("shared_payment_links"):
        spl_cols = {c["name"] for c in insp.get_columns("shared_payment_links")}
        if "coupon_code" not in spl_cols:
            sync_conn.execute(text("ALTER TABLE shared_payment_links ADD COLUMN coupon_code VARCHAR(48)"))


async def init_db(engine: AsyncEngine) -> None:
    """Create missing tables and additive columns safely at startup."""
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
        await conn.run_sync(_sync_additive_columns)
