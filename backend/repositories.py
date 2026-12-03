"""
Neon PostgreSQL Repository Layer for VedicWell.

Encapsulates all relational database queries inside transaction-scoped,
RLS-bound asyncpg connections (`db.db_transaction`).
"""

from datetime import datetime, timezone
import json
from typing import Any, Dict, List, Optional
import uuid

from db import db_transaction
from schemas import (
    ClaimGuestAssessmentInput,
    ProfileUpdateInput,
    SaveAssessmentBase,
    SaveAssessmentInput,
    SaveGuestAssessmentInput,
    SymptomHistoryCreateInput,
    validate_personal_name,
)


def _iso(val: Any) -> Optional[str]:
    if val is None:
        return None
    if isinstance(val, datetime):
        return val.isoformat()
    return str(val)


def _decode_json(val: Any, default: Any) -> Any:
    if val is None:
        return default
    if isinstance(val, (dict, list)):
        return val
    if isinstance(val, str):
        try:
            return json.loads(val)
        except Exception:
            return default
    return default


def _safe_profile_name(raw_name: Optional[str]) -> Optional[str]:
    if not raw_name:
        return None
    try:
        return validate_personal_name(raw_name)
    except ValueError:
        return None


def _compute_dosha_percentages(
    dominant_dosha: str,
    confidence: Optional[float],
    secondary_dosha: Optional[str],
    secondary_confidence: Optional[float],
) -> Dict[str, int]:
    """Compute normalized Vata/Pitta/Kapha integer percentages summing to 100."""
    dom = dominant_dosha.lower()
    primary_share = float(confidence) if isinstance(confidence, (int, float)) else 1.0
    sec = secondary_dosha.lower() if secondary_dosha else None
    has_valid_sec = bool(sec in {"vata", "pitta", "kapha"} and sec != dom)
    sec_share = float(secondary_confidence or 0.0) if has_valid_sec else 0.0
    remaining = max(0.0, 1.0 - (primary_share + sec_share))

    conf_map: Dict[str, float] = {"vata": 0.0, "pitta": 0.0, "kapha": 0.0}
    if dom in conf_map:
        conf_map[dom] = primary_share

    if has_valid_sec and sec:
        conf_map[sec] = sec_share
        for d in ("vata", "pitta", "kapha"):
            if d != dom and d != sec:
                conf_map[d] = remaining
    else:
        half = remaining / 2.0
        for d in ("vata", "pitta", "kapha"):
            if d != dom:
                conf_map[d] = half

    total = sum(conf_map.values()) or 1.0
    vata_pct = round((conf_map["vata"] / total) * 100)
    pitta_pct = round((conf_map["pitta"] / total) * 100)
    kapha_pct = max(0, 100 - vata_pct - pitta_pct)
    return {
        "vata_percentage": vata_pct,
        "pitta_percentage": pitta_pct,
        "kapha_percentage": kapha_pct,
    }


def _build_answers_payload(data: SaveAssessmentBase) -> Dict[str, Any]:
    """Build JSONB answers payload including embedded _ml_prediction metadata."""
    answers_dict = data.answers.model_dump(mode="json")
    answers_dict["_ml_prediction"] = {
        "dominantDosha": data.dominantDosha.value,
        "confidence": data.confidence,
        "secondaryDosha": data.secondaryDosha,
        "secondaryConfidence": data.secondaryConfidence,
        "keyTraits": data.keyTraits,
        "source": data.predictionSource.value,
        "status": "completed",
        "persistedAt": datetime.now(timezone.utc).isoformat(),
    }
    return answers_dict


def _serialize_profile(row: Any) -> Dict[str, Any]:
    return {
        "id": str(row["id"]),
        "user_id": str(row["user_id"]),
        "full_name": row["full_name"],
        "avatar_url": row["avatar_url"],
        "dominant_dosha": row["dominant_dosha"],
        "vata_percentage": row["vata_percentage"] or 0,
        "pitta_percentage": row["pitta_percentage"] or 0,
        "kapha_percentage": row["kapha_percentage"] or 0,
        "assessment_completed": bool(row["assessment_completed"]),
        "created_at": _iso(row["created_at"]),
        "updated_at": _iso(row["updated_at"]),
    }


