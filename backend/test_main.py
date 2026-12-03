"""
Backend API Unit Tests for Dosha Prediction Service.
Tests all endpoints:
  - GET /
  - GET /health
  - POST /predict (both ML inference and rule-based fallback)
  - GET /current-dosha (auth header validation, 401 handling, 503 unconfigured check)
  - GET /recommendations (auth header validation, 401 handling)
  - OPTIONS /{path} preflight
"""

import pytest
from fastapi.testclient import TestClient
from unittest.mock import patch, AsyncMock, MagicMock
from main import app, ensure_model_loaded

client = TestClient(app)

SAMPLE_VATA_INPUT = {
    "bodyFrame": "Thin and Lean",
    "paceOfWork": "Fast",
    "bodyEnergy": "Low",
    "hungerPattern": "Skips Meals",
    "hairType": "Dry",
    "sleepPattern": "Light Sleeper",
    "mentalActivity": "Restless",
    "voiceQuality": "Fast",
    "jointStructure": "Light",
    "skinType": "Dry",
    "bodyOdor": "Mild",
}

SAMPLE_PITTA_INPUT = {
    "bodyFrame": "Medium",
    "paceOfWork": "Medium",
    "bodyEnergy": "High",
    "hungerPattern": "Regular",
    "hairType": "Normal",
    "sleepPattern": "Normal",
    "mentalActivity": "Active",
    "voiceQuality": "Fast",
    "jointStructure": "Medium",
    "skinType": "Oily",
    "bodyOdor": "Strong",
}

SAMPLE_KAPHA_INPUT = {
    "bodyFrame": "Well Built",
    "paceOfWork": "Slow",
    "bodyEnergy": "Medium",
    "hungerPattern": "Regular",
    "hairType": "Greasy",
    "sleepPattern": "Sleepy",
    "mentalActivity": "Stable",
    "voiceQuality": "Deep",
    "jointStructure": "Heavy",
    "skinType": "Soft",
    "bodyOdor": "Mild",
}


def test_root_endpoint():
    response = client.get("/")
    assert response.status_code == 200
    data = response.json()
    assert data["message"] == "Dosha Prediction AI API"
    assert "version" in data


def test_health_endpoint():
    response = client.get("/health")
    assert response.status_code == 200
    data = response.json()
    assert data["status"] == "ok"
    assert "model_loaded" in data
    assert "feature_columns_loaded" in data


def test_options_preflight():
    response = client.options("/predict")
    assert response.status_code == 200
    assert "Access-Control-Allow-Origin" in response.headers
    assert "Access-Control-Allow-Methods" in response.headers


def test_predict_vata():
    response = client.post("/predict", json=SAMPLE_VATA_INPUT)
    assert response.status_code == 200
    data = response.json()
    assert data["primaryDosha"] == "Vata"
    assert 0.8 <= data["confidence"] <= 1.0
    assert data["secondaryDosha"] in ["Vata", "Pitta", "Kapha"]
    assert 0.0 <= data["secondaryConfidence"] <= 1.0
    assert isinstance(data["keyTraits"], list)
    assert len(data["keyTraits"]) > 0


def test_predict_pitta():
    response = client.post("/predict", json=SAMPLE_PITTA_INPUT)
    assert response.status_code == 200
    data = response.json()
    assert data["primaryDosha"] in ["Vata", "Pitta", "Kapha"]
    assert data["confidence"] > 0


def test_predict_kapha():
    response = client.post("/predict", json=SAMPLE_KAPHA_INPUT)
    assert response.status_code == 200
    data = response.json()
    assert data["primaryDosha"] == "Kapha"
    assert 0.8 <= data["confidence"] <= 1.0


def test_predict_missing_fields_validation_error():
    incomplete_input = {"bodyFrame": "Thin and Lean"}
    response = client.post("/predict", json=incomplete_input)
    assert response.status_code == 422


def test_current_dosha_requires_auth():
    response = client.get("/current-dosha")
    assert response.status_code == 401
    assert "Authorization header required" in response.json()["detail"]


def test_recommendations_requires_auth():
    response = client.get("/recommendations")
    assert response.status_code == 401
    assert "Authorization header required" in response.json()["detail"]


