import os
from typing import List, Union
from pydantic import field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


_BACKEND_DIR = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
_DEFAULT_CHROMA_DIR = os.path.join(_BACKEND_DIR, "chroma_db")


class Settings(BaseSettings):
    PROJECT_NAME: str = "Autonomous Software Defect Analysis & Multi-Agent Triage Engine"
    ENV: str = "development"
    DEBUG: bool = True
    API_V1_STR: str = "/api/v1"
    
    # CORS: Allows local Next.js dev server, Vercel deployments, and custom domains
    BACKEND_CORS_ORIGINS: List[str] = [
        "http://localhost:3000",
        "http://127.0.0.1:3000",
        "http://localhost:8000",
        "http://127.0.0.1:8000",
        "*"
    ]

    @field_validator("BACKEND_CORS_ORIGINS", mode="before")
    @classmethod
    def assemble_cors_origins(cls, v: Union[str, List[str]]) -> List[str]:
        if isinstance(v, str) and not v.startswith("["):
            return [i.strip() for i in v.split(",") if i.strip()]
        elif isinstance(v, list):
            return v
        return ["*"]

    # Database Settings: Defaults to local SQLite, easily overridden with Supabase PostgreSQL URL
    DATABASE_URL: str = "sqlite+aiosqlite:///./defect_engine.db"

    # Vector DB Settings (single absolute path anchored to backend/chroma_db)
    CHROMA_PERSIST_DIR: str = _DEFAULT_CHROMA_DIR
    EMBEDDING_MODEL_NAME: str = "all-MiniLM-L6-v2"

    @field_validator("CHROMA_PERSIST_DIR", mode="before")
    @classmethod
    def resolve_chroma_dir(cls, v: str) -> str:
        if not v:
            return _DEFAULT_CHROMA_DIR
        if os.path.isabs(v):
            return v
        return os.path.abspath(os.path.join(_BACKEND_DIR, v))

    # LLM Settings (Optional, supports any OpenAI-compatible provider)
    OPENAI_API_KEY: str = ""
    OPENAI_BASE_URL: str = ""
    OPENAI_MODEL: str = "gpt-4o-mini"
    OPENAI_TIMEOUT: float = 20.0

    # Rate Limiting Settings
    RATE_LIMIT_ENABLED: bool = True
    DEFAULT_RATE_LIMIT: str = "60/minute"
    SUBMISSION_RATE_LIMIT: str = "15/minute"
    SEARCH_RATE_LIMIT: str = "30/minute"
    ANALYTICS_RATE_LIMIT: str = "30/minute"

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore"
    )


settings = Settings()
