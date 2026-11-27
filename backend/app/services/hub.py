"""In-process pub/sub for the household WebSocket feed.

Services publish from sync code (FastAPI thread pool) or the event loop; each
subscriber gets its own bounded queue so a slow browser can't block others.
"""

from __future__ import annotations

import asyncio
import contextlib
import threading
from typing import Any


class Hub:
    def __init__(self) -> None:
        self._subs: dict[int, set[asyncio.Queue[dict[str, Any]]]] = {}
        self._lock = threading.Lock()
        self._loop: asyncio.AbstractEventLoop | None = None
        self.published: list[tuple[int, dict[str, Any]]] = []  # last messages, for tests/debug
        self._keep = 200

    def bind_loop(self, loop: asyncio.AbstractEventLoop) -> None:
        self._loop = loop

    def subscribe(self, household_id: int) -> asyncio.Queue[dict[str, Any]]:
        q: asyncio.Queue[dict[str, Any]] = asyncio.Queue(maxsize=500)
        with self._lock:
            self._subs.setdefault(household_id, set()).add(q)
        return q

    def unsubscribe(self, household_id: int, q: asyncio.Queue[dict[str, Any]]) -> None:
        with self._lock:
            subs = self._subs.get(household_id)
            if subs:
                subs.discard(q)
                if not subs:
                    del self._subs[household_id]

    def subscriber_count(self, household_id: int) -> int:
        with self._lock:
            return len(self._subs.get(household_id, ()))

    def publish(self, household_id: int, message: dict[str, Any]) -> None:
        with self._lock:
            self.published.append((household_id, message))
            if len(self.published) > self._keep:
                del self.published[: len(self.published) - self._keep]
            queues = list(self._subs.get(household_id, ()))
        for q in queues:
            self._put(q, message)

    def _put(self, q: asyncio.Queue[dict[str, Any]], message: dict[str, Any]) -> None:
        def put() -> None:
            if q.full():
                with contextlib.suppress(asyncio.QueueEmpty):
                    q.get_nowait()  # drop the oldest rather than block
            q.put_nowait(message)

        try:
            running = asyncio.get_running_loop()
        except RuntimeError:
            running = None
        if running is not None and (self._loop is None or running is self._loop):
            put()
        elif self._loop is not None and not self._loop.is_closed():
            self._loop.call_soon_threadsafe(put)
        else:
            put()


hub = Hub()