@patch("main._get_user_id_from_token", new_callable=AsyncMock)
@patch("main._fetch_latest_assessment", new_callable=AsyncMock)
def test_current_dosha_with_valid_mocked_auth(mock_fetch, mock_auth):
    mock_auth.return_value = "test-user-uuid-1234"
    mock_fetch.return_value = {
        "id": "assess-uuid-5678",
        "user_id": "test-user-uuid-1234",
        "dominant_dosha": "Vata",
        "confidence": 0.85,
        "secondary_dosha": "Pitta",
        "secondary_confidence": 0.12,
        "vata_score": 9,
        "pitta_score": 1,
        "kapha_score": 1,
        "key_traits": ["Lean Body Frame", "Fast Pace of Work"],
        "created_at": "2026-10-15T00:00:00Z",
        "answers": {},
    }

    response = client.get(
        "/current-dosha",
        headers={"Authorization": "Bearer mock-token-123"}
    )
    assert response.status_code == 200
    data = response.json()
    assert data["dominantDosha"] == "Vata"
    assert data["confidence"] == 0.85
    assert data["userId"] == "test-user-uuid-1234"
    assert data["assessmentId"] == "assess-uuid-5678"


@patch("main._get_user_id_from_token", new_callable=AsyncMock)
@patch("main._fetch_latest_assessment", new_callable=AsyncMock)
def test_recommendations_with_valid_mocked_auth(mock_fetch, mock_auth):
    mock_auth.return_value = "test-user-uuid-1234"
    mock_fetch.return_value = {
        "id": "assess-uuid-5678",
        "user_id": "test-user-uuid-1234",
        "dominant_dosha": "Pitta",
        "secondary_dosha": "Vata",
        "confidence": 0.78,
    }

    response = client.get(
        "/recommendations",
        headers={"Authorization": "Bearer mock-token-123"}
    )
    assert response.status_code == 200
    data = response.json()
    assert data["dominantDosha"] == "Pitta"
    assert data["secondaryDosha"] == "Vata"
    assert "dietGuidance" in data
    assert "lifestyleRituals" in data
    assert "herbalSupport" in data
    assert "foodsToFavor" in data
    assert "foodsToAvoid" in data


def test_db_status_rejects_unauthenticated():
    response = client.get("/db-status")
    assert response.status_code in [401, 503]


def test_run_migrations_rejects_unauthenticated():
    response = client.post("/run-migrations")
    assert response.status_code in [401, 503]


@patch.dict("os.environ", {"ADMIN_SECRET": "test-admin-secret"})
@patch("main.check_schema", new_callable=AsyncMock)
def test_db_status_endpoint_with_admin_auth(mock_check):
    mock_check.return_value = {
        "connected": True,
        "method": "postgres",
        "all_ready": True,
        "tables": {"profiles": True, "dosha_assessments": True},
        "missing_tables": [],
    }
    response = client.get(
        "/db-status",
        headers={"X-Admin-Secret": "test-admin-secret"}
    )
    assert response.status_code == 200
    data = response.json()
    assert data["connected"] is True
    assert data["all_ready"] is True
    assert "profiles" in data["tables"]


@patch.dict("os.environ", {"ADMIN_SECRET": "test-admin-secret"})
@patch("main.run_migrations", new_callable=AsyncMock)
def test_run_migrations_endpoint_success_with_admin_auth(mock_run):
    mock_run.return_value = {
        "success": True,
        "message": "All migrations executed successfully and schema verified.",
    }
    response = client.post(
        "/run-migrations",
        headers={"X-Admin-Secret": "test-admin-secret"}
    )
    assert response.status_code == 200
    assert response.json()["success"] is True


@patch.dict("os.environ", {"ADMIN_SECRET": "test-admin-secret"})
@patch("main.run_migrations", new_callable=AsyncMock)
def test_run_migrations_endpoint_failure_with_admin_auth(mock_run):
    mock_run.return_value = {
        "success": False,
        "error": "DATABASE_URL not set",
    }
    response = client.post(
        "/run-migrations",
        headers={"X-Admin-Secret": "test-admin-secret"}
    )
    assert response.status_code == 500
    assert "DATABASE_URL not set" in response.json()["detail"]


