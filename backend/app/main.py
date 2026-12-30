from __future__ import annotations

import asyncio
import logging
from datetime import datetime
from typing import Literal
from uuid import UUID, uuid4
from zoneinfo import ZoneInfo
from fastapi import Body, Depends, FastAPI, File, Form, HTTPException, Query, Request, UploadFile, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.auth import (
    AuthenticatedUser,
    assert_owner_or_admin,
    get_optional_user,
    get_supabase_client,
    require_authenticated_user,
)
from app.config import settings
from app.image_sanitizer import MAX_CAFE_PHOTO_BYTES, sanitize_cafe_image
from app.osm_importer import import_osm_jaipur_cafes, import_zomato_csv_jaipur_cafes
from app.modules.business_assistant import run_business_assistant
from app.modules.crowd_estimation import estimate_crowd
from app.modules.nl_search import run_nl_search
from app.modules.recommendations import recommend_cafes
from app.modules.review_intelligence import analyze_reviews
from app.rate_limit import enforce_rate_limit
from app.repositories import (
    invalidate_approved_cafes_cache,
    is_cafe_approved,
    load_approved_cafes,
    load_crowd_observations,
    load_owner_cafe_snapshot,
    load_public_cafes_paginated,
    load_published_reviews,
    load_user_signal,
)
from app.schemas import (
    BusinessAssistantRequest,
    BusinessAssistantResponse,
    CrowdEstimationResponse,
    NLSearchRequest,
    NLSearchResponse,
    RecommendationRequest,
    RecommendationResponse,
    ReviewIntelligenceResponse,
)

logger = logging.getLogger("cafescape.ai")
IST = ZoneInfo("Asia/Kolkata")
WEEKDAY_KEYS = ("monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday")

app = FastAPI(
    title="CafeScape Jaipur AI Intelligence API",
    version="1.0.0",
    docs_url="/docs",
    redoc_url="/redoc",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_allowed_origins,
    allow_credentials=True,
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type"],
)


def _validate_cafe_id(cafe_id: str) -> str:
    try:
        return str(UUID(cafe_id.strip()))
    except ValueError:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid café identifier format (expected UUID).",
        )


def _derive_open_status(opening_hours: dict | None) -> tuple[str, bool]:
    """Compute openUntil and isOpenNow in IST from real opening_hours JSONB."""
    if not isinstance(opening_hours, dict):
        return ("Hours unavailable", False)
    now_ist = datetime.now(IST)
    day_cfg = opening_hours.get(WEEKDAY_KEYS[now_ist.weekday()])
    if not isinstance(day_cfg, dict):
        closes = opening_hours.get("closes")
        return (str(closes) if closes else "Hours unavailable", bool(closes))
    if day_cfg.get("closed"):
        return ("Closed today", False)
    open_s = str(day_cfg.get("open") or "").strip()
    close_s = str(day_cfg.get("close") or "").strip()
    if not open_s or not close_s:
        return ("Hours unavailable", False)
    now_hhmm = now_ist.strftime("%H:%M")
    is_open = open_s <= now_hhmm < close_s if close_s >= open_s else (now_hhmm >= open_s or now_hhmm < close_s)
    return (close_s, is_open)


@app.exception_handler(Exception)
async def unhandled_exception_handler(_request: Request, exc: Exception) -> JSONResponse:
    logger.exception("Unhandled AI API error: %s", type(exc).__name__)
    return JSONResponse(
        status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
        content={"detail": "An internal error occurred while processing your AI request."},
    )


@app.get("/health")
def health_check() -> dict:
    return {
        "status": "ok",
        "supabase_configured": settings.is_supabase_configured,
        "llm_configured": settings.is_llm_configured,
    }


