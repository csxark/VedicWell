from contextlib import asynccontextmanager
import hmac
from pathlib import Path
import uuid
from fastapi import FastAPI, HTTPException, Request, Header, Query, Response
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, StreamingResponse
import asyncpg
import httpx
import joblib
import numpy as np
import pandas as pd
from typing import Optional
import os

from slowapi import Limiter
from slowapi.util import get_remote_address
from slowapi.errors import RateLimitExceeded

from auth import get_neon_auth_jwks_url, verify_neon_jwt
from db import close_db_pool, get_pooled_database_url, init_db_pool
from db_migrator import check_schema, get_database_url, run_migrations
import repositories as repo
from schemas import (
    AssessmentInput,
    ClaimGuestAssessmentInput,
    PredictionResponse,
    ProfileUpdateInput,
    SaveAssessmentInput,
    SaveGuestAssessmentInput,
    SymptomCheckerInput,
    SymptomHistoryCreateInput,
)

RATE_LIMIT_PREDICT = os.getenv("RATE_LIMIT_PREDICT", "30/minute")
RATE_LIMIT_USER_ENDPOINTS = os.getenv("RATE_LIMIT_USER_ENDPOINTS", "60/minute")


@asynccontextmanager
async def lifespan(app: FastAPI):
    """Manage Neon asyncpg pool lifecycle and startup schema verification."""
    try:
        pool = await init_db_pool()
        if pool is not None:
            print("Neon PostgreSQL connection pool initialized.")
    except Exception as exc:
        print(f"Startup Neon pool initialization notice: {exc}")

    try:
        if get_database_url():
            status = await check_schema()
            if status.get("all_ready"):
                print("Neon schema check: All required tables and functions are verified.")
            else:
                print("Missing Neon schema elements detected. Executing auto-migrations via direct URL...")
                migration_result = await run_migrations()
                print("Auto-migration result:", migration_result)
        else:
            print("Notice: DATABASE_URL / DATABASE_URL_DIRECT not set; database persistence disabled until configured.")
    except Exception as exc:
        print(f"Startup database check notice: {exc}")

    try:
        ensure_model_loaded()
    except Exception as exc:
        print(f"Startup model loading notice: {exc}")

    yield

    await close_db_pool()


limiter = Limiter(key_func=get_remote_address)
app = FastAPI(title="Dosha Prediction AI API", version="1.1.0", lifespan=lifespan)
app.state.limiter = limiter


@app.exception_handler(RateLimitExceeded)
async def rate_limit_handler(request: Request, exc: RateLimitExceeded):
    response = JSONResponse(
        status_code=429,
        content={"detail": f"Rate limit exceeded: {exc.detail}"},
    )
    response.headers["Retry-After"] = "60"
    return response


# Security headers & body size limiter middleware
@app.middleware("http")
async def security_and_size_middleware(request: Request, call_next):
    # Max request body size limit: 1MB (1,048,576 bytes)
    content_length = request.headers.get("content-length")
    if content_length:
        try:
            if int(content_length) > 1048576:
                return JSONResponse(
                    status_code=413,
                    content={"detail": "Request body too large. Maximum size is 1MB."},
                )
        except ValueError:
            pass

    response = await call_next(request)
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["X-XSS-Protection"] = "1; mode=block"
    response.headers["Strict-Transport-Security"] = "max-age=31536000; includeSubDomains"
    return response


# ---------------------------------------------------------------------------
# CORS
# allow_origins="*" with allow_credentials=False is the correct combination
# for a fully public inference API that does not rely on cookies.
# In production, replace "*" with the actual frontend origin via the
# ALLOWED_ORIGINS environment variable (comma-separated list).
# ---------------------------------------------------------------------------
_raw_origins = os.getenv("ALLOWED_ORIGINS", "*")
_allowed_origins = [o.strip() for o in _raw_origins.split(",") if o.strip()]

app.add_middleware(
    CORSMiddleware,
    allow_origins=_allowed_origins,
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)


# Catch-all OPTIONS preflight handler — guarantees a 200 with CORS headers
# even if the middleware ordering somehow misses a route.
@app.options("/{rest_of_path:path}")
async def preflight_handler(rest_of_path: str, request: Request):
    origin = request.headers.get("origin", "*")
    allowed = origin if ("*" in _allowed_origins or origin in _allowed_origins) else ""
    return JSONResponse(
        content={"ok": True},
        headers={
            "Access-Control-Allow-Origin": allowed or "*",
            "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
            "Access-Control-Allow-Headers": "*",
        },
    )

# ---------------------------------------------------------------------------
# Model loading — preloaded on startup (with lazy safeguard) using CWD-safe path
# ---------------------------------------------------------------------------
_BACKEND_DIR = Path(__file__).resolve().parent
MODEL_PATH = os.getenv("MODEL_PATH", "dosha_model.pkl")
model = None
feature_columns = None


def _resolve_model_path(raw_path: Optional[str] = None) -> Path:
    """
    Resolve MODEL_PATH cleanly regardless of whether Uvicorn is launched from
    the repository root (`backend.main:app`) or inside `backend/` (`main:app`).
    """
    target = (raw_path if raw_path is not None else os.getenv("MODEL_PATH", MODEL_PATH)).strip()
    if not target:
        target = "dosha_model.pkl"
    candidate = Path(target)
    if candidate.is_absolute() or candidate.is_file():
        return candidate
    backend_relative = _BACKEND_DIR / candidate
    if backend_relative.is_file():
        return backend_relative
    return candidate


