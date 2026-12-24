"""Wallet, ledger, and card-to-card top-up repository."""
from __future__ import annotations

from sqlalchemy import func, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from bot.db.models import TopupRequest, Wallet, WalletLedger, utcnow


class WalletRepository:
    def __init__(self, session: AsyncSession):
        self.session = session

    async def get_wallet(self, telegram_id: int) -> Wallet:
        res = await self.session.execute(select(Wallet).where(Wallet.user_telegram_id == telegram_id))
        wallet = res.scalar_one_or_none()
        if wallet is None:
            wallet = Wallet(user_telegram_id=telegram_id, balance=0)
            self.session.add(wallet)
            await self.session.flush()
        return wallet

    async def adjust_balance(
        self,
        telegram_id: int,
        delta: int,
        kind: str,
        reference: str | None = None,
        note: str | None = None,
    ) -> Wallet:
        wallet = await self.get_wallet(telegram_id)
        stmt = update(Wallet).where(Wallet.user_telegram_id == telegram_id)
        if delta < 0:
            stmt = stmt.where(Wallet.balance >= abs(delta))
        res = await self.session.execute(
            stmt.values(balance=Wallet.balance + delta).returning(Wallet.balance)
        )
        new_bal_row = res.first()
        if new_bal_row is None:
            raise ValueError("Insufficient wallet balance")
        new_balance = int(new_bal_row[0])
        await self.session.refresh(wallet)
        self.session.add(
            WalletLedger(
                user_telegram_id=telegram_id,
                delta=delta,
                balance_after=new_balance,
                kind=kind,
                reference=reference,
                note=note,
            )
        )
        await self.session.flush()
        return wallet

    async def list_ledger(self, telegram_id: int, limit: int = 20) -> list[WalletLedger]:
        res = await self.session.execute(
            select(WalletLedger)
            .where(WalletLedger.user_telegram_id == telegram_id)
            .order_by(WalletLedger.created_at.desc())
            .limit(limit)
        )
        return list(res.scalars().all())

    async def create_topup(
        self,
        telegram_id: int,
        amount: int,
        method: str = "card_manual",
        receipt_file_id: str | None = None,
        tracking_code: str | None = None,
        card_last4: str | None = None,
    ) -> TopupRequest:
        req = TopupRequest(
            user_telegram_id=telegram_id,
            amount=amount,
            method=method,
            status="pending",
            receipt_file_id=receipt_file_id,
            tracking_code=tracking_code,
            card_last4=card_last4,
        )
        self.session.add(req)
        await self.session.flush()
        return req

    async def count_pending_topups(self, telegram_id: int) -> int:
        res = await self.session.execute(
            select(func.count(TopupRequest.id)).where(
                TopupRequest.user_telegram_id == telegram_id,
                TopupRequest.status == "pending",
            )
        )
        return int(res.scalar_one() or 0)

    async def get_topup(self, topup_id: int) -> TopupRequest | None:
        res = await self.session.execute(select(TopupRequest).where(TopupRequest.id == topup_id))
        return res.scalar_one_or_none()

    async def list_topups(self, status: str | None = None, limit: int = 30) -> list[TopupRequest]:
        stmt = select(TopupRequest).order_by(TopupRequest.created_at.desc()).limit(limit)
        if status:
            stmt = stmt.where(TopupRequest.status == status)
        res = await self.session.execute(stmt)
        return list(res.scalars().all())

    async def resolve_topup(
        self,
        topup: TopupRequest,
        approved: bool,
        admin_id: int | None = None,
        admin_note: str | None = None,
    ) -> TopupRequest:
        new_status = "approved" if approved else "rejected"
        res = await self.session.execute(
            update(TopupRequest)
            .where(TopupRequest.id == topup.id, TopupRequest.status == "pending")
            .values(
                status=new_status,
                admin_id=admin_id,
                admin_note=admin_note,
                resolved_at=utcnow(),
            )
        )
        if res.rowcount != 1:
            raise ValueError("Top-up request already resolved")
        await self.session.refresh(topup)
        if approved:
            from bot.services.app_settings_service import apply_wallet_topup_bonus

            await self.adjust_balance(
                topup.user_telegram_id,
                topup.amount,
                kind="topup",
                reference=f"topup:{topup.id}",
                note="شارژ کارت‌به‌کارت تاییدشده",
            )
            await apply_wallet_topup_bonus(
                self.session,
                topup.user_telegram_id,
                topup.amount,
                f"topup:{topup.id}",
            )
        await self.session.flush()
        return topup
