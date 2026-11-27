"""Application settings. Every secret comes from the environment; see ``.env.example``."""

from __future__ import annotations

from functools import lru_cache
from pathlib import Path

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict

REPO_ROOT = Path(__file__).resolve().parents[3]


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_prefix="STILLHOT_", env_file=".env", extra="ignore")

    env: str = "dev"
    database_url: str = "sqlite:///./stillhot.db"
    # Dev-only default; production must set STILLHOT_JWT_SECRET (checked at startup).
    jwt_secret: str = "dev-only-insecure-secret-change-me"  # noqa: S105 - dev default, refused outside dev
    jwt_ttl_minutes: int = 60 * 24 * 7
    token_pepper: str = "dev-only-pepper"  # noqa: S105 - dev default, override via env
    cors_origins: list[str] = Field(
        default_factory=lambda: ["http://localhost:5173", "http://127.0.0.1:5173", "http://localhost:4173"]
    )

    shared_dir: Path = REPO_ROOT / "shared"

    # MQTT ingest is optional. Without it, devices and the simulator use HTTP.
    mqtt_url: str | None = None

    # Notification adapters. Nothing here is committed; see .env.example.
    vapid_private_key: str | None = None
    vapid_public_key: str | None = None
    vapid_subject: str = "mailto:alerts@stillhot.example"
    smtp_host: str | None = None
    smtp_port: int = 1025
    smtp_from: str = "StillHot <alerts@stillhot.example>"

    # Retention (privacy notice promises these numbers).
    telemetry_retention_days: int = 7
    event_retention_days: int = 400

    # Watchdog: a device silent this long is offline.
    offline_after_s: int = 180
    offline_notice_after_s: int = 1800

    # Background workers
    worker_interval_s: float = 1.0
    start_workers: bool = True
    seed_demo: bool = True
    sim_autostart: bool = False
    sim_default_time_scale: float = 10.0
    sim_session_ttl_minutes: int = 120

    # Rate limiting (requests per minute)
    rate_limit_per_minute: int = 600
    login_rate_limit_per_minute: int = 10

    @property
    def is_sqlite(self) -> bool:
        return self.database_url.startswith("sqlite")


@lru_cache
def get_settings() -> Settings:
    return Settings()