def _serialize_assessment_row(row: Any) -> Dict[str, Any]:
    answers = _decode_json(row["answers"], {})
    ml_meta = answers.get("_ml_prediction") if isinstance(answers, dict) else {}
    ml_meta = ml_meta or {}
    key_traits = _decode_json(row["key_traits"], None)
    if key_traits is None:
        key_traits = ml_meta.get("keyTraits") or []

    return {
        "id": str(row["id"]),
        "user_id": str(row["user_id"]) if row["user_id"] is not None else None,
        "dominant_dosha": row["dominant_dosha"],
        "vata_score": row["vata_score"],
        "pitta_score": row["pitta_score"],
        "kapha_score": row["kapha_score"],
        "answers": answers,
        "confidence": row["confidence"] if row["confidence"] is not None else ml_meta.get("confidence", 0.75),
        "secondary_dosha": row["secondary_dosha"] if row["secondary_dosha"] is not None else ml_meta.get("secondaryDosha"),
        "secondary_confidence": (
            row["secondary_confidence"]
            if row["secondary_confidence"] is not None
            else ml_meta.get("secondaryConfidence")
        ),
        "prediction_source": row["prediction_source"],
        "key_traits": key_traits,
        "status": row["status"],
        "created_at": _iso(row["created_at"]),
        "updated_at": _iso(row["updated_at"]),
    }


async def resolve_or_link_identity(
    neon_auth_user_id: str,
    email: Optional[str] = None,
    email_verified: bool = False,
) -> Dict[str, Any]:
    """
    Resolve the internal application user UUID (`app_user_id`) for a verified
    Neon Managed Better Auth user, safely linking an unlinked historical Supabase
    account only when `email_verified` is True.
    """
    async with db_transaction() as conn:
        await conn.execute(
            "SELECT set_config('app.neon_auth_user_id', $1, true)",
            neon_auth_user_id,
        )
        row = await conn.fetchrow(
            "SELECT app_user_id, linking_status, legacy_supabase_user_id "
            "FROM public.resolve_or_link_user_identity($1::uuid, $2, $3)",
            neon_auth_user_id,
            email,
            bool(email_verified),
        )
        return {
            "app_user_id": str(row["app_user_id"]),
            "linking_status": row["linking_status"],
            "legacy_supabase_user_id": (
                str(row["legacy_supabase_user_id"])
                if row["legacy_supabase_user_id"] is not None
                else None
            ),
        }


async def get_or_create_profile(
    user_id: str,
    default_full_name: Optional[str] = None,
) -> Dict[str, Any]:
    """Fetch user's profile, auto-provisioning one on first access (replaces auth.users trigger)."""
    safe_name = _safe_profile_name(default_full_name)
    async with db_transaction(user_id=user_id) as conn:
        await conn.execute(
            """
            INSERT INTO public.profiles (user_id, full_name)
            VALUES ($1::uuid, $2)
            ON CONFLICT (user_id) DO NOTHING
            """,
            user_id,
            safe_name,
        )
        row = await conn.fetchrow(
            "SELECT * FROM public.profiles WHERE user_id = $1::uuid",
            user_id,
        )
        return _serialize_profile(row)


async def update_profile(
    user_id: str,
    updates: ProfileUpdateInput,
    default_full_name: Optional[str] = None,
) -> Dict[str, Any]:
    """Update allowed fields on user's profile."""
    safe_default = _safe_profile_name(default_full_name)
    async with db_transaction(user_id=user_id) as conn:
        await conn.execute(
            """
            INSERT INTO public.profiles (user_id, full_name)
            VALUES ($1::uuid, $2)
            ON CONFLICT (user_id) DO NOTHING
            """,
            user_id,
            safe_default,
        )

        fields_sent = updates.model_fields_set
        if "fullName" in fields_sent and "avatarUrl" in fields_sent:
            row = await conn.fetchrow(
                """
                UPDATE public.profiles
                SET full_name = $2, avatar_url = $3, updated_at = now()
                WHERE user_id = $1::uuid
                RETURNING *
                """,
                user_id,
                updates.fullName,
                updates.avatarUrl,
            )
        elif "fullName" in fields_sent:
            row = await conn.fetchrow(
                """
                UPDATE public.profiles
                SET full_name = $2, updated_at = now()
                WHERE user_id = $1::uuid
                RETURNING *
                """,
                user_id,
                updates.fullName,
            )
        elif "avatarUrl" in fields_sent:
            row = await conn.fetchrow(
                """
                UPDATE public.profiles
                SET avatar_url = $2, updated_at = now()
                WHERE user_id = $1::uuid
                RETURNING *
                """,
                user_id,
                updates.avatarUrl,
            )
        else:
            row = await conn.fetchrow(
                "SELECT * FROM public.profiles WHERE user_id = $1::uuid",
                user_id,
            )
        return _serialize_profile(row)