def test_predict_rejects_extra_fields():
    extra_field_input = {**SAMPLE_VATA_INPUT, "unexpectedField": "malicious_payload"}
    response = client.post("/predict", json=extra_field_input)
    assert response.status_code == 422
    data = response.json()
    assert "extra_forbidden" in str(data) or "unexpectedField" in str(data)


def test_predict_rejects_invalid_enum_choice():
    invalid_input = {**SAMPLE_VATA_INPUT, "bodyFrame": "Super Massive Titan"}
    response = client.post("/predict", json=invalid_input)
    assert response.status_code == 422


def test_security_headers_present():
    response = client.get("/")
    assert response.headers.get("X-Content-Type-Options") == "nosniff"
    assert response.headers.get("X-Frame-Options") == "DENY"
    assert response.headers.get("X-XSS-Protection") == "1; mode=block"
    assert "Strict-Transport-Security" in response.headers


def test_payload_size_limit_rejection():
    # Attempting to post content exceeding 1MB limit
    oversized_data = {"junk": "x" * (1048576 + 50)}
    response = client.post("/predict", json=oversized_data)
    assert response.status_code == 413


# ---------------------------------------------------------------------------
# Neon Database Utilities, Migrations & Controlled Data Endpoints Tests
# ---------------------------------------------------------------------------

def test_normalize_database_url_neon_params():
    from db import normalize_database_url

    raw = "postgres://neondb_owner:secret@ep-cool-pooler.us-east-2.aws.neon.tech/neondb?sslmode=require&channel_binding=require"
    normalized = normalize_database_url(raw)
    assert normalized is not None
    assert normalized.startswith("postgresql://")
    assert "channel_binding" not in normalized
    assert "sslmode=require" in normalized

    local = normalize_database_url("postgresql://postgres:pass@localhost:5432/vedicwell")
    assert local == "postgresql://postgres:pass@localhost:5432/vedicwell"

    remote_no_ssl = normalize_database_url("postgresql://u:p@ep-test.aws.neon.tech/neondb")
    assert remote_no_ssl is not None
    assert "sslmode=require" in remote_no_ssl


def test_neon_migration_sql_has_no_supabase_auth_coupling():
    import re
    from db_migrator import get_neon_migration_sql

    sql = get_neon_migration_sql()
    sql_no_comments = re.sub(r"--.*", "", sql)
    assert "CREATE TABLE IF NOT EXISTS public.profiles" in sql_no_comments
    assert "CREATE TABLE IF NOT EXISTS public.dosha_assessments" in sql_no_comments
    assert "CREATE TABLE IF NOT EXISTS public.symptom_history" in sql_no_comments
    assert "CREATE TABLE IF NOT EXISTS public.user_engagement" in sql_no_comments
    assert "public.claim_guest_assessment" in sql_no_comments
    assert "auth.users" not in sql_no_comments
    assert "auth.uid()" not in sql_no_comments
    assert "app.current_user_id" in sql_no_comments


def test_profile_endpoints_require_auth():
    assert client.get("/profile").status_code == 401
    assert client.put("/profile", json={"fullName": "Maya Sharma"}).status_code == 401


@patch("main._get_auth_user", new_callable=AsyncMock)
@patch("main.repo.get_or_create_profile", new_callable=AsyncMock)
def test_get_profile_auto_provisions_with_auth(mock_get_profile, mock_auth):
    mock_auth.return_value = {
        "id": "11111111-1111-1111-1111-111111111111",
        "user_metadata": {"full_name": "Maya Sharma"},
    }
    mock_get_profile.return_value = {
        "id": "22222222-2222-2222-2222-222222222222",
        "user_id": "11111111-1111-1111-1111-111111111111",
        "full_name": "Maya Sharma",
        "avatar_url": None,
        "dominant_dosha": None,
        "vata_percentage": 0,
        "pitta_percentage": 0,
        "kapha_percentage": 0,
        "assessment_completed": False,
        "created_at": "2026-12-03T00:00:00Z",
        "updated_at": "2026-12-03T00:00:00Z",
    }

    res = client.get("/profile", headers={"Authorization": "Bearer valid-jwt"})
    assert res.status_code == 200
    assert res.json()["full_name"] == "Maya Sharma"
    mock_get_profile.assert_awaited_once_with(
        "11111111-1111-1111-1111-111111111111",
        default_full_name="Maya Sharma",
    )


