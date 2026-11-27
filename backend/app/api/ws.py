"""WebSocket live feed: ``/ws/households/{id}?token=...``.

Messages: ``hello``, ``device_state`` (each sample), ``device``, ``event``,
``alert``, ``notification`` and ``ping``.
"""

from __future__ import annotations

import asyncio
import contextlib

from fastapi import APIRouter, WebSocket, WebSocketDisconnect
from fastapi.exceptions import HTTPException

from app.api.deps import household_access, principal_from_token
from app.db import session_scope
from app.services.hub import hub

router = APIRouter()


@router.websocket("/ws/households/{household_id}")
async def household_feed(websocket: WebSocket, household_id: int, token: str | None = None) -> None:
    with session_scope() as session:
        principal = principal_from_token(session, token)
        allowed = False
        if principal is not None:
            try:
                household_access(session, principal, household_id)
                allowed = True
            except HTTPException:
                allowed = False
    if not allowed:
        await websocket.close(code=4401)
        return
    await websocket.accept()
    queue = hub.subscribe(household_id)
    try:
        await websocket.send_json({"type": "hello", "household_id": household_id})
        while True:
            try:
                msg = await asyncio.wait_for(queue.get(), timeout=25)
            except TimeoutError:
                msg = {"type": "ping"}
            await websocket.send_json(msg)
    except (WebSocketDisconnect, RuntimeError):
        pass
    finally:
        hub.unsubscribe(household_id, queue)
        with contextlib.suppress(RuntimeError):
            await websocket.close()
