"""StillHot API — FastAPI application factory.

StillHot is a reminder, not a certified safety device.
"""

from __future__ import annotations

import asyncio
import contextlib
from collections.abc import AsyncIterator, Awaitable, Callable
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request, Response
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.api import alerts, auth, devices, events, households, sim, ws
from app.core.config import Settings, get_settings
from app.core.logging import configure_logging, get_logger
from app.core.security import rate_limiter
from app.db import init_db, is_memory_db, run_migrations, session_scope
from app.services import escalation, retention
from app.services.commands import bus
from app.services.detection import VERSION as DETECTOR_VERSION
from app.services.hub import hub
from app.services.notify import notifier_status
from app.sim.engine import engine

log = get_logger("main")

PRIVACY_NOTICE: dict[str, object] = {
    "title": "What StillHot collects, in plain language",
    "points": [
        "StillHot has no camera and no microphone.",
        "It measures how warm the cooktop is (one infrared reading) and whether there was movement nearby.",
        "Raw readings are kept for 7 days, then deleted.",
        (
            "The timeline keeps cooking events (“stove got hot at 5:12 pm”) for about 13 months. "
            "It never keeps a minute-by-minute record of anyone's movements."
        ),
        "Only people you add to your household can see it. We never sell data.",
        (
            "When you mark an alert as a false alarm, we keep that label with the readings around it "
            "to make StillHot more accurate."
        ),
        "The person living with StillHot should agree to it. You can record their consent in the app.",
        "You can remove a family member or delete the household at any time.",
    ],
    "disclaimer": (
        "StillHot is a reminder, not a certified safety device. It does not turn off the stove "
        "and cannot guarantee that a problem will be noticed."
    ),
}


async def _worker_loop() -> None:
    interval = get_settings().worker_interval_s
    tick = 0
    with session_scope() as session:
        escalation.recover_stale(session, stale_s=0)
    while True:
        await asyncio.sleep(interval)
        tick += 1
        try:
            await asyncio.to_thread(_worker_tick, tick)
        except Exception:
            log.exception("worker tick failed")


def _worker_tick(tick: int) -> None:
    with session_scope() as session:
        escalation.process_due(session)
        if tick % 10 == 0:
            escalation.run_watchdog(session)
            escalation.recover_stale(session)
        if tick % 600 == 0:
            retention.purge(session)


def check_production_settings(settings: Settings) -> None:
    """Outside dev, refuse the dev defaults: they are published in this (public) repository."""
    if settings.env == "dev":
        return
    weak = [
        name
        for name, value in (
            ("STILLHOT_JWT_SECRET", settings.jwt_secret),
            ("STILLHOT_TOKEN_PEPPER", settings.token_pepper),
        )
        if value.startswith("dev-only")
    ]
    if weak:
        raise RuntimeError(f"Set {' and '.join(weak)} outside dev: the dev defaults are public.")


def demo_seeding_allowed(settings: Settings) -> bool:
    """The demo login (amina@example.com / stillhot-demo) is public, so it only ever exists in dev."""
    if settings.seed_demo and settings.env != "dev":
        log.warning("STILLHOT_SEED_DEMO ignored outside dev: the demo password is published.")
        return False
    return settings.seed_demo


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    settings = get_settings()
    configure_logging()
    check_production_settings(settings)
    hub.bind_loop(asyncio.get_running_loop())
    if is_memory_db(settings.database_url):
        init_db()
    else:
        await asyncio.to_thread(run_migrations)
    if demo_seeding_allowed(settings):
        from app.seed import demo_playlists, seed

        with session_scope() as session:
            if seed(session):
                log.info("seeded demo data (sign in: amina@example.com / stillhot-demo)")
            for dev, playlist in demo_playlists(session):
                engine.register(dev, mode="scenario" if settings.sim_autostart else "idle", playlist=playlist)
    bus.add_sink(engine.command_sink)
    tasks: list[asyncio.Task[None]] = []
    if settings.start_workers:
        engine.start()
        tasks.append(asyncio.create_task(_worker_loop()))
        if settings.mqtt_url:
            from app.services import mqtt_ingest

            tasks.append(asyncio.create_task(mqtt_ingest.run(settings.mqtt_url)))
    log.info("StillHot API ready (detector %s, notifiers %s)", DETECTOR_VERSION, notifier_status())
    try:
        yield
    finally:
        bus.remove_sink(engine.command_sink)
        await engine.stop()
        for t in tasks:
            t.cancel()
            with contextlib.suppress(asyncio.CancelledError):
                await t


def create_app() -> FastAPI:
    settings = get_settings()
    app = FastAPI(
        title="StillHot API",
        version="0.1.0",
        description=(
            "Devices, households, alert routing with escalation, event timeline, live WebSocket feed and a "
            "device simulator. StillHot is a reminder, not a certified safety device."
        ),
        lifespan=lifespan,
    )
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    @app.middleware("http")
    async def global_rate_limit(
        request: Request, call_next: Callable[[Request], Awaitable[Response]]
    ) -> Response:
        ip = request.client.host if request.client else "unknown"
        if request.url.path.startswith("/api/") and not rate_limiter.allow(
            f"global:{ip}", settings.rate_limit_per_minute
        ):
            return JSONResponse({"detail": "Too many requests. Please wait a minute."}, status_code=429)
        return await call_next(request)

    for r in (
        auth.router,
        households.router,
        devices.router,
        events.router,
        alerts.router,
        sim.router,
        ws.router,
    ):
        app.include_router(r)

    @app.get("/healthz", tags=["meta"])
    def healthz() -> dict[str, object]:
        return {
            "ok": True,
            "detector_version": DETECTOR_VERSION,
            "notifiers": notifier_status(),
            "simulated_devices": len(engine.devices),
        }

    @app.get("/api/privacy", tags=["meta"])
    def privacy() -> dict[str, object]:
        return PRIVACY_NOTICE

    return app


app = create_app()
