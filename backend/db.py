"""
Neon PostgreSQL Async Connection Pool & RLS Session Context Manager.

Uses:
  - DATABASE_URL        : Neon pooled connection string (PgBouncer) for runtime queries
  - DATABASE_URL_DIRECT : Neon direct connection string for migrations/admin tasks

PgBouncer compatibility:
  - statement_cache_size=0 is enforced on pooled connections.
  - channel_binding query param (emitted by Neon dashboard URLs) is stripped from
    DSN query params because asyncpg forwards unknown params as server_settings.
"""

from contextlib import asynccontextmanager
import json
import os
from pathlib import Path
from typing import AsyncIterator, Optional
from urllib.parse import parse_qsl, urlencode, urlparse, urlunparse

import asyncpg
from dotenv import load_dotenv

# Load root .env and backend/.env for local development without overriding
# environment variables already injected by Railway or the shell.
_backend_dir = Path(__file__).resolve().parent
load_dotenv(_backend_dir.parent / ".env", override=False)
load_dotenv(_backend_dir / ".env", override=False)

_pool: Optional[asyncpg.Pool] = None
_pool_dsn: Optional[str] = None


def normalize_database_url(url: Optional[str]) -> Optional[str]:
    """Normalize a PostgreSQL DSN for asyncpg + Neon compatibility."""
    if not url or not url.strip():
        return None

    cleaned = url.strip()
    if cleaned.startswith("postgres://"):
        cleaned = "postgresql://" + cleaned[len("postgres://") :]

    parsed = urlparse(cleaned)
    query_items = [
        (k, v)
        for k, v in parse_qsl(parsed.query, keep_blank_values=True)
        if k.lower() != "channel_binding"
    ]

    host = (parsed.hostname or "").lower()
    has_sslmode = any(k.lower() == "sslmode" for k, _ in query_items)
    if not has_sslmode and host not in ("", "localhost", "127.0.0.1", "::1"):
        query_items.append(("sslmode", "require"))

    new_query = urlencode(query_items)
    return urlunparse(parsed._replace(query=new_query))


def get_pooled_database_url() -> Optional[str]:
    """Return the Neon pooled connection URL for regular application queries."""
    raw = os.getenv("DATABASE_URL") or os.getenv("POSTGRES_URL")
    return normalize_database_url(raw)


def get_direct_database_url() -> Optional[str]:
    """Return the Neon direct connection URL for DDL migrations & admin checks."""
    raw = (
        os.getenv("DATABASE_URL_DIRECT")
        or os.getenv("DATABASE_URL_UNPOOLED")
        or os.getenv("DIRECT_DATABASE_URL")
        or os.getenv("DATABASE_URL")
        or os.getenv("POSTGRES_URL")
    )
    return normalize_database_url(raw)


async def _init_connection(conn: asyncpg.Connection) -> None:
    """Register native JSON/JSONB codecs on each pooled connection."""
    await conn.set_type_codec(
        "jsonb",
        encoder=json.dumps,
        decoder=json.loads,
        schema="pg_catalog",
    )
    await conn.set_type_codec(
        "json",
        encoder=json.dumps,
        decoder=json.loads,
        schema="pg_catalog",
    )


async def init_db_pool() -> Optional[asyncpg.Pool]:
    """Initialize the global asyncpg connection pool if DATABASE_URL is configured."""
    global _pool, _pool_dsn
    dsn = get_pooled_database_url()
    if not dsn:
        return None

    if _pool is not None and _pool_dsn == dsn:
        return _pool

    if _pool is not None:
        await close_db_pool()

    min_size = int(os.getenv("DB_POOL_MIN_SIZE", "1"))
    max_size = int(os.getenv("DB_POOL_MAX_SIZE", "10"))

    _pool = await asyncpg.create_pool(
        dsn=dsn,
        min_size=min_size,
        max_size=max_size,
        statement_cache_size=0,  # Required for Neon PgBouncer transaction pooling
        command_timeout=15.0,
        timeout=10.0,
        init=_init_connection,
    )
    _pool_dsn = dsn
    return _pool


async def close_db_pool() -> None:
    """Close the global asyncpg connection pool cleanly on shutdown."""
    global _pool, _pool_dsn
    if _pool is not None:
        await _pool.close()
        _pool = None
        _pool_dsn = None


async def get_db_pool() -> asyncpg.Pool:
    """Return an active asyncpg pool, initializing lazily if needed."""
    global _pool
    if _pool is None:
        pool = await init_db_pool()
        if pool is None:
            raise RuntimeError("DATABASE_URL is not configured")
        return pool
    return _pool


@asynccontextmanager
async def db_transaction(
    user_id: Optional[str] = None,
    guest_session_id: Optional[str] = None,
) -> AsyncIterator[asyncpg.Connection]:
    """
    Acquire a pooled connection inside a transaction and bind Neon RLS GUCs:
      - app.current_user_id
      - app.claim_guest_session_id
    """
    pool = await get_db_pool()
    async with pool.acquire() as conn:
        async with conn.transaction():
            await conn.execute(
                "SELECT set_config('app.current_user_id', $1, true), "
                "set_config('app.claim_guest_session_id', $2, true)",
                user_id or "",
                guest_session_id or "",
            )
            yield conn


async def check_db_connection() -> bool:
    """Verify Neon connectivity with a lightweight SELECT 1 probe."""
    if not get_pooled_database_url():
        return False
    try:
        pool = await get_db_pool()
        async with pool.acquire() as conn:
            val = await conn.fetchval("SELECT 1")
            return val == 1
    except Exception:
        return False
