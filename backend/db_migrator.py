"""
Database Migrator and Schema Verification Module for Neon PostgreSQL.

Provides:
  1. check_schema()   -> Inspects Neon tables, columns, indexes, and functions.
  2. run_migrations() -> Executes idempotent Neon schema DDL using DATABASE_URL_DIRECT.
  3. CLI runner       -> Run directly via `python db_migrator.py` or `python db_migrator.py --migrate`.
"""

import asyncio
from pathlib import Path
import sys
from typing import Any, Dict, Optional

import asyncpg

from db import get_direct_database_url, normalize_database_url

REQUIRED_TABLES = [
    "profiles",
    "dosha_assessments",
    "symptom_history",
    "user_engagement",
    "user_identity_mappings",
    "legacy_supabase_accounts",
]

REQUIRED_DOSHA_COLUMNS = [
    "user_id",
    "dominant_dosha",
    "vata_score",
    "pitta_score",
    "kapha_score",
    "answers",
    "confidence",
    "secondary_dosha",
    "secondary_confidence",
    "prediction_source",
    "key_traits",
    "status",
    "guest_session_id",
    "claimed_at",
    "original_guest_session_id",
    "created_at",
    "updated_at",
]

REQUIRED_PROFILE_COLUMNS = [
    "user_id",
    "full_name",
    "dominant_dosha",
    "vata_percentage",
    "pitta_percentage",
    "kapha_percentage",
    "assessment_completed",
    "created_at",
    "updated_at",
]

REQUIRED_FUNCTIONS = [
    "update_updated_at_column",
    "claim_guest_assessment",
    "resolve_or_link_user_identity",
]


def get_database_url() -> Optional[str]:
    """Retrieve normalized direct Neon PostgreSQL connection string for migrations."""
    return get_direct_database_url()


def get_neon_migration_sql() -> str:
    """Load the canonical idempotent Neon schema migration scripts in order."""
    base_candidates = [
        Path(__file__).parent / "migrations",
        Path("backend/migrations"),
        Path("migrations"),
    ]
    ordered_files = [
        "001_neon_initial_schema.sql",
        "003_user_identity_mapping.sql",
        "002_neon_enforce_rls_force.sql",
    ]
    for base in base_candidates:
        first = base / ordered_files[0]
        if first.exists():
            chunks = []
            for fname in ordered_files:
                fpath = base / fname
                if fpath.exists():
                    chunks.append(fpath.read_text(encoding="utf-8"))
            return "\n\n".join(chunks)
    raise FileNotFoundError("Could not locate 001_neon_initial_schema.sql migration script.")


async def check_schema_postgres(db_url: str) -> Dict[str, Any]:
    """Check Neon database schema using direct PostgreSQL connection via asyncpg."""
    normalized = normalize_database_url(db_url) or db_url

    result: Dict[str, Any] = {
        "connected": True,
        "method": "postgres",
        "tables": {},
        "missing_tables": [],
        "missing_columns": [],
        "functions": {},
        "missing_functions": [],
        "all_ready": False,
    }

    conn = await asyncpg.connect(normalized, statement_cache_size=0)
    try:
        table_rows = await conn.fetch(
            """
            SELECT table_name
            FROM information_schema.tables
            WHERE table_schema = 'public'
            """
        )
        existing_tables = {r["table_name"] for r in table_rows}

        for table in REQUIRED_TABLES:
            present = table in existing_tables
            result["tables"][table] = present
            if not present:
                result["missing_tables"].append(table)

        if "dosha_assessments" in existing_tables:
            col_rows = await conn.fetch(
                """
                SELECT column_name, is_nullable
                FROM information_schema.columns
                WHERE table_schema = 'public' AND table_name = 'dosha_assessments'
                """
            )
            existing_cols = {r["column_name"]: r["is_nullable"] for r in col_rows}
            result["dosha_assessments_user_id_nullable"] = existing_cols.get("user_id") == "YES"

            for col in REQUIRED_DOSHA_COLUMNS:
                if col not in existing_cols:
                    result["missing_columns"].append(f"dosha_assessments.{col}")

        if "profiles" in existing_tables:
            prof_rows = await conn.fetch(
                """
                SELECT column_name
                FROM information_schema.columns
                WHERE table_schema = 'public' AND table_name = 'profiles'
                """
            )
            existing_prof_cols = {r["column_name"] for r in prof_rows}
            for col in REQUIRED_PROFILE_COLUMNS:
                if col not in existing_prof_cols:
                    result["missing_columns"].append(f"profiles.{col}")

        fn_rows = await conn.fetch(
            """
            SELECT routine_name
            FROM information_schema.routines
            WHERE routine_schema = 'public'
            """
        )
        existing_fns = {r["routine_name"] for r in fn_rows}
        for fn in REQUIRED_FUNCTIONS:
            present = fn in existing_fns
            result["functions"][fn] = present
            if not present:
                result["missing_functions"].append(fn)

        result["all_ready"] = (
            len(result["missing_tables"]) == 0
            and len(result["missing_columns"]) == 0
            and len(result["missing_functions"]) == 0
        )
    finally:
        await conn.close()

    return result


async def check_schema() -> Dict[str, Any]:
    """Inspect Neon PostgreSQL schema readiness via DATABASE_URL_DIRECT / DATABASE_URL."""
    db_url = get_database_url()
    if not db_url:
        return {
            "connected": False,
            "error": "Neither DATABASE_URL_DIRECT nor DATABASE_URL is configured.",
            "all_ready": False,
        }

    try:
        return await check_schema_postgres(db_url)
    except Exception as exc:
        return {
            "connected": False,
            "method": "postgres",
            "error": f"Neon schema check failed: {exc}",
            "all_ready": False,
        }


async def run_migrations(db_url: Optional[str] = None) -> Dict[str, Any]:
    """Execute idempotent Neon migrations using direct PostgreSQL connection."""
    url = normalize_database_url(db_url) if db_url else get_database_url()
    if not url:
        return {
            "success": False,
            "error": (
                "Cannot run migrations: DATABASE_URL_DIRECT / DATABASE_URL is not set. "
                "Set DATABASE_URL_DIRECT or execute backend/migrations/001_neon_initial_schema.sql in Neon."
            ),
        }

    sql = get_neon_migration_sql()
    print("Connecting to Neon PostgreSQL (direct) to apply migrations...")

    conn = await asyncpg.connect(url, statement_cache_size=0)
    try:
        await conn.execute(sql)
        print("Neon migrations successfully applied.")

        verification = await check_schema_postgres(url)
        return {
            "success": True,
            "message": "All Neon migrations executed successfully and schema verified.",
            "verification": verification,
        }
    except Exception as exc:
        print(f"Neon migration execution failed: {exc}")
        return {
            "success": False,
            "error": str(exc),
        }
    finally:
        await conn.close()


async def main():
    """CLI entrypoint."""
    action = sys.argv[1] if len(sys.argv) > 1 else "--check"

    if action in ["--migrate", "-m", "migrate"]:
        print("Running Neon PostgreSQL migrations...")
        result = await run_migrations()
        print(result)
    else:
        print("Checking Neon PostgreSQL schema status...")
        status = await check_schema()
        print(status)
        if not status.get("all_ready"):
            print("\n[!] Warning: Neon database schema is missing required tables/functions.")
            print("Run with `--migrate` or apply `backend/migrations/001_neon_initial_schema.sql` directly.")


if __name__ == "__main__":
    asyncio.run(main())