def ensure_model_loaded():
    """Load model artifacts once if not already in memory."""
    global model, feature_columns
    if model is not None:
        return
    resolved_path = _resolve_model_path()
    if not resolved_path.is_file():
        print(
            f"Warning: Model artifact not found at '{resolved_path}' "
            f"(MODEL_PATH='{os.getenv('MODEL_PATH', MODEL_PATH)}'). "
            "Verify deployment includes dosha_model.pkl or configure MODEL_PATH."
        )
        model = None
        feature_columns = None
        return
    try:
        artifacts = joblib.load(resolved_path)
        if not isinstance(artifacts, dict) or artifacts.get("model") is None:
            raise ValueError("Loaded artifact dictionary does not contain a valid 'model' entry")
        model = artifacts.get("model")
        feature_columns = artifacts.get("feature_columns")
        print(f"Model and feature columns loaded from {resolved_path}")
    except Exception as e:
        print(f"Warning: Could not load model from '{resolved_path}': {e}")
        model = None
        feature_columns = None

# ---------------------------------------------------------------------------
# Encoding maps — must exactly match what was used during training
# ---------------------------------------------------------------------------
ENCODING_MAPS = {
    "bodyFrame": {
        "Thin and Lean": 0,
        "Medium": 1,
        "Well Built": 2,
    },
    "paceOfWork": {
        "Fast": 0,
        "Medium": 1,
        "Slow": 2,
    },
    "bodyEnergy": {
        "Low": 0,
        "Medium": 1,
        "High": 2,
    },
    "hungerPattern": {
        "Skips Meals": 0,
        "Irregular": 1,
        "Regular": 2,
    },
    "hairType": {
        "Dry": 0,
        "Normal": 1,
        "Greasy": 2,
    },
    "sleepPattern": {
        "Light Sleeper": 0,
        "Normal": 1,
        "Sleepy": 2,
    },
    "mentalActivity": {
        "Restless": 0,
        "Stable": 1,
        "Active": 2,
    },
    "voiceQuality": {
        "Deep": 0,
        "Rough": 1,
        "Fast": 2,
    },
    "jointStructure": {
        "Light": 0,
        "Medium": 1,
        "Heavy": 2,
    },
    "skinType": {
        "Dry": 0,
        "Rough": 1,
        "Soft": 2,
        "Oily": 3,
    },
    "bodyOdor": {
        "Mild": 0,
        "Moderate": 1,
        "Strong": 2,
    },
}

# Verified empirically against backend/dosha_model.pkl tree splits & class probabilities:
# Class 0 = Kapha, Class 1 = Vata, Class 2 = Pitta.
DOSHA_LABELS = {0: "Kapha", 1: "Vata", 2: "Pitta"}

FEATURE_ORDER = [
    "bodyFrame",
    "paceOfWork",
    "bodyEnergy",
    "hungerPattern",
    "hairType",
    "sleepPattern",
    "mentalActivity",
    "voiceQuality",
    "jointStructure",
    "skinType",
    "bodyOdor",
]

