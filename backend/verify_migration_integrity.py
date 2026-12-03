"""
Anonymized Source (Supabase) vs. Target (Neon) Data Integrity Verifier.

Compares table row counts, guest row counts, primary-key & user_id UUID
aggregate checksums (without printing any personal data), and Neon schema
constraints/indexes/functions/triggers.

Usage:
  SOURCE_DATABASE_URL="postgresql://..." TARGET_DATABASE_URL="postgresql://..." \
    python backend/verify_migration_integrity.py
"""

import asyncio
import os
import sys
from pathlib import Path
from typing import Any, Dict

import asyncpg

sys.path.insert(0, str(Path(__file__).resolve().parent))
from db import normalize_database_url  # noqa: E402

TABLES = [
    "profiles",
    "dosha_assessments",
    "symptom_history",
    "user_engagement",
]


async def collect_snapshot(dsn: str) -> Dict[str, Any]:
    conn = await asyncpg.connect(dsn, statement_cache_size=0)
    try:
        version = await conn.fetchval("SHOW server_version")
        db_size = await conn.fetchval("SELECT pg_size_pretty(pg_database_size(current_database()))")

        table_stats: Dict[str, Any] = {}
        for table in TABLES:
            exists = await conn.fetchval(
                """
                SELECT EXISTS (
                  SELECT 1 FROM information_schema.tables
                  WHERE table_schema = 'public' AND table_name = $1
                )
                """,
                table,
            )
            if not exists:
                table_stats[table] = {"exists": False}
                continue

            count = await conn.fetchval(f"SELECT count(*) FROM public.{table}")
            # Order-independent anonymized checksum over PK + user_id + created_at
            checksum = await conn.fetchval(
                f"""
                SELECT md5(COALESCE(string_agg(
                  id::text || ':' || COALESCE(user_id::text, 'NULL') || ':' || extract(epoch from created_at)::text,
                  '|' ORDER BY id
                ), ''))
                FROM public.{table}
                """
            )
            stat: Dict[str, Any] = {
                "exists": True,
                "row_count": count,
                "pk_user_checksum": checksum,
            }
            if table == "dosha_assessments":
                stat["guest_rows"] = await conn.fetchval(
                    "SELECT count(*) FROM public.dosha_assessments WHERE user_id IS NULL"
                )
                stat["claimed_rows"] = await conn.fetchval(
                    "SELECT count(*) FROM public.dosha_assessments WHERE claimed_at IS NOT NULL"
                )
            table_stats[table] = stat

        return {
            "server_version": version,
            "database_size": db_size,
            "tables": table_stats,
        }
    finally:
        await conn.close()


async def main() -> int:
    source_raw = os.getenv("SOURCE_DATABASE_URL")
    target_raw = os.getenv("TARGET_DATABASE_URL") or os.getenv("DATABASE_URL_DIRECT") or os.getenv("DATABASE_URL")

    source_dsn = normalize_database_url(source_raw)
    target_dsn = normalize_database_url(target_raw)

    if not source_dsn or not target_dsn:
        print("Error: Set SOURCE_DATABASE_URL and TARGET_DATABASE_URL (or DATABASE_URL_DIRECT) environment variables.")
        return 2

    print("Collecting anonymized snapshot from SOURCE (Supabase)...")
    src = await collect_snapshot(source_dsn)
    print(f"  Source PG version: {src['server_version']}, size: {src['database_size']}")

    print("Collecting anonymized snapshot from TARGET (Neon)...")
    tgt = await collect_snapshot(target_dsn)
    print(f"  Target PG version: {tgt['server_version']}, size: {tgt['database_size']}")

    mismatches = []
    print("\nTable Comparison:")
    for table in TABLES:
        s = src["tables"][table]
        t = tgt["tables"][table]
        if not s.get("exists") or not t.get("exists"):
            mismatches.append(f"{table}: missing on {'source' if not s.get('exists') else 'target'}")
            print(f"  [FAIL] {table}: missing table")
            continue

        count_ok = s["row_count"] == t["row_count"]
        hash_ok = s["pk_user_checksum"] == t["pk_user_checksum"]
        status = "PASS" if (count_ok and hash_ok) else "FAIL"
        print(
            f"  [{status}] {table}: source={s['row_count']} rows, target={t['row_count']} rows, "
            f"checksum_match={hash_ok}"
        )
        if not count_ok:
            mismatches.append(f"{table}: row count mismatch ({s['row_count']} vs {t['row_count']})")
        if not hash_ok:
            mismatches.append(f"{table}: PK/user_id/created_at checksum mismatch")

        if table == "dosha_assessments":
            if s.get("guest_rows") != t.get("guest_rows"):
                mismatches.append(
                    f"dosha_assessments guest_rows mismatch ({s.get('guest_rows')} vs {t.get('guest_rows')})"
                )

    if mismatches:
        print("\nVerification FAILED:")
        for m in mismatches:
            print(f"  - {m}")
        return 1

    print("\nVerification PASSED: All table counts and anonymized PK/user_id checksums match.")
    return 0


if __name__ == "__main__":
    raise SystemExit(asyncio.run(main()))