@patch("main._get_auth_user", new_callable=AsyncMock)
def test_update_profile_rejects_invalid_name(mock_auth):
    mock_auth.return_value = {"id": "11111111-1111-1111-1111-111111111111", "user_metadata": {}}
    res = client.put(
        "/profile",
        headers={"Authorization": "Bearer valid-jwt"},
        json={"fullName": "aaaa"},
    )
    assert res.status_code == 422


@patch("main._get_auth_user", new_callable=AsyncMock)
@patch("main.repo.save_user_assessment", new_callable=AsyncMock)
def test_create_user_assessment_success(mock_save, mock_auth):
    mock_auth.return_value = {
        "id": "11111111-1111-1111-1111-111111111111",
        "user_metadata": {"full_name": "Maya Sharma"},
    }
    mock_save.return_value = "33333333-3333-3333-3333-333333333333"

    payload = {
        "dominantDosha": "Vata",
        "vataScore": 9,
        "pittaScore": 1,
        "kaphaScore": 1,
        "answers": SAMPLE_VATA_INPUT,
        "confidence": 0.88,
        "secondaryDosha": "Pitta",
        "secondaryConfidence": 0.09,
        "keyTraits": ["Lean Body Frame", "Fast Pace of Work"],
        "predictionSource": "api",
    }
    res = client.post(
        "/assessments",
        headers={"Authorization": "Bearer valid-jwt"},
        json=payload,
    )
    assert res.status_code == 200
    assert res.json() == {"id": "33333333-3333-3333-3333-333333333333", "saved": True}


@patch("main.repo.save_guest_assessment", new_callable=AsyncMock)
def test_create_guest_assessment_success(mock_guest_save):
    mock_guest_save.return_value = "44444444-4444-4444-4444-444444444444"
    payload = {
        "guestSessionId": "guest-session-uuid-1234",
        "dominantDosha": "vata",
        "vataScore": 9,
        "pittaScore": 1,
        "kaphaScore": 1,
        "answers": SAMPLE_VATA_INPUT,
        "confidence": 0.85,
        "predictionSource": "api",
    }
    res = client.post("/assessments/guest", json=payload)
    assert res.status_code == 200
    assert res.json() == {"id": "44444444-4444-4444-4444-444444444444", "saved": True}


def test_claim_guest_assessment_requires_auth_and_valid_uuid():
    res_unauth = client.post(
        "/assessments/claim",
        json={
            "guestSessionId": "guest-session-uuid-1234",
            "assessmentId": "44444444-4444-4444-4444-444444444444",
        },
    )
    assert res_unauth.status_code == 401


@patch("main._get_user_id_from_token", new_callable=AsyncMock)
@patch("main.repo.claim_guest_assessment", new_callable=AsyncMock)
def test_claim_guest_assessment_success(mock_claim, mock_auth):
    mock_auth.return_value = "11111111-1111-1111-1111-111111111111"
    mock_claim.return_value = {
        "success": True,
        "assessment_id": "44444444-4444-4444-4444-444444444444",
        "dominant_dosha": "vata",
    }
    res = client.post(
        "/assessments/claim",
        headers={"Authorization": "Bearer valid-jwt"},
        json={
            "guestSessionId": "guest-session-uuid-1234",
            "assessmentId": "44444444-4444-4444-4444-444444444444",
        },
    )
    assert res.status_code == 200
    assert res.json()["success"] is True


@patch("main._get_user_id_from_token", new_callable=AsyncMock)
@patch("main.repo.create_symptom_record", new_callable=AsyncMock)
def test_symptom_history_sanitization_and_save(mock_create, mock_auth):
    mock_auth.return_value = "11111111-1111-1111-1111-111111111111"
    mock_create.return_value = "55555555-5555-5555-5555-555555555555"

    # HTML-only symptoms should be rejected after sanitization
    bad = client.post(
        "/symptom-history",
        headers={"Authorization": "Bearer valid-jwt"},
        json={"symptoms": "<script>x</script>", "doshaType": "vata"},
    )
    assert bad.status_code == 422

    good = client.post(
        "/symptom-history",
        headers={"Authorization": "Bearer valid-jwt"},
        json={
            "symptoms": "<b>Mild bloating</b> after lunch",
            "doshaType": "vata",
            "aiResponse": "## Recommendations\nDrink warm ginger tea.",
        },
    )
    assert good.status_code == 200
    assert good.json()["id"] == "55555555-5555-5555-5555-555555555555"
    passed_input = mock_create.call_args[0][1]
    assert "<" not in passed_input.symptoms
    assert passed_input.symptoms == "Mild bloating after lunch"