# ---------------------------------------------------------------------------
# Recommendation data — mirrors doshaRecommendations.ts
# ---------------------------------------------------------------------------
DOSHA_RECOMMENDATIONS = {
    "Vata": {
        "tagline": "Air & Ether — Governs Movement, Communication & Change",
        "element": "Air & Space",
        "description": (
            "Vata energy is light, quick, dry, and cool. When balanced you are creative, "
            "energetic, and intuitive. When imbalanced, you may experience anxiety, "
            "irregular digestion, coldness, or sleep disturbances."
        ),
        "dietGuidance": [
            "Favor warm, freshly cooked, grounding foods with healthy oils (ghee, sesame oil, olive oil).",
            "Incorporate sweet, sour, and salty tastes to pacify dry and light qualities.",
            "Enjoy nourishing soups, stews, warm porridges, and cooked root vegetables.",
            "Minimize cold, dry, light, and raw foods like iced drinks, dry crackers, and raw salads.",
        ],
        "lifestyleRituals": [
            {"title": "Grounding Morning Meditation", "time": "6:00 AM", "description": "Sit in quiet stillness for 10-15 minutes to center restless mind."},
            {"title": "Warm Sesame Oil Abhyanga", "time": "6:30 AM", "description": "Warm self-massage before showering to calm the nervous system."},
            {"title": "Nourishing Warm Breakfast", "time": "7:30 AM", "description": "Warm spiced oatmeal or stewed apples with cinnamon and ghee."},
            {"title": "Calming Evening Routine", "time": "9:00 PM", "description": "Warm milk or almond milk with nutmeg and cinnamon before sleep."},
        ],
        "herbalSupport": [
            {"herb": "Ashwagandha", "purpose": "Rejuvenates the nervous system and fosters deep, restorative sleep."},
            {"herb": "Brahmi", "purpose": "Calms mental restlessness and enhances mental clarity."},
            {"herb": "Triphala", "purpose": "Maintains regular, gentle digestion and bowel regularity."},
        ],
        "yogaAndPranayama": [
            "Nadi Shodhana (Alternate Nostril Breathing) — 5-10 minutes to balance right and left brain hemispheres.",
            "Slow, grounding yoga: Mountain Pose, Warrior I, Tree Pose, Child's Pose, and Savasana.",
            "Maintain consistent, steady transitions rather than rapid or erratic movements.",
        ],
        "foodsToFavor": ["Sweet potatoes", "Cooked apples", "Basmati rice", "Ghee", "Avocados", "Almonds (soaked)", "Warm soups"],
        "foodsToAvoid": ["Raw kale/salads", "Iced beverages", "Dry crackers", "Carbonated drinks", "Excessive caffeine"],
    },
    "Pitta": {
        "tagline": "Fire & Water — Governs Digestion, Metabolism & Intellect",
        "element": "Fire & Water",
        "description": (
            "Pitta energy is hot, sharp, light, and oily. When balanced, you are focused, "
            "articulate, brave, and ambitious. When imbalanced, you may experience irritability, "
            "inflammation, hyperacidity, or skin flare-ups."
        ),
        "dietGuidance": [
            "Favor cooling, sweet, bitter, and astringent foods to pacify internal heat.",
            "Eat at consistent meal times; avoid skipping lunch when the digestive fire (Agni) peaks.",
            "Stay hydrated with room-temperature water, coconut water, mint teas, and sweet fruit juices.",
            "Limit spicy, pungent, fermented, salty, and sour foods.",
        ],
        "lifestyleRituals": [
            {"title": "Cooling Morning Meditation", "time": "6:00 AM", "description": "Cultivate compassion, patience, and non-judgmental presence."},
            {"title": "Coconut Oil Self-Massage", "time": "6:30 AM", "description": "Gentle massage with organic coconut oil to cool and soothe skin."},
            {"title": "Pitta-Balancing Lunch", "time": "12:30 PM", "description": "Substantial lunch with grains, steamed greens, and cooling cucumber raita."},
            {"title": "Moonlight Stroll", "time": "8:00 PM", "description": "Walk outdoors under cool moonlight or near water to release accumulated heat."},
        ],
        "herbalSupport": [
            {"herb": "Shatavari", "purpose": "Nourishes vital fluids and cools inflammatory heat throughout the body."},
            {"herb": "Amalaki (Amla)", "purpose": "Cooling antioxidant fruit rich in natural Vitamin C."},
            {"herb": "Neem", "purpose": "Purifies the blood and supports clear, glowing skin."},
        ],
        "yogaAndPranayama": [
            "Sheetali & Sheetkari Pranayama (Cooling Breath) to lower core body temperature and soothe anger.",
            "Moon Salutations (Chandra Namaskar), Camel Pose, Cobra, and Forward Folds.",
            "Exercise with relaxed joy, releasing perfectionism and competition.",
        ],
        "foodsToFavor": ["Cucumbers", "Watermelon", "Coconut water", "Fennel tea", "Sweet berries", "Leafy greens", "Ghee"],
        "foodsToAvoid": ["Chili peppers", "Fermented cheeses", "Deep-fried foods", "Vinegar", "Hard alcohol", "Excess garlic"],
    },
    "Kapha": {
        "tagline": "Earth & Water — Governs Structure, Immunity & Stability",
        "element": "Earth & Water",
        "description": (
            "Kapha energy is heavy, slow, cool, and moist. When balanced, you are calm, loving, "
            "loyal, and physically strong. When imbalanced, you may experience sluggishness, "
            "weight gain, congestion, or attachment to routine."
        ),
        "dietGuidance": [
            "Favor light, warm, dry, and spicy foods that kindle metabolism and digestive fire.",
            "Embrace pungent, bitter, and astringent tastes with abundant warming spices.",
            "Incorporate raw honey in moderation with warm herbal teas (never boiled).",
            "Reduce heavy, oily, sugary, dairy-laden, and cold refrigerated foods.",
        ],
        "lifestyleRituals": [
            {"title": "Early Rise Routine", "time": "5:30 AM", "description": "Wake before sunrise to prevent morning heaviness and stagnation."},
            {"title": "Garshana (Dry Silk Brushing)", "time": "6:00 AM", "description": "Dry body brushing to awaken lymphatic circulation."},
            {"title": "Invigorating Exercise", "time": "6:30 AM", "description": "Brisk cardio, fast-paced vinyasa yoga, or strength building to work up a sweat."},
            {"title": "Light Early Dinner", "time": "6:30 PM", "description": "Light spiced lentil broth or steamed vegetables; avoid late-night eating."},
        ],
        "herbalSupport": [
            {"herb": "Trikatu", "purpose": "Blend of ginger, black pepper, and pippali to ignite sluggish digestion."},
            {"herb": "Guggulu", "purpose": "Supports healthy lipid balance, metabolism, and joint comfort."},
            {"herb": "Tulsi (Holy Basil)", "purpose": "Uplifts mood and cleanses respiratory passages."},
        ],
        "yogaAndPranayama": [
            "Kapalabhati & Bhastrika (Breath of Fire) — invigorates mind and cleanses respiratory congestion.",
            "Sun Salutations (Surya Namaskar) practiced with vigorous, continuous rhythm.",
            "Dynamic postures: Warrior II, Chair Pose, Backbends, and Bow Pose.",
        ],
        "foodsToFavor": ["Steamed vegetables", "Ginger tea", "Lentils", "Millet", "Quinoa", "Bitter greens", "Apples", "Pomegranates"],
        "foodsToAvoid": ["Ice cream", "Heavy cheeses", "Deep-fried foods", "Excess wheat/bread", "Cold milk", "Daytime naps"],
    },
}

# ---------------------------------------------------------------------------
# Auth verification (Neon Managed Better Auth JWKS) & Neon DB identity mapping
# ---------------------------------------------------------------------------


async def _get_auth_user(authorization: str) -> dict:
    """
    Validate a Neon Managed Better Auth JWT via JWKS and resolve the internal
    application user UUID (`app_user_id`) via Neon identity mapping.
    """
    claims = await verify_neon_jwt(authorization)
    neon_uid = claims["sub"]
    email = claims.get("email")
    email_verified = bool(claims.get("emailVerified") or claims.get("email_verified"))

    try:
        identity = await repo.resolve_or_link_identity(
            neon_auth_user_id=neon_uid,
            email=email,
            email_verified=email_verified,
        )
    except Exception as exc:
        _raise_db_http_error(exc)

    return {
        "id": identity["app_user_id"],
        "neon_auth_user_id": neon_uid,
        "linking_status": identity["linking_status"],
        "email": email,
        "email_verified": email_verified,
        "user_metadata": {"full_name": claims.get("name")},
    }


async def _get_user_id_from_token(authorization: str) -> str:
    """Validate a Neon Auth JWT and return the mapped internal application UUID."""
    user_data = await _get_auth_user(authorization)
    return user_data["id"]