@app.get("/api/v1/cafes")
def list_public_cafes(
    request: Request,
    q: str | None = Query(default=None, max_length=160),
    locality: str | None = Query(default=None, max_length=100),
    category: str | None = Query(default=None, max_length=80),
    ambience: str | None = Query(default=None, max_length=60),
    facility: str | None = Query(default=None, max_length=80),
    max_price: int | None = Query(default=None, ge=50, le=25000),
    min_rating: float | None = Query(default=None, ge=0, le=5),
    open_now: bool = Query(default=False),
    sort: Literal["recommended", "rating", "price_asc", "price_desc", "distance"] = Query(default="recommended"),
    page: int = Query(default=1, ge=1, le=500),
    page_size: int = Query(default=6, ge=1, le=200),
    user: AuthenticatedUser | None = Depends(get_optional_user),
) -> dict:
    enforce_rate_limit(request, user.id if user else None)
    sb = get_supabase_client()

    amb_low = (ambience or "").strip().lower()
    fac_val = (facility or "").strip()
    needs_secondary_filter = bool(amb_low or fac_val or open_now)

    cafes, db_total = load_public_cafes_paginated(
        sb,
        q=q,
        locality=locality,
        category=category,
        max_price=max_price,
        min_rating=min_rating,
        sort=sort,
        page=page,
        page_size=page_size,
        use_db_range=not needs_secondary_filter,
    )

    items: list[dict] = []
    for c in cafes:
        if amb_low and amb_low not in f"{c['description']} {' '.join(c.get('categories', []))}".lower():
            continue
        if fac_val and fac_val not in c.get("facilities", []):
            continue

        open_until, is_open_now = _derive_open_status(c.get("opening_hours"))
        if open_now and not is_open_now:
            continue

        items.append(
            {
                "id": c["id"],
                "slug": c["slug"],
                "name": c["name"],
                "locality": c["locality"],
                "address": c["address"],
                "description": c["description"],
                "rating": c["rating_avg"],
                "reviewCount": c["review_count"],
                "distanceKm": 0,
                "categories": c.get("categories", []),
                "facilities": c.get("facilities", []),
                "priceForTwoINR": c["price_for_two_inr"],
                "openUntil": open_until,
                "isOpenNow": is_open_now,
                "coverImage": c.get("cover_image", ""),
                "gallery": c.get("gallery", []),
                "coordinates": {
                    "lat": float(c.get("latitude", 26.9124)),
                    "lng": float(c.get("longitude", 75.7873)),
                },
                "verificationStatus": "approved",
            }
        )

    if needs_secondary_filter:
        total = len(items)
        start = (page - 1) * page_size
        page_items = items[start : start + page_size]
    else:
        total = db_total
        page_items = items

    return {
        "items": page_items,
        "total": total,
        "page": page,
        "pageSize": page_size,
        "totalPages": max(1, (total + page_size - 1) // page_size),
    }


@app.post("/api/v1/admin/cache/invalidate")
def admin_invalidate_cache(
    request: Request,
    user: AuthenticatedUser = Depends(require_authenticated_user),
) -> dict:
    if user.role != "admin":
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Administrator authorization required.")
    enforce_rate_limit(request, user.id)
    invalidate_approved_cafes_cache()
    return {"status": "ok", "cache_invalidated": True}


@app.post("/api/v1/admin/import-osm-jaipur")
def admin_import_osm_jaipur(
    request: Request,
    payload: dict | None = Body(default=None),
    user: AuthenticatedUser = Depends(require_authenticated_user),
) -> dict:
    """Admin-only one-click import of all real Jaipur cafés from OpenStreetMap Overpass API."""
    if user.role != "admin":
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Administrator authorization required.")
    enforce_rate_limit(request, user.id)
    sb = get_supabase_client()
    preloaded = payload.get("elements") if isinstance(payload, dict) else None
    result = import_osm_jaipur_cafes(sb, user.id, preloaded_elements=preloaded if isinstance(preloaded, list) else None)
    invalidate_approved_cafes_cache()
    return result


@app.post("/api/v1/admin/import-csv-jaipur")
async def admin_import_csv_jaipur(
    request: Request,
    file: UploadFile = File(...),
    cafes_only: bool = Form(default=True),
    user: AuthenticatedUser = Depends(require_authenticated_user),
) -> dict:
    """Admin-only import/enrichment of Jaipur cafés from a Zomato-style CSV file."""
    if user.role != "admin":
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Administrator authorization required.")
    enforce_rate_limit(request, user.id)
    raw_bytes = await file.read(5 * 1024 * 1024 + 1)
    if len(raw_bytes) > 5 * 1024 * 1024:
        raise HTTPException(status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE, detail="CSV file must be <= 5 MB.")
    try:
        csv_text = raw_bytes.decode("utf-8-sig")
    except UnicodeDecodeError:
        csv_text = raw_bytes.decode("latin-1")
    sb = get_supabase_client()
    result = import_zomato_csv_jaipur_cafes(sb, user.id, csv_text, cafes_only=cafes_only)
    invalidate_approved_cafes_cache()
    return result


@app.post("/api/v1/owner/photos/upload")
def owner_upload_sanitized_photo(
    request: Request,
    cafe_id: str = Form(...),
    caption: str = Form(default=""),
    photo_group: Literal["Interior", "Courtyard", "Coffee Bar", "Menu", "Rooftop", "Exterior"] = Form(default="Interior"),
    is_cover: bool = Form(default=False),
    file: UploadFile = File(...),
    user: AuthenticatedUser = Depends(require_authenticated_user),
) -> dict:
    """
    Server-side image upload endpoint:
    - Enforces owner/admin authorization for `cafe_id`.
    - Validates actual image structure with Pillow (ignores spoofed Content-Type/extension).
    - Strips all EXIF/GPS metadata and re-encodes before storing in Supabase Storage.
    """
    enforce_rate_limit(request, user.id)
    clean_cafe_id = _validate_cafe_id(cafe_id)
    sb = get_supabase_client()
    assert_owner_or_admin(clean_cafe_id, user, sb)

    raw_bytes = file.file.read(MAX_CAFE_PHOTO_BYTES + 1)
    clean_bytes, ext, canonical_mime = sanitize_cafe_image(raw_bytes)
    storage_path = f"{clean_cafe_id}/{uuid4()}.{ext}"

    sb.storage.from_("cafe-photos").upload(
        storage_path,
        clean_bytes,
        {"content-type": canonical_mime, "upsert": "false"},
    )
    public_url = sb.storage.from_("cafe-photos").get_public_url(storage_path)

    try:
        insert_res = (
            sb.table("cafe_photos")
            .insert(
                {
                    "cafe_id": clean_cafe_id,
                    "storage_path": storage_path,
                    "public_url": public_url,
                    "caption": caption.strip()[:140],
                    "photo_group": photo_group,
                    "is_cover": False,
                    "uploaded_by": user.id,
                }
            )
            .execute()
        )
        row = (insert_res.data or [None])[0]
        if not row:
            raise RuntimeError("No row returned from cafe_photos insert.")

        if is_cover:
            sb.table("cafe_photos").update({"is_cover": False}).eq("cafe_id", clean_cafe_id).eq("is_cover", True).execute()
            sb.table("cafe_photos").update({"is_cover": True}).eq("id", row["id"]).eq("cafe_id", clean_cafe_id).execute()
            row["is_cover"] = True

        invalidate_approved_cafes_cache()
        return row
    except Exception:
        sb.storage.from_("cafe-photos").remove([storage_path])
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Failed to save photo metadata.",
        )