@patch("main._get_auth_user", new_callable=AsyncMock)
@patch("main.repo.get_or_create_profile", new_callable=AsyncMock)
def test_db_unconfigured_returns_503_safely(mock_get_profile, mock_auth):
    mock_auth.return_value = {"id": "11111111-1111-1111-1111-111111111111", "user_metadata": {}}
    mock_get_profile.side_effect = RuntimeError("DATABASE_URL is not configured")

    res = client.get("/profile", headers={"Authorization": "Bearer valid-jwt"})
    assert res.status_code == 503
    assert "Database is not configured" in res.json()["detail"]


def test_compute_dosha_percentages():
    from repositories import _compute_dosha_percentages

    pcts = _compute_dosha_percentages("vata", 0.7, "pitta", 0.2)
    assert pcts == {"vata_percentage": 70, "pitta_percentage": 20, "kapha_percentage": 10}
    assert sum(pcts.values()) == 100


# ---------------------------------------------------------------------------
# Neon Managed Better Auth JWT Verification, Identity Mapping & Symptom Checker
# ---------------------------------------------------------------------------

def _make_eddsa_keypair():
    from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey

    priv = Ed25519PrivateKey.generate()
    pub = priv.public_key()
    return priv, pub


def _encode_neon_jwt(
    private_key,
    *,
    sub: str = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa",
    iss: str = "https://ep-example.neonauth.us-east-2.aws.neon.tech",
    aud: str = "https://ep-example.neonauth.us-east-2.aws.neon.tech",
    exp_offset: int = 300,
    email: str = "maya@example.com",
    email_verified: bool = True,
    name: str = "Maya Sharma",
) -> str:
    import time
    import jwt

    now = int(time.time())
    payload = {
        "sub": sub,
        "iss": iss,
        "aud": aud,
        "iat": now,
        "exp": now + exp_offset,
        "email": email,
        "emailVerified": email_verified,
        "name": name,
    }
    return jwt.encode(payload, private_key, algorithm="EdDSA", headers={"kid": "test-kid-1"})


def test_get_expected_issuer_strips_neondb_auth_path():
    from auth import get_expected_issuer, get_neon_auth_jwks_url

    with patch.dict(
        "os.environ",
        {
            "NEON_AUTH_BASE_URL": "https://ep-test.neonauth.c-9.us-east-2.aws.neon.tech/neondb/auth",
            "NEON_AUTH_JWKS_URL": "",
            "NEON_AUTH_ISSUER": "",
        },
        clear=False,
    ):
        assert get_expected_issuer() == "https://ep-test.neonauth.c-9.us-east-2.aws.neon.tech"
        assert (
            get_neon_auth_jwks_url()
            == "https://ep-test.neonauth.c-9.us-east-2.aws.neon.tech/neondb/auth/.well-known/jwks.json"
        )


def test_verify_neon_jwt_valid_signature_and_claims():
    import asyncio
    from auth import verify_neon_jwt, clear_jwks_cache

    clear_jwks_cache()
    priv, pub = _make_eddsa_keypair()
    token = _encode_neon_jwt(priv)
    mock_signing_key = MagicMock(key=pub)
    mock_jwk_client = MagicMock()
    mock_jwk_client.get_signing_key_from_jwt.return_value = mock_signing_key

    with patch.dict(
        "os.environ",
        {
            "NEON_AUTH_BASE_URL": "https://ep-example.neonauth.us-east-2.aws.neon.tech/neondb/auth",
            "NEON_AUTH_JWKS_URL": "https://ep-example.neonauth.us-east-2.aws.neon.tech/neondb/auth/.well-known/jwks.json",
            "NEON_AUTH_ISSUER": "",
            "NEON_AUTH_AUDIENCE": "",
            "REQUIRE_EMAIL_VERIFICATION": "false",
        },
        clear=False,
    ), patch("auth._get_jwk_client", return_value=mock_jwk_client):
        claims = asyncio.run(verify_neon_jwt(f"Bearer {token}"))
        assert claims["sub"] == "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa"
        assert claims["email"] == "maya@example.com"
        assert claims["emailVerified"] is True