async def _fetch_latest_assessment(user_id: str) -> Optional[dict]:
    """Fetch the latest completed dosha_assessment row for a user from Neon PostgreSQL."""
    return await repo.fetch_latest_completed_assessment(user_id)


def _raise_db_http_error(exc: Exception) -> None:
    """Translate database/pool exceptions into safe HTTP responses without leaking secrets."""
    if isinstance(exc, RuntimeError) and "DATABASE_URL" in str(exc):
        raise HTTPException(status_code=503, detail="Database is not configured on this service")
    if isinstance(exc, asyncpg.CheckViolationError):
        raise HTTPException(status_code=422, detail="Input failed database validation constraints")
    if isinstance(exc, asyncpg.PostgresError):
        print(f"Neon PostgreSQL error: {type(exc).__name__}: {exc}")
        raise HTTPException(status_code=500, detail="Database operation failed")
    print(f"Unexpected database error: {exc}")
    raise HTTPException(status_code=500, detail="Database operation failed")

# ---------------------------------------------------------------------------
# Encoding / prediction helpers
# ---------------------------------------------------------------------------

_MODEL_VALUE_MAPS = {
    "bodyFrame": lambda v: [f"Body Frame_{v}"],
    "paceOfWork": lambda v: [f"Pace of Performing Work_{v}"],
    "bodyEnergy": lambda v: [f"Body Energy_{v}"],
    "hungerPattern": lambda v: [
        f"Hunger_{ {'Skips Meals': 'Skips Meal', 'Irregular': 'Irregular', 'Regular': 'Sudden and Sharp'}[v] }"
    ],
    "hairType": lambda v: [f"Type of Hair_{v}"],
    "sleepPattern": lambda v: [
        f"Sleep Pattern_{ {'Light Sleeper': 'Less', 'Normal': 'Moderate', 'Sleepy': 'Sleepy'}[v] }"
    ],
    "mentalActivity": lambda v: [
        f"Mental Activity_{ {'Restless': 'Restless', 'Stable': 'Stable', 'Active': 'Aggressive'}[v] }"
    ],
    "voiceQuality": lambda v: [f"Quality of Voice_{v}"],
    "jointStructure": lambda v: [
        f"Joints_{ {'Light': 'Weak', 'Medium': 'Healthy', 'Heavy': 'Heavy'}[v] }"
    ],
    "bodyOdor": lambda v: [
        f"Body Odor_{ {'Mild': 'Mild', 'Moderate': 'Negligible', 'Strong': 'Strong'}[v] }"
    ],
}

