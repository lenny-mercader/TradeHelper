import os
from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict


# Set by Render on its servers: the site itself, not someone's computer.
ON_RENDER = os.environ.get("RENDER") == "true"


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    database_url: str
    massive_api_key: str

    # Clerk. Optional so the scheduled jobs (which don't authenticate anyone) can run without them;
    # the API refuses authenticated routes / webhooks while they are missing.
    clerk_secret_key: str | None = None
    clerk_webhook_signing_secret: str | None = None
    # Origins allowed to use a Clerk session token (Clerk's CSRF recommendation).
    # Override with a JSON list, e.g. AUTHORIZED_PARTIES='["https://example.com"]'.
    authorized_parties: list[str] = [
        "https://trade-helper-rho.vercel.app",
        *([] if ON_RENDER else ["http://localhost:5173"]),
    ]

    # Who signs the user in for an AI assistant connected to /mcp (public: every visitor's browser knows it).
    clerk_issuer: str = "https://needed-dory-2420.clerk.accounts.dev"

    # Brevo (e-mails of triggered price alerts): the API key and the verified sender address.
    # Optional: without them the jobs skip the e-mails.
    brevo_api_key: str | None = None
    alert_sender_email: str | None = None
    # Links in those e-mails.
    site_url: str = "https://trade-helper-rho.vercel.app"

    # Depth of the history loaded the first time an instrument is opened.
    history_years: int = 5

    @property
    def mcp_url(self) -> str:
        """The address the user gives their AI assistant (front/vercel.json leads it here)."""
        return f"{self.site_url}/mcp"

    @property
    def sqlalchemy_url(self) -> str:
        """Neon/Render give `postgresql://` URLs; SQLAlchemy needs the psycopg 3 driver name."""
        url = self.database_url
        for prefix in ("postgresql://", "postgres://"):
            if url.startswith(prefix):
                return "postgresql+psycopg://" + url.removeprefix(prefix)
        return url


@lru_cache
def get_settings() -> Settings:
    return Settings()