# ---------------------------------------------------------------------------
# Module 1: Natural Language Search (sync def runs in worker threadpool)
# ---------------------------------------------------------------------------
@app.post("/api/v1/ai/finder", response_model=NLSearchResponse)
def ai_natural_language_search(
    payload: NLSearchRequest,
    request: Request,
    user: AuthenticatedUser | None = Depends(get_optional_user),
) -> NLSearchResponse:
    enforce_rate_limit(request, user.id if user else None)
    sb = get_supabase_client()
    cafes = load_approved_cafes(sb)
    return run_nl_search(payload.prompt, cafes)


# ---------------------------------------------------------------------------
# Module 2: Hybrid Explainable Recommendation Engine
# ---------------------------------------------------------------------------
@app.post("/api/v1/ai/recommendations", response_model=RecommendationResponse)
def ai_recommendations(
    payload: RecommendationRequest,
    request: Request,
    user: AuthenticatedUser | None = Depends(get_optional_user),
) -> RecommendationResponse:
    enforce_rate_limit(request, user.id if user else None)
    sb = get_supabase_client()
    cafes = load_approved_cafes(sb)

    pref_localities = list(payload.preferred_localities)
    pref_categories = list(payload.preferred_categories)
    max_budget = payload.max_budget_inr
    favourite_ids: list[str] = []
    recent_queries: list[str] = []

    if user is not None:
        signal = load_user_signal(sb, user.id)
        if not pref_localities:
            pref_localities = signal["preferred_localities"]
        if not pref_categories:
            pref_categories = signal["preferred_vibes"]
        if max_budget is None:
            max_budget = signal["max_budget_inr"]
        favourite_ids = signal["favourite_ids"]
        recent_queries = signal["recent_queries"]

    return recommend_cafes(
        cafes,
        preferred_localities=pref_localities,
        preferred_categories=pref_categories,
        max_budget_inr=max_budget,
        favourite_ids=favourite_ids,
        recent_queries=recent_queries,
        limit=payload.limit,
    )