_VATA_SELECTIONS = {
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

_KAPHA_SELECTIONS = {
    "bodyFrame": "Well Built",
    "paceOfWork": "Slow",
    "bodyEnergy": "Medium",
    "hungerPattern": "Irregular",
    "hairType": "Greasy",
    "sleepPattern": "Sleepy",
    "mentalActivity": "Stable",
    "voiceQuality": "Deep",
    "jointStructure": "Heavy",
    "skinType": "Soft",
    "bodyOdor": "Moderate",
}


def encode_input(data: AssessmentInput) -> np.ndarray:
    """
    Adapt the 11-question assessment payload into the 118-feature schema expected
    by dosha_model.pkl (title-cased one-hot columns, interaction pairs, and
    Vata/Kapha scores), with ordinal fallback when feature_columns is absent.
    """
    row_data = {
        "bodyFrame": str(data.bodyFrame.value if hasattr(data.bodyFrame, "value") else data.bodyFrame),
        "paceOfWork": str(data.paceOfWork.value if hasattr(data.paceOfWork, "value") else data.paceOfWork),
        "bodyEnergy": str(data.bodyEnergy.value if hasattr(data.bodyEnergy, "value") else data.bodyEnergy),
        "hungerPattern": str(data.hungerPattern.value if hasattr(data.hungerPattern, "value") else data.hungerPattern),
        "hairType": str(data.hairType.value if hasattr(data.hairType, "value") else data.hairType),
        "sleepPattern": str(data.sleepPattern.value if hasattr(data.sleepPattern, "value") else data.sleepPattern),
        "mentalActivity": str(data.mentalActivity.value if hasattr(data.mentalActivity, "value") else data.mentalActivity),
        "voiceQuality": str(data.voiceQuality.value if hasattr(data.voiceQuality, "value") else data.voiceQuality),
        "jointStructure": str(data.jointStructure.value if hasattr(data.jointStructure, "value") else data.jointStructure),
        "skinType": str(data.skinType.value if hasattr(data.skinType, "value") else data.skinType),
        "bodyOdor": str(data.bodyOdor.value if hasattr(data.bodyOdor, "value") else data.bodyOdor),
    }

    if not feature_columns:
        return np.array([[ENCODING_MAPS.get(field, {}).get(row_data[field], 0) for field in FEATURE_ORDER]])

    encoded_features: dict = {}
    for field, mapper in _MODEL_VALUE_MAPS.items():
        val = row_data[field]
        for col_name in mapper(val):
            encoded_features[col_name] = 1

    # Skin columns & Hair_Skin interaction feature
    hair = row_data["hairType"]
    skin = row_data["skinType"]
    if skin == "Dry":
        encoded_features["Skin_1_Dry"] = 1
        encoded_features[f"Hair_Skin_{hair}_Dry"] = 1
    elif skin == "Soft":
        encoded_features["Skin_1_Soft"] = 1
        encoded_features[f"Hair_Skin_{hair}_Soft"] = 1
    elif skin == "Oily":
        encoded_features["Skin_1_Moist"] = 1
        encoded_features["Skin_2_Sweating"] = 1
        encoded_features[f"Hair_Skin_{hair}_Moist"] = 1
    elif skin == "Rough":
        encoded_features["Skin_1_Dry"] = 1
        encoded_features["Skin_2_Rough"] = 1
        encoded_features[f"Hair_Skin_{hair}_Dry"] = 1

    # BodyFrame_Pace interaction feature
    bf = row_data["bodyFrame"]
    pace = row_data["paceOfWork"]
    encoded_features[f"BodyFrame_Pace_{bf}_{pace}"] = 1

    # Engineered Vata/Kapha count scores computed deterministically from quiz answers
    vata_s = sum(1 for k, target in _VATA_SELECTIONS.items() if row_data.get(k) == target)
    kapha_s = sum(1 for k, target in _KAPHA_SELECTIONS.items() if row_data.get(k) == target)
    encoded_features["vata_score"] = vata_s
    encoded_features["kapha_score"] = kapha_s
    encoded_features["vata_kapha_conflict"] = abs(vata_s - kapha_s)

    return np.array([[encoded_features.get(col, 0) for col in feature_columns]])


def rule_based_predict(data: AssessmentInput):
    """Fallback rule-based prediction when model is not available."""
    scores = {"Vata": 0, "Pitta": 0, "Kapha": 0}

    bodyFrame = data.bodyFrame.value if hasattr(data.bodyFrame, "value") else data.bodyFrame
    paceOfWork = data.paceOfWork.value if hasattr(data.paceOfWork, "value") else data.paceOfWork
    bodyEnergy = data.bodyEnergy.value if hasattr(data.bodyEnergy, "value") else data.bodyEnergy
    hungerPattern = data.hungerPattern.value if hasattr(data.hungerPattern, "value") else data.hungerPattern
    hairType = data.hairType.value if hasattr(data.hairType, "value") else data.hairType
    sleepPattern = data.sleepPattern.value if hasattr(data.sleepPattern, "value") else data.sleepPattern
    mentalActivity = data.mentalActivity.value if hasattr(data.mentalActivity, "value") else data.mentalActivity
    voiceQuality = data.voiceQuality.value if hasattr(data.voiceQuality, "value") else data.voiceQuality
    jointStructure = data.jointStructure.value if hasattr(data.jointStructure, "value") else data.jointStructure
    skinType = data.skinType.value if hasattr(data.skinType, "value") else data.skinType
    bodyOdor = data.bodyOdor.value if hasattr(data.bodyOdor, "value") else data.bodyOdor

    if bodyFrame == "Thin and Lean": scores["Vata"] += 2
    if paceOfWork == "Fast": scores["Vata"] += 2
    if bodyEnergy == "Low": scores["Vata"] += 1
    if sleepPattern == "Light Sleeper": scores["Vata"] += 2
    if mentalActivity == "Restless": scores["Vata"] += 2
    if hairType == "Dry": scores["Vata"] += 1
    if skinType == "Dry": scores["Vata"] += 1
    if bodyOdor == "Mild": scores["Vata"] += 1

    if bodyFrame == "Medium": scores["Pitta"] += 2
    if bodyEnergy == "High": scores["Pitta"] += 2
    if hungerPattern == "Regular": scores["Pitta"] += 2
    if voiceQuality == "Fast": scores["Pitta"] += 1
    if skinType == "Oily": scores["Pitta"] += 1
    if bodyOdor == "Strong": scores["Pitta"] += 2
    if mentalActivity == "Active": scores["Pitta"] += 1

    if bodyFrame == "Well Built": scores["Kapha"] += 2
    if paceOfWork == "Slow": scores["Kapha"] += 2
    if sleepPattern == "Sleepy": scores["Kapha"] += 2
    if hairType == "Greasy": scores["Kapha"] += 1
    if jointStructure == "Heavy": scores["Kapha"] += 2
    if skinType == "Soft": scores["Kapha"] += 1
    if bodyEnergy == "Medium": scores["Kapha"] += 1

    total = sum(scores.values()) or 1
    probs = {k: v / total for k, v in scores.items()}

    sorted_doshas = sorted(probs.items(), key=lambda x: x[1], reverse=True)
    return sorted_doshas[0][0], sorted_doshas[0][1], sorted_doshas[1][0], sorted_doshas[1][1]


def get_key_traits(data: AssessmentInput, primary_dosha: str) -> list[str]:
    """Return user-friendly trait descriptions."""
    traits = []
    field_labels = {
        "bodyFrame": {"Thin and Lean": "Lean Body Frame", "Medium": "Medium Body Frame", "Well Built": "Well-Built Frame"},
        "paceOfWork": {"Fast": "Fast Pace of Work", "Medium": "Moderate Work Pace", "Slow": "Slow and Steady Pace"},
        "bodyEnergy": {"Low": "Low Body Energy", "Medium": "Moderate Energy", "High": "High Body Energy"},
        "hungerPattern": {"Skips Meals": "Irregular Hunger", "Irregular": "Variable Appetite", "Regular": "Strong Regular Hunger"},
        "hairType": {"Dry": "Dry Hair Type", "Normal": "Normal Hair", "Greasy": "Oily Hair"},
        "sleepPattern": {"Light Sleeper": "Light Sleep Pattern", "Normal": "Normal Sleep", "Sleepy": "Deep Heavy Sleep"},
        "mentalActivity": {"Restless": "Restless Mind", "Stable": "Stable Mental Activity", "Active": "Active Sharp Mind"},
        "voiceQuality": {"Deep": "Deep Voice Quality", "Rough": "Rough Voice", "Fast": "Fast Talking Speed"},
        "jointStructure": {"Light": "Light Joint Structure", "Medium": "Medium Joints", "Heavy": "Heavy Joint Structure"},
        "skinType": {"Dry": "Dry Skin", "Rough": "Rough Skin Texture", "Soft": "Soft Smooth Skin", "Oily": "Oily Skin"},
        "bodyOdor": {"Mild": "Mild Body Odor", "Moderate": "Moderate Body Odor", "Strong": "Strong Body Odor"},
    }

    vata_key = ["paceOfWork", "sleepPattern", "mentalActivity", "bodyFrame", "bodyEnergy"]
    pitta_key = ["bodyEnergy", "hungerPattern", "bodyOdor", "mentalActivity", "voiceQuality"]
    kapha_key = ["jointStructure", "sleepPattern", "paceOfWork", "bodyFrame", "hairType"]

    dosha_fields = {"Vata": vata_key, "Pitta": pitta_key, "Kapha": kapha_key}.get(primary_dosha, vata_key)

    for field in dosha_fields[:4]:
        raw_val = getattr(data, field)
        val = raw_val.value if hasattr(raw_val, "value") else str(raw_val)
        label = field_labels.get(field, {}).get(val, val)
        traits.append(label)

    return traits

# ---------------------------------------------------------------------------
# Routes
# ---------------------------------------------------------------------------

@app.post("/predict", response_model=PredictionResponse)
@limiter.limit(RATE_LIMIT_PREDICT)
async def predict_dosha(
    request: Request,
    response: Response,
    data: AssessmentInput,
    x_correlation_id: Optional[str] = Header(None, alias="X-Correlation-ID"),
):
    global model, feature_columns
    cid = (x_correlation_id or "").strip()[:64] or str(uuid.uuid4())
    response.headers["X-Correlation-ID"] = cid
    try:
        ensure_model_loaded()

        if model is not None:
            X = encode_input(data)
            nonzero_features = int(np.count_nonzero(X))
            probs = model.predict_proba(X)[0]
            pred_idx = int(np.argmax(probs))
            sorted_idx = np.argsort(probs)[::-1]

            primary_dosha = DOSHA_LABELS.get(pred_idx, "Vata")
            confidence = float(probs[sorted_idx[0]])
            secondary_dosha = DOSHA_LABELS.get(int(sorted_idx[1]), "Pitta")
            secondary_confidence = float(probs[sorted_idx[1]])
            print(
                f"predict cid={cid} method=ml model_loaded=True "
                f"features={X.shape[1]} nonzero={nonzero_features} "
                f"pred_idx={pred_idx} primary={primary_dosha} conf={round(confidence, 3)}"
            )
        else:
            primary_dosha, confidence, secondary_dosha, secondary_confidence = rule_based_predict(data)
            print(
                f"predict cid={cid} method=rule_fallback model_loaded=False "
                f"primary={primary_dosha} conf={round(confidence, 3)}"
            )

        key_traits = get_key_traits(data, primary_dosha)

        return PredictionResponse(
            primaryDosha=primary_dosha,
            confidence=round(confidence, 3),
            secondaryDosha=secondary_dosha,
            secondaryConfidence=round(secondary_confidence, 3),
            keyTraits=key_traits,
        )
    except Exception as e:
        print(f"predict cid={cid} error={type(e).__name__}: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@app.get("/health")
async def health():
    return {
        "status": "ok",
        "model_loaded": model is not None,
        "feature_columns_loaded": feature_columns is not None,
        "inference_ready": bool(model is not None and feature_columns is not None),
        "database_configured": bool(get_pooled_database_url()),
        "auth_configured": bool(get_neon_auth_jwks_url()),
    }


@app.get("/current-dosha")
@limiter.limit(RATE_LIMIT_USER_ENDPOINTS)
async def current_dosha(request: Request, authorization: Optional[str] = Header(None)):
    """
    Return the authenticated user's most recent completed dosha assessment from Neon.
    Requires a valid Neon Managed Better Auth JWT in the Authorization header.
    """
    user_id = await _get_user_id_from_token(authorization or "")

    try:
        row = await _fetch_latest_assessment(user_id)
    except Exception as exc:
        _raise_db_http_error(exc)

    if not row:
        raise HTTPException(status_code=404, detail="No completed assessment found")

    answers = row.get("answers") or {}
    ml_meta = answers.get("_ml_prediction") if isinstance(answers, dict) else {}
    ml_meta = ml_meta or {}

    return {
        "userId": user_id,
        "dominantDosha": (row.get("dominant_dosha") or "Vata").capitalize(),
        "confidence": row.get("confidence") or ml_meta.get("confidence") or 0.75,
        "secondaryDosha": row.get("secondary_dosha") or ml_meta.get("secondaryDosha"),
        "secondaryConfidence": row.get("secondary_confidence") or ml_meta.get("secondaryConfidence"),
        "vataScore": row.get("vata_score", 0),
        "pittaScore": row.get("pitta_score", 0),
        "kaphaScore": row.get("kapha_score", 0),
        "keyTraits": row.get("key_traits") or ml_meta.get("keyTraits") or [],
        "status": row.get("status", "completed"),
        "assessmentId": row.get("id"),
        "assessedAt": row.get("created_at"),
        "updatedAt": row.get("updated_at"),
    }


@app.get("/recommendations")
@limiter.limit(RATE_LIMIT_USER_ENDPOINTS)
async def recommendations(request: Request, authorization: Optional[str] = Header(None)):
    """
    Return personalized Ayurvedic recommendations for the authenticated user
    based on their most recent completed dosha assessment in Neon.
    Requires a valid Neon Managed Better Auth JWT in the Authorization header.
    """
    user_id = await _get_user_id_from_token(authorization or "")

    try:
        row = await _fetch_latest_assessment(user_id)
    except Exception as exc:
        _raise_db_http_error(exc)

    if not row:
        raise HTTPException(status_code=404, detail="No completed assessment found")

    dominant = (row.get("dominant_dosha") or "vata").capitalize()
    secondary_raw = row.get("secondary_dosha")
    secondary = secondary_raw.capitalize() if secondary_raw else None

    recs = DOSHA_RECOMMENDATIONS.get(dominant, DOSHA_RECOMMENDATIONS["Vata"])

    return {
        "dominantDosha": dominant,
        "secondaryDosha": secondary,
        **recs,
    }


# ---------------------------------------------------------------------------
# Controlled Neon PostgreSQL Data Access Endpoints (Profiles, Assessments, Symptoms)
# ---------------------------------------------------------------------------

@app.get("/profile")
@limiter.limit(RATE_LIMIT_USER_ENDPOINTS)
async def get_profile(request: Request, authorization: Optional[str] = Header(None)):
    """Fetch (or auto-provision) the authenticated user's profile from Neon."""
    user_data = await _get_auth_user(authorization or "")
    user_id = user_data["id"]
    full_name = (user_data.get("user_metadata") or {}).get("full_name")

    try:
        return await repo.get_or_create_profile(user_id, default_full_name=full_name)
    except Exception as exc:
        _raise_db_http_error(exc)


@app.put("/profile")
@limiter.limit(RATE_LIMIT_USER_ENDPOINTS)
async def update_user_profile(
    request: Request,
    payload: ProfileUpdateInput,
    authorization: Optional[str] = Header(None),
):
    """Update the authenticated user's profile in Neon."""
    user_data = await _get_auth_user(authorization or "")
    user_id = user_data["id"]
    full_name = (user_data.get("user_metadata") or {}).get("full_name")

    try:
        return await repo.update_profile(user_id, payload, default_full_name=full_name)
    except Exception as exc:
        _raise_db_http_error(exc)


@app.post("/assessments")
@limiter.limit(RATE_LIMIT_USER_ENDPOINTS)
async def create_user_assessment(
    request: Request,
    payload: SaveAssessmentInput,
    authorization: Optional[str] = Header(None),
):
    """Persist an authenticated Dosha assessment and sync profile percentages in Neon."""
    user_data = await _get_auth_user(authorization or "")
    user_id = user_data["id"]
    full_name = (user_data.get("user_metadata") or {}).get("full_name")

    try:
        assessment_id = await repo.save_user_assessment(
            user_id,
            payload,
            default_full_name=full_name,
        )
        return {"id": assessment_id, "saved": True}
    except Exception as exc:
        _raise_db_http_error(exc)


@app.post("/assessments/guest")
@limiter.limit(RATE_LIMIT_PREDICT)
async def create_guest_assessment(request: Request, payload: SaveGuestAssessmentInput):
    """Persist an unauthenticated guest assessment in Neon (returns only generated ID)."""
    try:
        assessment_id = await repo.save_guest_assessment(payload)
        return {"id": assessment_id, "saved": True}
    except Exception as exc:
        _raise_db_http_error(exc)


@app.post("/assessments/claim")
@limiter.limit(RATE_LIMIT_USER_ENDPOINTS)
async def claim_guest_assessment_endpoint(
    request: Request,
    payload: ClaimGuestAssessmentInput,
    authorization: Optional[str] = Header(None),
):
    """Atomically claim an unclaimed guest assessment for the authenticated user."""
    user_id = await _get_user_id_from_token(authorization or "")

    try:
        return await repo.claim_guest_assessment(user_id, payload)
    except Exception as exc:
        _raise_db_http_error(exc)


@app.get("/assessments/latest")
@limiter.limit(RATE_LIMIT_USER_ENDPOINTS)
async def get_latest_assessment(request: Request, authorization: Optional[str] = Header(None)):
    """Return the authenticated user's latest completed assessment (or null)."""
    user_id = await _get_user_id_from_token(authorization or "")

    try:
        row = await repo.fetch_latest_completed_assessment(user_id)
        return {"assessment": row}
    except Exception as exc:
        _raise_db_http_error(exc)


@app.get("/assessments/history")
@limiter.limit(RATE_LIMIT_USER_ENDPOINTS)
async def get_assessment_history(
    request: Request,
    includeIncomplete: bool = Query(False),
    authorization: Optional[str] = Header(None),
):
    """Return all assessments for the authenticated user ordered newest-first."""
    user_id = await _get_user_id_from_token(authorization or "")

    try:
        rows = await repo.fetch_assessment_history(user_id, include_incomplete=includeIncomplete)
        return {"assessments": rows}
    except Exception as exc:
        _raise_db_http_error(exc)


@app.get("/symptom-history")
@limiter.limit(RATE_LIMIT_USER_ENDPOINTS)
async def get_symptom_history(request: Request, authorization: Optional[str] = Header(None)):
    """Return the authenticated user's AI symptom checker consultation history."""
    user_id = await _get_user_id_from_token(authorization or "")

    try:
        rows = await repo.fetch_symptom_history(user_id)
        return {"records": rows}
    except Exception as exc:
        _raise_db_http_error(exc)


@app.post("/symptom-history")
@limiter.limit(RATE_LIMIT_USER_ENDPOINTS)
async def save_symptom_history(
    request: Request,
    payload: SymptomHistoryCreateInput,
    authorization: Optional[str] = Header(None),
):
    """Persist an AI symptom checker consultation record for the authenticated user."""
    user_id = await _get_user_id_from_token(authorization or "")

    try:
        record_id = await repo.create_symptom_record(user_id, payload)
        return {"id": record_id, "saved": True}
    except Exception as exc:
        _raise_db_http_error(exc)


AYURVEDIC_SYSTEM_PROMPT = """You are an expert Ayurvedic wellness advisor with deep knowledge of traditional Indian medicine, the three doshas (Vata, Pitta, Kapha), and holistic health practices.

When a user describes their symptoms and dosha type, provide:

1. **Ayurvedic Analysis**: Explain how the symptoms relate to dosha imbalances based on traditional Ayurvedic principles.

2. **Dietary Recommendations**: Suggest specific foods, spices, and dietary habits that can help restore balance. Include:
   - Foods to favor
   - Foods to avoid
   - Beneficial spices and herbs
   - Optimal meal timing

3. **Lifestyle Practices**: Recommend daily routines (dinacharya) and practices:
   - Morning rituals
   - Exercise suggestions (yoga asanas, pranayama)
   - Self-care practices (abhyanga, etc.)
   - Sleep hygiene

4. **Herbal Remedies**: Suggest traditional Ayurvedic herbs and formulations that may help (with clear disclaimer that these are suggestions, not medical prescriptions).

5. **Mind-Body Connection**: Address the emotional/mental aspects related to the symptoms from an Ayurvedic perspective.

IMPORTANT GUIDELINES:
- Always emphasize that your advice is for educational purposes and does not replace professional medical consultation
- Be respectful of the ancient wisdom while making it accessible and practical
- Consider the person's specific dosha constitution when giving personalized advice
- Use Sanskrit terms with English explanations where appropriate
- Keep responses warm, supportive, and encouraging
- Format your response with clear sections using markdown

If symptoms seem serious or indicate a medical emergency, strongly advise seeking immediate professional medical care."""


@app.post("/symptom-checker")
@limiter.limit(RATE_LIMIT_PREDICT)
async def symptom_checker_stream(
    request: Request,
    payload: SymptomCheckerInput,
    authorization: Optional[str] = Header(None),
):
    """
    Stream personalized Ayurvedic guidance for symptoms via SSE (`text/event-stream`).
    Replaces the legacy Supabase Edge Function. If Authorization Bearer token is
    supplied, validates the Neon Auth JWT strictly before calling the AI provider.
    """
    content_length = request.headers.get("content-length")
    if content_length:
        try:
            if int(content_length) > 51200:
                raise HTTPException(
                    status_code=413,
                    detail="Payload too large. Maximum size is 50KB.",
                )
        except ValueError:
            pass

    require_auth = os.getenv("SYMPTOM_CHECKER_REQUIRE_AUTH", "false").lower() in ("true", "1", "yes")
    if authorization or require_auth:
        await verify_neon_jwt(authorization or "")

    api_key = os.getenv("LOVABLE_API_KEY") or os.getenv("AI_GATEWAY_API_KEY")
    if not api_key:
        raise HTTPException(status_code=500, detail="AI service is not configured")

    gateway_url = os.getenv(
        "AI_GATEWAY_URL",
        "https://ai.gateway.lovable.dev/v1/chat/completions",
    )
    ai_model = os.getenv("AI_MODEL", "google/gemini-3-flash-preview")

    user_message = (
        f"\nMy Dosha Type: {payload.doshaType}\n\n"
        f"My Symptoms:\n{payload.symptoms}\n\n"
        f"{f'Additional Context: {payload.additionalContext}' if payload.additionalContext else ''}\n\n"
        "Please provide personalized Ayurvedic recommendations based on my dosha type and symptoms.\n"
    )

    client = httpx.AsyncClient(timeout=60.0)
    try:
        req = client.build_request(
            "POST",
            gateway_url,
            headers={
                "Authorization": f"Bearer {api_key}",
                "Content-Type": "application/json",
            },
            json={
                "model": ai_model,
                "messages": [
                    {"role": "system", "content": AYURVEDIC_SYSTEM_PROMPT},
                    {"role": "user", "content": user_message},
                ],
                "stream": True,
            },
        )
        upstream = await client.send(req, stream=True)
    except Exception as exc:
        await client.aclose()
        raise HTTPException(status_code=502, detail=f"Failed to connect to AI service: {exc}")

    if upstream.status_code != 200:
        try:
            await upstream.aread()
        finally:
            await upstream.aclose()
            await client.aclose()

        if upstream.status_code == 429:
            raise HTTPException(status_code=429, detail="Rate limit exceeded. Please try again in a moment.")
        if upstream.status_code == 402:
            raise HTTPException(status_code=402, detail="AI service quota exceeded. Please try again later.")
        raise HTTPException(status_code=502, detail="Failed to get AI response")

    async def event_stream():
        try:
            async for chunk in upstream.aiter_bytes():
                if chunk:
                    yield chunk
        finally:
            await upstream.aclose()
            await client.aclose()

    return StreamingResponse(
        event_stream(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "X-Accel-Buffering": "no",
        },
    )


# ---------------------------------------------------------------------------
# Database schema verification & admin migrations
# ---------------------------------------------------------------------------


def _require_admin_auth(
    authorization: Optional[str] = Header(None),
    x_admin_secret: Optional[str] = Header(None, alias="X-Admin-Secret"),
):
    admin_secret = os.getenv("ADMIN_SECRET")
    if not admin_secret:
        raise HTTPException(
            status_code=503,
            detail="Admin secret not configured on this service",
        )
    token = None
    if x_admin_secret:
        token = x_admin_secret
    elif authorization and authorization.startswith("Bearer "):
        token = authorization[7:]

    if not token or not hmac.compare_digest(token, admin_secret):
        raise HTTPException(status_code=401, detail="Invalid or missing admin credentials")


@app.get("/db-status")
async def db_status(
    authorization: Optional[str] = Header(None),
    x_admin_secret: Optional[str] = Header(None, alias="X-Admin-Secret"),
):
    """Return the verification status of all required Neon PostgreSQL tables, columns, and functions."""
    _require_admin_auth(authorization, x_admin_secret)
    return await check_schema()


@app.post("/run-migrations")
async def trigger_migrations(
    authorization: Optional[str] = Header(None),
    x_admin_secret: Optional[str] = Header(None, alias="X-Admin-Secret"),
):
    """Execute Neon schema migrations on demand using DATABASE_URL_DIRECT / DATABASE_URL."""
    _require_admin_auth(authorization, x_admin_secret)
    result = await run_migrations()
    if not result.get("success"):
        raise HTTPException(status_code=500, detail=result.get("error", "Migration failed"))
    return result


@app.get("/")
async def root():
    return {"message": "Dosha Prediction AI API", "version": "1.0.0"}