def test_verify_neon_jwt_rejects_expired_wrong_sig_issuer_and_sub():
    import asyncio
    from fastapi import HTTPException
    from auth import verify_neon_jwt, clear_jwks_cache

    clear_jwks_cache()
    priv, pub = _make_eddsa_keypair()
    _, other_pub = _make_eddsa_keypair()

    env = {
        "NEON_AUTH_BASE_URL": "https://ep-example.neonauth.us-east-2.aws.neon.tech/neondb/auth",
        "NEON_AUTH_JWKS_URL": "https://ep-example.neonauth.us-east-2.aws.neon.tech/neondb/auth/.well-known/jwks.json",
        "NEON_AUTH_ISSUER": "",
        "NEON_AUTH_AUDIENCE": "",
        "REQUIRE_EMAIL_VERIFICATION": "false",
    }

    # 1. Expired JWT
    expired = _encode_neon_jwt(priv, exp_offset=-30)
    mock_client = MagicMock()
    mock_client.get_signing_key_from_jwt.return_value = MagicMock(key=pub)
    with patch.dict("os.environ", env, clear=False), patch("auth._get_jwk_client", return_value=mock_client):
        with pytest.raises(HTTPException) as exc:
            asyncio.run(verify_neon_jwt(f"Bearer {expired}"))
        assert exc.value.status_code == 401
        assert "expired" in exc.value.detail.lower()

    # 2. Invalid signature (verified against mismatched public key)
    valid_tok = _encode_neon_jwt(priv)
    mock_client_bad_sig = MagicMock()
    mock_client_bad_sig.get_signing_key_from_jwt.return_value = MagicMock(key=other_pub)
    with patch.dict("os.environ", env, clear=False), patch("auth._get_jwk_client", return_value=mock_client_bad_sig):
        with pytest.raises(HTTPException) as exc:
            asyncio.run(verify_neon_jwt(f"Bearer {valid_tok}"))
        assert exc.value.status_code == 401

    # 3. Wrong issuer
    wrong_iss = _encode_neon_jwt(priv, iss="https://evil.example.com")
    with patch.dict("os.environ", env, clear=False), patch("auth._get_jwk_client", return_value=mock_client):
        with pytest.raises(HTTPException) as exc:
            asyncio.run(verify_neon_jwt(f"Bearer {wrong_iss}"))
        assert exc.value.status_code == 401

    # 4. Non-UUID subject
    bad_sub = _encode_neon_jwt(priv, sub="not-a-uuid")
    with patch.dict("os.environ", env, clear=False), patch("auth._get_jwk_client", return_value=mock_client):
        with pytest.raises(HTTPException) as exc:
            asyncio.run(verify_neon_jwt(f"Bearer {bad_sub}"))
        assert exc.value.status_code == 401
        assert "UUID" in exc.value.detail

    # 5. Unverified email rejected when REQUIRE_EMAIL_VERIFICATION=true
    unverified = _encode_neon_jwt(priv, email_verified=False)
    strict_env = {**env, "REQUIRE_EMAIL_VERIFICATION": "true"}
    with patch.dict("os.environ", strict_env, clear=False), patch("auth._get_jwk_client", return_value=mock_client):
        with pytest.raises(HTTPException) as exc:
            asyncio.run(verify_neon_jwt(f"Bearer {unverified}"))
        assert exc.value.status_code == 403


