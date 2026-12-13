from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    app_name: str = "my-warehouse-api"
    app_version: str = "dev"
    api_prefix: str = "/api"
    database_url: str = "sqlite:///./my_warehouse.db"
    jwt_secret: str = "change-me"
    jwt_algorithm: str = "HS256"
    access_token_minutes: int = 30
    refresh_token_days: int = 30
    persistent_login_days: int = 365
    auth_cookie_name: str = "mw_refresh_token"
    auth_cookie_secure: bool = False
    auth_cookie_samesite: str = "lax"
    frontend_url: str = "http://localhost:4200"
    cors_origins: str = "http://localhost:4200"
    secret_encryption_key: str = "change-me-secret-key"
    media_root: str = "./media"
    media_url_path: str = "/media"
    log_level: str = "INFO"


settings = Settings()
