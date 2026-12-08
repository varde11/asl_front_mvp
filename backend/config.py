from pathlib import Path
from typing import Literal
from urllib.parse import urlsplit

from pydantic import model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

ROOT = Path(__file__).resolve().parent


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=ROOT / ".env", extra="ignore")
    app_env: Literal["development", "production"] = "development"
    database_url: str = f"sqlite:///{ROOT / 'data' / 'asl.sqlite3'}"
    public_origin: str = ""
    session_days: int = 7
    auth_rate_limit: int = 20  # attempts per IP, endpoint and ten-minute window

    @model_validator(mode="after")
    def validate_settings(self):
        if self.session_days < 1 or self.session_days > 30 or self.auth_rate_limit < 1:
            raise ValueError("Invalid session or rate-limit configuration.")
        if self.public_origin:
            origin = urlsplit(self.public_origin)
            if not origin.hostname or origin.path or origin.query or origin.fragment or origin.username:
                raise ValueError("PUBLIC_ORIGIN must be an origin, without a path or trailing slash.")
            if origin.scheme not in ("http", "https"):
                raise ValueError("PUBLIC_ORIGIN must use HTTP or HTTPS.")
        if self.app_env == "production" and not self.public_origin.startswith("https://"):
            raise ValueError("Production requires an HTTPS PUBLIC_ORIGIN.")
        if self.database_url.startswith("postgres://"):
            self.database_url = self.database_url.replace("postgres://", "postgresql+psycopg://", 1)
        elif self.database_url.startswith("postgresql://"):
            self.database_url = self.database_url.replace("postgresql://", "postgresql+psycopg://", 1)
        if not self.database_url.startswith(("sqlite:///", "postgresql+psycopg://")):
            raise ValueError("Use SQLite or PostgreSQL with the psycopg driver.")
        return self

    @property
    def origins(self):
        if self.app_env == "production":
            return {self.public_origin}
        return {
            "http://localhost:5173", "http://127.0.0.1:5173",
            "http://localhost:4173", "http://127.0.0.1:4173",
            "http://localhost:8000", "http://127.0.0.1:8000",
        } | ({self.public_origin} if self.public_origin else set())