def test_get_auth_user_resolves_identity_mapping():
    import asyncio
    from main import _get_auth_user

    neon_uid = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa"
    legacy_app_uid = "11111111-1111-1111-1111-111111111111"

    with patch("main.verify_neon_jwt", new_callable=AsyncMock) as mock_verify, patch(
        "main.repo.resolve_or_link_identity", new_callable=AsyncMock
    ) as mock_link:
        mock_verify.return_value = {
            "sub": neon_uid,
            "email": "maya@example.com",
            "emailVerified": True,
            "name": "Maya Sharma",
        }
        mock_link.return_value = {
            "app_user_id": legacy_app_uid,
            "linking_status": "linked_legacy_supabase",
            "legacy_supabase_user_id": legacy_app_uid,
        }

        user = asyncio.run(_get_auth_user("Bearer valid-neon-jwt"))
        assert user["id"] == legacy_app_uid
        assert user["neon_auth_user_id"] == neon_uid
        assert user["linking_status"] == "linked_legacy_supabase"
        assert user["user_metadata"]["full_name"] == "Maya Sharma"
        mock_link.assert_awaited_once_with(
            neon_auth_user_id=neon_uid,
            email="maya@example.com",
            email_verified=True,
        )


def test_admin_auth_requires_admin_secret_only():
    # Even if SUPABASE_SERVICE_ROLE_KEY is present in env, it must NOT authorize admin routes
    with patch.dict(
        "os.environ",
        {"ADMIN_SECRET": "", "SUPABASE_SERVICE_ROLE_KEY": "legacy-supabase-key"},
        clear=False,
    ):
        res = client.get("/db-status", headers={"Authorization": "Bearer legacy-supabase-key"})
        assert res.status_code == 503

    with patch.dict(
        "os.environ",
        {"ADMIN_SECRET": "real-neon-admin-secret", "SUPABASE_SERVICE_ROLE_KEY": "legacy-supabase-key"},
        clear=False,
    ):
        res_bad = client.get("/db-status", headers={"Authorization": "Bearer legacy-supabase-key"})
        assert res_bad.status_code == 401


def test_symptom_checker_missing_api_key_returns_500():
    with patch.dict("os.environ", {"LOVABLE_API_KEY": "", "AI_GATEWAY_API_KEY": ""}, clear=False):
        res = client.post(
            "/symptom-checker",
            json={"symptoms": "Mild headache and acidity", "doshaType": "pitta"},
        )
        assert res.status_code == 500
        assert "not configured" in res.json()["detail"].lower()


@patch("main.verify_neon_jwt", new_callable=AsyncMock)
def test_symptom_checker_rejects_invalid_bearer_when_provided(mock_verify):
    from fastapi import HTTPException

    mock_verify.side_effect = HTTPException(status_code=401, detail="Invalid or malformed token")
    res = client.post(
        "/symptom-checker",
        headers={"Authorization": "Bearer tampered"},
        json={"symptoms": "Dry skin in winter", "doshaType": "vata"},
    )
    assert res.status_code == 401


def test_symptom_checker_streams_sse_and_handles_429():
    chunks = [
        b'data: {"choices":[{"delta":{"content":"Warm "}}]}\n\n',
        b'data: {"choices":[{"delta":{"content":"ginger tea."}}]}\n\n',
        b"data: [DONE]\n\n",
    ]

    async def fake_iter_bytes():
        for c in chunks:
            yield c

    mock_upstream_ok = MagicMock()
    mock_upstream_ok.status_code = 200
    mock_upstream_ok.aiter_bytes = fake_iter_bytes
    mock_upstream_ok.aclose = AsyncMock()

    mock_http_client = MagicMock()
    mock_http_client.build_request.return_value = MagicMock()
    mock_http_client.send = AsyncMock(return_value=mock_upstream_ok)
    mock_http_client.aclose = AsyncMock()

    with patch.dict("os.environ", {"LOVABLE_API_KEY": "test-ai-key"}, clear=False), patch(
        "main.httpx.AsyncClient", return_value=mock_http_client
    ):
        res = client.post(
            "/symptom-checker",
            json={"symptoms": "Bloating after dinner", "doshaType": "vata"},
        )
        assert res.status_code == 200
        assert "text/event-stream" in res.headers["content-type"]
        assert "Warm " in res.text
        assert "ginger tea." in res.text

    # Upstream 429 rate-limit forwarding
    mock_upstream_429 = MagicMock()
    mock_upstream_429.status_code = 429
    mock_upstream_429.aread = AsyncMock()
    mock_upstream_429.aclose = AsyncMock()
    mock_http_client.send = AsyncMock(return_value=mock_upstream_429)

    with patch.dict("os.environ", {"LOVABLE_API_KEY": "test-ai-key"}, clear=False), patch(
        "main.httpx.AsyncClient", return_value=mock_http_client
    ):
        res429 = client.post(
            "/symptom-checker",
            json={"symptoms": "Bloating after dinner", "doshaType": "vata"},
        )
        assert res429.status_code == 429


