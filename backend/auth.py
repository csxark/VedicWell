"""
Neon Managed Better Auth JWT Verification (JWKS / EdDSA).

Validates Bearer JWTs issued by Neon Managed Better Auth (`authClient.token()`)
locally using cached public keys fetched from `NEON_AUTH_JWKS_URL`.
Handles key rotation automatically via `PyJWKClient` (5-minute key cache +
automatic refresh on unknown `kid`).
"""

import asyncio
import os
from threading import Lock
from typing import Any, Dict, Optional
from urllib.parse import urlparse
import uuid

from fastapi import HTTPException
import jwt
from jwt import PyJWKClient
from jwt.exceptions import (
    ExpiredSignatureError,
    InvalidAudienceError,
    InvalidIssuerError,
    InvalidTokenError,
    PyJWKClientError,
)

# Asymmetric algorithms only — blocks `none` and symmetric `HS*` confusion attacks.
ALLOWED_JWT_ALGORITHMS = ["EdDSA", "ES256", "RS256"]

_jwk_clients: Dict[str, PyJWKClient] = {}
_jwk_lock = Lock()


def get_neon_auth_jwks_url() -> str:
    """Resolve the Neon Auth JWKS endpoint URL from environment variables."""
    explicit = (os.getenv("NEON_AUTH_JWKS_URL") or "").strip()
    if explicit:
        return explicit

    base_url = (
        os.getenv("NEON_AUTH_BASE_URL")
        or os.getenv("VITE_NEON_AUTH_URL")
        or ""
    ).strip()
    if base_url:
        return f"{base_url.rstrip('/')}/.well-known/jwks.json"
    return ""


def get_expected_issuer() -> str:
    """
    Resolve the expected JWT `iss` claim for Neon Managed Better Auth.

    Neon Auth sets `iss` (and `aud`) to the origin of `NEON_AUTH_BASE_URL`
    (e.g. `https://<endpoint>.neonauth.<region>.aws.neon.tech`), without the
    `/neondb/auth` path suffix. `NEON_AUTH_ISSUER` overrides this if set.
    """
    explicit = (os.getenv("NEON_AUTH_ISSUER") or "").strip()
    if explicit:
        return explicit.rstrip("/")

    base_url = (
        os.getenv("NEON_AUTH_BASE_URL")
        or os.getenv("VITE_NEON_AUTH_URL")
        or get_neon_auth_jwks_url()
    ).strip()
    if not base_url:
        return ""

    parsed = urlparse(base_url)
    if parsed.scheme and parsed.netloc:
        return f"{parsed.scheme}://{parsed.netloc}"
    return ""


def _get_jwk_client(jwks_url: str) -> PyJWKClient:
    """Return a cached thread-safe PyJWKClient for the given JWKS URL."""
    with _jwk_lock:
        client = _jwk_clients.get(jwks_url)
        if client is None:
            client = PyJWKClient(
                jwks_url,
                cache_keys=True,
                max_cached_keys=16,
                cache_jwk_set=True,
                lifespan=300,
                timeout=8,
            )
            _jwk_clients[jwks_url] = client
        return client


def clear_jwks_cache() -> None:
    """Clear cached JWKS clients (useful in tests)."""
    with _jwk_lock:
        _jwk_clients.clear()


def _decode_and_verify_sync(
    token: str,
    jwks_url: str,
    expected_issuer: str,
    expected_audience: Optional[str],
) -> Dict[str, Any]:
    jwk_client = _get_jwk_client(jwks_url)
    signing_key = jwk_client.get_signing_key_from_jwt(token)

    decode_kwargs: Dict[str, Any] = {
        "algorithms": ALLOWED_JWT_ALGORITHMS,
        "options": {
            "require": ["exp", "iss", "sub"],
            "verify_signature": True,
            "verify_exp": True,
            "verify_iss": bool(expected_issuer),
            "verify_aud": bool(expected_audience),
        },
    }
    if expected_issuer:
        decode_kwargs["issuer"] = expected_issuer
    if expected_audience:
        decode_kwargs["audience"] = expected_audience

    return jwt.decode(token, signing_key.key, **decode_kwargs)


async def verify_neon_jwt(authorization: str) -> Dict[str, Any]:
    """
    Validate a Neon Managed Better Auth Bearer JWT using JWKS signature,
    issuer, audience, and expiry checks.

    Returns the verified claims dict (including `sub`, `email`, `emailVerified`, `name`).
    """
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(status_code=401, detail="Authorization header required")

    token = authorization[7:].strip()
    if not token:
        raise HTTPException(status_code=401, detail="Authorization header required")

    jwks_url = get_neon_auth_jwks_url()
    if not jwks_url:
        raise HTTPException(
            status_code=503,
            detail="Neon Auth JWKS URL is not configured on this service",
        )

    expected_issuer = get_expected_issuer()
    expected_audience = (os.getenv("NEON_AUTH_AUDIENCE") or expected_issuer or "").strip() or None

    try:
        claims = await asyncio.to_thread(
            _decode_and_verify_sync,
            token,
            jwks_url,
            expected_issuer,
            expected_audience,
        )
    except ExpiredSignatureError:
        raise HTTPException(status_code=401, detail="Authentication token has expired")
    except (InvalidIssuerError, InvalidAudienceError):
        raise HTTPException(status_code=401, detail="Invalid token issuer or audience")
    except (InvalidTokenError, PyJWKClientError) as exc:
        raise HTTPException(status_code=401, detail=f"Invalid or malformed token: {exc}")
    except Exception as exc:
        raise HTTPException(status_code=401, detail=f"Token verification failed: {exc}")

    sub = claims.get("sub")
    if not sub or not isinstance(sub, str):
        raise HTTPException(status_code=401, detail="Token missing subject claim")
    try:
        uuid.UUID(sub)
    except ValueError:
        raise HTTPException(status_code=401, detail="Token subject is not a valid UUID")

    require_verification = os.getenv("REQUIRE_EMAIL_VERIFICATION", "false").lower() in (
        "true",
        "1",
        "yes",
    )
    email_verified = bool(claims.get("emailVerified") or claims.get("email_verified"))
    if require_verification and not email_verified:
        raise HTTPException(
            status_code=403,
            detail="Email verification required. Please verify your email before accessing this resource.",
        )

    return claims
