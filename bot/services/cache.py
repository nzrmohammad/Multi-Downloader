"""FastCache: in-memory + Redis cache-aside and Pub/Sub progress broadcaster."""
from __future__ import annotations

import json
import time
from typing import Any

from redis.asyncio import Redis


class FastCache:
    """Two-tier cache (local TTL dict + optional Redis) plus Pub/Sub for worker progress."""

    def __init__(self, redis_client: Redis | None = None):
        self.redis = redis_client
        self._mem: dict[str, tuple[float, Any]] = {}

    async def get_json(self, key: str) -> Any | None:
        now = time.monotonic()
        entry = self._mem.get(key)
        if entry is not None:
            exp, val = entry
            if exp > now:
                return val
            self._mem.pop(key, None)

        if self.redis is not None:
            raw = await self.redis.get(key)
            if raw is not None:
                val = json.loads(raw)
                self._mem[key] = (now + 15.0, val)
                return val
        return None

    async def set_json(self, key: str, value: Any, ttl_seconds: int = 60) -> None:
        self._mem[key] = (time.monotonic() + min(ttl_seconds, 30), value)
        if self.redis is not None:
            await self.redis.set(key, json.dumps(value, ensure_ascii=False), ex=ttl_seconds)

    async def delete(self, key: str) -> None:
        self._mem.pop(key, None)
        if self.redis is not None:
            await self.redis.delete(key)

    async def pop_json(self, key: str) -> Any | None:
        """Atomically fetch and remove a JSON key across local cache and Redis."""
        entry = self._mem.pop(key, None)
        mem_val = entry[1] if (entry is not None and entry[0] > time.monotonic()) else None
        if self.redis is not None:
            if hasattr(self.redis, "getdel"):
                raw = await self.redis.getdel(key)
            else:
                raw = await self.redis.get(key)
                if raw is not None:
                    await self.redis.delete(key)
            if isinstance(raw, (bytes, str)):
                return json.loads(raw)
            return None
        return mem_val

    async def publish_progress(self, user_id: int, payload: dict[str, Any]) -> None:
        if self.redis is None:
            return
        channel = f"progress:{user_id}"
        await self.redis.publish(channel, json.dumps(payload, ensure_ascii=False))