# ---------------------------------------------------------------------------
# Module 3: Anonymized Review Intelligence (approved cafés only)
# ---------------------------------------------------------------------------
@app.get("/api/v1/ai/reviews/{cafe_id}", response_model=ReviewIntelligenceResponse)
def ai_review_intelligence(
    cafe_id: str,
    request: Request,
    user: AuthenticatedUser | None = Depends(get_optional_user),
) -> ReviewIntelligenceResponse:
    enforce_rate_limit(request, user.id if user else None)
    clean_id = _validate_cafe_id(cafe_id)
    sb = get_supabase_client()
    if not is_cafe_approved(sb, clean_id):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Approved café not found.")
    reviews = load_published_reviews(sb, clean_id)
    return analyze_reviews(clean_id, reviews)


# ---------------------------------------------------------------------------
# Module 4: Owner-Authorized AI Business Assistant
# ---------------------------------------------------------------------------
@app.post("/api/v1/owner/ai-insights", response_model=BusinessAssistantResponse)
async def owner_ai_business_assistant(
    payload: BusinessAssistantRequest,
    request: Request,
    user: AuthenticatedUser = Depends(require_authenticated_user),
) -> BusinessAssistantResponse:
    enforce_rate_limit(request, user.id)
    clean_id = _validate_cafe_id(payload.cafe_id)
    sb = get_supabase_client()
    cafe = await asyncio.to_thread(assert_owner_or_admin, clean_id, user, sb)
    snapshot = await asyncio.to_thread(load_owner_cafe_snapshot, sb, clean_id)
    return await run_business_assistant(cafe, snapshot, prompt=payload.prompt)


# ---------------------------------------------------------------------------
# Module 5: Historical Crowd Estimation (approved cafés only, NEVER live)
# ---------------------------------------------------------------------------
@app.get("/api/v1/ai/crowd/{cafe_id}", response_model=CrowdEstimationResponse)
def ai_crowd_estimation(
    cafe_id: str,
    request: Request,
    day_of_week: int = Query(..., ge=0, le=6, description="0=Monday .. 6=Sunday"),
    hour: int = Query(..., ge=0, le=23, description="Hour of day in 24h IST format (0-23)"),
    user: AuthenticatedUser | None = Depends(get_optional_user),
) -> CrowdEstimationResponse:
    enforce_rate_limit(request, user.id if user else None)
    clean_id = _validate_cafe_id(cafe_id)
    sb = get_supabase_client()
    if not is_cafe_approved(sb, clean_id):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Approved café not found.")
    observations = load_crowd_observations(sb, clean_id)
    return estimate_crowd(
        cafe_id=clean_id,
        observations=observations,
        target_day_of_week=day_of_week,
        target_hour=hour,
    )
