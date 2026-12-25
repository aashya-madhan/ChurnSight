from pydantic_settings import BaseSettings

# Known insecure placeholder values that must not be used in production
_INSECURE_DEFAULTS = {
    "dev-secret-key-change-in-production",
    "change-this-to-a-long-random-secret-key",
}


class Settings(BaseSettings):
    database_url: str = "sqlite+aiosqlite:///./churnsight.db"
    secret_key: str = "dev-secret-key-change-in-production"
    algorithm: str = "HS256"
    access_token_expire_minutes: int = 30
    # APP_ENV controls runtime validation. Set to "production" in production deployments.
    app_env: str = "development"

    class Config:
        env_file = ".env"


settings = Settings()

# Validate secret strength in production mode at import time.
if settings.app_env == "production":
    if settings.secret_key in _INSECURE_DEFAULTS:
        raise RuntimeError(
            "SECRET_KEY is set to an insecure default value. "
            "Generate a secure key with: python -c \"import secrets; print(secrets.token_hex(32))\""
        )
    if len(settings.secret_key) < 32:
        raise RuntimeError(
            f"SECRET_KEY must be at least 32 characters in production (got {len(settings.secret_key)})."
        )
