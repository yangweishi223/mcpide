"""
Configuration management using pydantic-settings.
Loads from environment variables (prefixed PROXY_) and .env file.
"""

from pydantic_settings import BaseSettings


class Settings(BaseSettings):
    # --- Server ---
    host: str = "127.0.0.1"
    port: int = 9000

    # --- Upstream Anthropic ---
    anthropic_api_key: str = ""
    anthropic_base_url: str = "https://api.anthropic.com"

    # --- Upstream OpenAI ---
    openai_api_key: str = ""
    openai_base_url: str = "https://api.openai.com"

    # --- Authentication ---
    api_keys: str = ""  # comma-separated allowed keys; empty = no auth

    # --- Default proxy mode ---
    default_mode: str = "proxy"  # "proxy" | "bridge"

    # --- Logging ---
    log_dir: str = "logs"
    log_max_bytes: int = 5 * 1024 * 1024  # 5 MB
    log_backup_count: int = 3

    # --- Task Bridge (optional external connection) ---
    taskbridge_url: str = "http://127.0.0.1:8765"
    taskbridge_enabled: bool = False

    # --- Helpers ---
    @property
    def api_key_list(self) -> list[str]:
        """Return parsed list of allowed API keys."""
        if not self.api_keys:
            return []
        return [k.strip() for k in self.api_keys.split(",") if k.strip()]

    @property
    def auth_enabled(self) -> bool:
        return len(self.api_key_list) > 0

    model_config = {
        "env_prefix": "PROXY_",
        "env_file": ".env",
        "env_file_encoding": "utf-8",
        "extra": "ignore",
    }


# Singleton
settings = Settings()