# ---------------------------------------------------------------------------
# Render Deployment Readiness: Model Artifact Resolution & Health Reporting
# ---------------------------------------------------------------------------

def test_resolve_model_path_independent_of_cwd(tmp_path, monkeypatch):
    from pathlib import Path
    import main as m

    # Simulate starting Uvicorn from an arbitrary directory (e.g. repo root or /tmp)
    monkeypatch.chdir(tmp_path)
    resolved = m._resolve_model_path("dosha_model.pkl")
    assert resolved == Path(m.__file__).resolve().parent / "dosha_model.pkl"
    assert resolved.is_file()


def test_missing_model_artifact_reports_not_ready_and_predict_falls_back(monkeypatch):
    import main as m

    orig_model = m.model
    orig_cols = m.feature_columns
    try:
        m.model = None
        m.feature_columns = None
        with patch.dict("os.environ", {"MODEL_PATH": "nonexistent_dosha_model_12345.pkl"}, clear=False):
            m.ensure_model_loaded()
            assert m.model is None
            assert m.feature_columns is None

            health_res = client.get("/health")
            assert health_res.status_code == 200
            h = health_res.json()
            assert h["status"] == "ok"
            assert h["model_loaded"] is False
            assert h["feature_columns_loaded"] is False
            assert h["inference_ready"] is False

            # /predict must remain resilient via rule-based fallback even if artifact is missing
            pred_res = client.post("/predict", json=SAMPLE_VATA_INPUT)
            assert pred_res.status_code == 200
            assert pred_res.json()["primaryDosha"] in ["Vata", "Pitta", "Kapha"]
    finally:
        m.model = orig_model
        m.feature_columns = orig_cols


def test_health_reports_inference_ready_when_model_loaded():
    import main as m

    m.ensure_model_loaded()
    health_res = client.get("/health")
    assert health_res.status_code == 200
    h = health_res.json()
    assert h["status"] == "ok"
    assert h["model_loaded"] is True
    assert h["feature_columns_loaded"] is True
    assert h["inference_ready"] is True


def test_encode_input_produces_distinct_nonzero_model_vectors():
    import numpy as np
    import main as m
    from schemas import AssessmentInput

    m.ensure_model_loaded()
    assert m.feature_columns is not None

    x_vata = m.encode_input(AssessmentInput(**SAMPLE_VATA_INPUT))
    x_pitta = m.encode_input(AssessmentInput(**SAMPLE_PITTA_INPUT))
    x_kapha = m.encode_input(AssessmentInput(**SAMPLE_KAPHA_INPUT))

    assert x_vata.shape == (1, len(m.feature_columns))
    assert np.count_nonzero(x_vata) >= 14
    assert np.count_nonzero(x_pitta) >= 12
    assert np.count_nonzero(x_kapha) >= 14
    assert not np.array_equal(x_vata, x_pitta)
    assert not np.array_equal(x_vata, x_kapha)
    assert not np.array_equal(x_pitta, x_kapha)


def test_predict_echoes_correlation_id_and_varies_across_inputs():
    cid = "diag-corr-id-001"
    res_vata = client.post(
        "/predict",
        headers={"X-Correlation-ID": cid},
        json=SAMPLE_VATA_INPUT,
    )
    res_kapha = client.post(
        "/predict",
        headers={"X-Correlation-ID": "diag-corr-id-002"},
        json=SAMPLE_KAPHA_INPUT,
    )
    assert res_vata.status_code == 200
    assert res_kapha.status_code == 200
    assert res_vata.headers.get("X-Correlation-ID") == cid
    assert res_vata.json()["primaryDosha"] == "Vata"
    assert res_kapha.json()["primaryDosha"] == "Kapha"
    assert res_vata.json()["primaryDosha"] != res_kapha.json()["primaryDosha"]