async def save_user_assessment(
    user_id: str,
    data: SaveAssessmentInput,
    default_full_name: Optional[str] = None,
) -> str:
    """Persist an authenticated assessment and update profile dosha percentages atomically."""
    answers_payload = _build_answers_payload(data)
    pcts = _compute_dosha_percentages(
        data.dominantDosha.value,
        data.confidence,
        data.secondaryDosha,
        data.secondaryConfidence,
    )
    safe_name = _safe_profile_name(default_full_name)

    async with db_transaction(user_id=user_id) as conn:
        assessment_id = await conn.fetchval(
            """
            INSERT INTO public.dosha_assessments (
              user_id,
              dominant_dosha,
              vata_score,
              pitta_score,
              kapha_score,
              answers,
              confidence,
              secondary_dosha,
              secondary_confidence,
              prediction_source,
              key_traits,
              status
            )
            VALUES ($1::uuid, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, 'completed')
            RETURNING id
            """,
            user_id,
            data.dominantDosha.value,
            data.vataScore,
            data.pittaScore,
            data.kaphaScore,
            answers_payload,
            data.confidence,
            data.secondaryDosha,
            data.secondaryConfidence,
            data.predictionSource.value,
            data.keyTraits,
        )

        await conn.execute(
            """
            INSERT INTO public.profiles (
              user_id,
              full_name,
              dominant_dosha,
              vata_percentage,
              pitta_percentage,
              kapha_percentage,
              assessment_completed,
              updated_at
            )
            VALUES ($1::uuid, $2, $3, $4, $5, $6, true, now())
            ON CONFLICT (user_id) DO UPDATE
              SET dominant_dosha       = EXCLUDED.dominant_dosha,
                  vata_percentage      = EXCLUDED.vata_percentage,
                  pitta_percentage     = EXCLUDED.pitta_percentage,
                  kapha_percentage     = EXCLUDED.kapha_percentage,
                  assessment_completed = true,
                  updated_at           = now()
            """,
            user_id,
            safe_name,
            data.dominantDosha.value,
            pcts["vata_percentage"],
            pcts["pitta_percentage"],
            pcts["kapha_percentage"],
        )

        return str(assessment_id)


async def save_guest_assessment(data: SaveGuestAssessmentInput) -> str:
    """Persist an unauthenticated guest assessment (returns only generated UUID)."""
    assessment_id = str(uuid.uuid4())
    answers_payload = _build_answers_payload(data)

    async with db_transaction() as conn:
        inserted_id = await conn.fetchval(
            """
            INSERT INTO public.dosha_assessments (
              id,
              user_id,
              guest_session_id,
              dominant_dosha,
              vata_score,
              pitta_score,
              kapha_score,
              answers,
              confidence,
              secondary_dosha,
              secondary_confidence,
              prediction_source,
              key_traits,
              status
            )
            VALUES ($1::uuid, NULL, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, 'completed')
            RETURNING id
            """,
            assessment_id,
            data.guestSessionId,
            data.dominantDosha.value,
            data.vataScore,
            data.pittaScore,
            data.kaphaScore,
            answers_payload,
            data.confidence,
            data.secondaryDosha,
            data.secondaryConfidence,
            data.predictionSource.value,
            data.keyTraits,
        )
        return str(inserted_id)


