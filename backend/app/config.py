from pydantic_settings import BaseSettings

# Known insecure placeholder values that must not be used in production
_INSECURE_DEFAULTS = {
    "dev-secret-key-change-in-production",
    "change-this-to-a-long-random-secret-key",
}

# Supported APP_ENV values (after normalisation). Any other value is rejected at startup.
_SUPPORTED_ENVS = {"development", "production", "staging", "test"}


class Settings(BaseSettings):
    database_url: str = "sqlite+aiosqlite:///./churnsight.db"
    secret_key: str = "dev-secret-key-change-in-production"
    algorithm: str = "HS256"
    access_token_expire_minutes: int = 30
    # APP_ENV controls runtime validation.
    # Supported values (case-insensitive): development, staging, test, production.
    # Set to "production" on live deployments to enforce secret-key strength checks.
    app_env: str = "development"

    class Config:
        env_file = ".env"


settings = Settings()

# Normalise: strip whitespace and lowercase so "Production", "PRODUCTION" and
# " production " all resolve to "production".
_resolved_env = settings.app_env.strip().lower()
if _resolved_env not in _SUPPORTED_ENVS:
    raise RuntimeError(
        f"APP_ENV={settings.app_env!r} is not a recognised environment. "
        f"Supported values: {', '.join(sorted(_SUPPORTED_ENVS))}."
    )
# Expose the normalised value so the rest of the app always sees a clean string.
settings.app_env = _resolved_env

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