async def claim_guest_assessment(
    user_id: str,
    data: ClaimGuestAssessmentInput,
) -> Dict[str, Any]:
    """Atomically claim a guest assessment row for the authenticated user."""
    async with db_transaction(user_id=user_id, guest_session_id=data.guestSessionId) as conn:
        raw_result = await conn.fetchval(
            "SELECT public.claim_guest_assessment($1::uuid, $2, $3::uuid)",
            user_id,
            data.guestSessionId,
            data.assessmentId,
        )
        result = _decode_json(raw_result, {})

        if result.get("success"):
            row = await conn.fetchrow(
                """
                SELECT dominant_dosha, confidence, secondary_dosha, secondary_confidence
                FROM public.dosha_assessments
                WHERE id = $1::uuid AND user_id = $2::uuid
                """,
                data.assessmentId,
                user_id,
            )
            if row:
                pcts = _compute_dosha_percentages(
                    row["dominant_dosha"],
                    row["confidence"],
                    row["secondary_dosha"],
                    row["secondary_confidence"],
                )
                await conn.execute(
                    """
                    UPDATE public.profiles
                    SET vata_percentage  = $2,
                        pitta_percentage = $3,
                        kapha_percentage = $4,
                        updated_at       = now()
                    WHERE user_id = $1::uuid
                    """,
                    user_id,
                    pcts["vata_percentage"],
                    pcts["pitta_percentage"],
                    pcts["kapha_percentage"],
                )

        return result


async def fetch_latest_completed_assessment(user_id: str) -> Optional[Dict[str, Any]]:
    """Fetch the user's most recent completed assessment from Neon PostgreSQL."""
    async with db_transaction(user_id=user_id) as conn:
        row = await conn.fetchrow(
            """
            SELECT *
            FROM public.dosha_assessments
            WHERE user_id = $1::uuid AND status = 'completed'
            ORDER BY created_at DESC
            LIMIT 1
            """,
            user_id,
        )
        return _serialize_assessment_row(row) if row else None


async def fetch_assessment_history(
    user_id: str,
    include_incomplete: bool = False,
) -> List[Dict[str, Any]]:
    """Fetch all assessments for a user ordered newest-first."""
    async with db_transaction(user_id=user_id) as conn:
        if include_incomplete:
            rows = await conn.fetch(
                """
                SELECT *
                FROM public.dosha_assessments
                WHERE user_id = $1::uuid
                ORDER BY created_at DESC
                """,
                user_id,
            )
        else:
            rows = await conn.fetch(
                """
                SELECT *
                FROM public.dosha_assessments
                WHERE user_id = $1::uuid AND status = 'completed'
                ORDER BY created_at DESC
                """,
                user_id,
            )
        return [_serialize_assessment_row(r) for r in rows]


async def fetch_symptom_history(user_id: str) -> List[Dict[str, Any]]:
    """Fetch AI symptom checker history for a user ordered newest-first."""
    async with db_transaction(user_id=user_id) as conn:
        rows = await conn.fetch(
            """
            SELECT id, user_id, symptoms, dosha_type, additional_context, ai_response, created_at, updated_at
            FROM public.symptom_history
            WHERE user_id = $1::uuid
            ORDER BY created_at DESC
            """,
            user_id,
        )
        return [
            {
                "id": str(r["id"]),
                "user_id": str(r["user_id"]),
                "symptoms": r["symptoms"],
                "dosha_type": r["dosha_type"],
                "additional_context": r["additional_context"],
                "ai_response": r["ai_response"],
                "created_at": _iso(r["created_at"]),
                "updated_at": _iso(r["updated_at"]),
            }
            for r in rows
        ]


async def create_symptom_record(user_id: str, data: SymptomHistoryCreateInput) -> str:
    """Persist an AI symptom checker consultation record."""
    async with db_transaction(user_id=user_id) as conn:
        record_id = await conn.fetchval(
            """
            INSERT INTO public.symptom_history (
              user_id,
              symptoms,
              dosha_type,
              additional_context,
              ai_response
            )
            VALUES ($1::uuid, $2, $3, $4, $5)
            RETURNING id
            """,
            user_id,
            data.symptoms,
            data.doshaType,
            data.additionalContext,
            data.aiResponse,
        )
        return str(record_id)
