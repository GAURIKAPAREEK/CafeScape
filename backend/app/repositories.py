from __future__ import annotations

import threading
import time
from supabase import Client

_CAFES_CACHE_TTL_S = 15.0
_CAFES_CACHE_MAX_ROWS = 500
_cafes_cache: tuple[float, list[dict]] | None = None
_cafes_cache_lock = threading.Lock()


def invalidate_approved_cafes_cache() -> None:
    """Clear the in-memory AI catalog cache (e.g. after admin approval or suspension)."""
    global _cafes_cache
    with _cafes_cache_lock:
        _cafes_cache = None


def is_cafe_approved(sb: Client, cafe_id: str) -> bool:
    """Verify a café exists and is publicly approved before exposing service-role data."""
    res = (
        sb.table("cafes")
        .select("verification_status")
        .eq("id", cafe_id)
        .maybe_single()
        .execute()
    )
    return bool(res.data and res.data.get("verification_status") == "approved")


def _chunked(values: list[str], size: int = 100) -> list[list[str]]:
    return [values[i : i + size] for i in range(0, len(values), size)]


def load_approved_cafes(sb: Client, *, force_refresh: bool = False) -> list[dict]:
    """
    Load approved Jaipur cafés with a short 15s TTL cache for AI search/recommendations.
    LIMITATION: Capped at _CAFES_CACHE_MAX_ROWS (500) rows ordered by rating_avg DESC;
    beyond 500 approved cafés, migrate AI retrieval to pgvector/DB-side filtering.
    """
    global _cafes_cache
    now = time.monotonic()
    if not force_refresh:
        with _cafes_cache_lock:
            if _cafes_cache is not None and _cafes_cache[0] > now:
                return _cafes_cache[1]

    cafes_res = (
        sb.table("cafes")
        .select("id, slug, name, locality, address, description, latitude, longitude, price_for_two_inr, rating_avg, review_count, categories, opening_hours")
        .eq("verification_status", "approved")
        .order("rating_avg", desc=True)
        .limit(_CAFES_CACHE_MAX_ROWS)
        .execute()
    )
    cafes = cafes_res.data or []
    if not cafes:
        with _cafes_cache_lock:
            _cafes_cache = (now + _CAFES_CACHE_TTL_S, [])
        return []

    cafe_ids = [str(c["id"]) for c in cafes]
    fac_map: dict[str, list[str]] = {}
    cover_map: dict[str, str] = {}
    gallery_map: dict[str, list[str]] = {}

    for batch in _chunked(cafe_ids, 100):
        facs_res = (
            sb.table("cafe_facilities")
            .select("cafe_id, label, is_available")
            .in_("cafe_id", batch)
            .eq("is_available", True)
            .execute()
        )
        for row in facs_res.data or []:
            fac_map.setdefault(str(row["cafe_id"]), []).append(str(row["label"]))

        photos_res = (
            sb.table("cafe_photos")
            .select("cafe_id, public_url, is_cover, sort_order")
            .in_("cafe_id", batch)
            .order("sort_order")
            .execute()
        )
        for row in photos_res.data or []:
            cid = str(row["cafe_id"])
            url = str(row["public_url"])
            gallery_map.setdefault(cid, []).append(url)
            if row.get("is_cover") or cid not in cover_map:
                cover_map[cid] = url

    enriched: list[dict] = []
    for c in cafes:
        cid = str(c["id"])
        gallery = gallery_map.get(cid, [])
        cover = cover_map.get(cid, gallery[0] if gallery else "")
        enriched.append(
            {
                "id": cid,
                "slug": str(c["slug"]),
                "name": str(c["name"]),
                "locality": str(c["locality"]),
                "address": str(c["address"]),
                "description": str(c.get("description") or ""),
                "latitude": float(c["latitude"]) if c.get("latitude") is not None else 26.9124,
                "longitude": float(c["longitude"]) if c.get("longitude") is not None else 75.7873,
                "price_for_two_inr": int(c["price_for_two_inr"]),
                "rating_avg": float(c.get("rating_avg") or 0.0),
                "review_count": int(c.get("review_count") or 0),
                "categories": list(c.get("categories") or []),
                "facilities": fac_map.get(cid, []),
                "opening_hours": c.get("opening_hours") or {},
                "cover_image": cover,
                "gallery": gallery,
            }
        )
    with _cafes_cache_lock:
        _cafes_cache = (now + _CAFES_CACHE_TTL_S, enriched)
    return enriched


def load_public_cafes_paginated(
    sb: Client,
    *,
    q: str | None = None,
    locality: str | None = None,
    category: str | None = None,
    max_price: int | None = None,
    min_rating: float | None = None,
    sort: str = "recommended",
    page: int = 1,
    page_size: int = 6,
    use_db_range: bool = True,
) -> tuple[list[dict], int]:
    """
    Query approved cafés directly from PostgreSQL with DB-level filtering, sorting,
    and range pagination (never serves stale cached suspended cafés).
    """
    query = (
        sb.table("cafes")
        .select(
            "id, slug, name, locality, address, description, latitude, longitude, "
            "price_for_two_inr, rating_avg, review_count, categories, opening_hours",
            count="exact",
        )
        .eq("verification_status", "approved")
    )

    import re
    clean_q = re.sub(r"[%_,().\"\\]", "", (q or "").strip())
    if clean_q:
        query = query.or_(
            f"name.ilike.%{clean_q}%,locality.ilike.%{clean_q}%,description.ilike.%{clean_q}%"
        )

    clean_loc = (locality or "").strip().replace("%", "").replace("_", "")
    if clean_loc:
        query = query.ilike("locality", f"%{clean_loc}%")

    clean_cat = (category or "").strip()
    if clean_cat:
        query = query.contains("categories", [clean_cat])

    if max_price is not None:
        query = query.lte("price_for_two_inr", max_price)
    if min_rating is not None:
        query = query.gte("rating_avg", min_rating)

    if sort == "price_asc":
        query = query.order("price_for_two_inr", desc=False)
    elif sort == "price_desc":
        query = query.order("price_for_two_inr", desc=True)
    else:
        query = query.order("rating_avg", desc=True)

    if use_db_range:
        start = (page - 1) * page_size
        end = start + page_size - 1
        res = query.range(start, end).execute()
    else:
        res = query.limit(_CAFES_CACHE_MAX_ROWS).execute()

    cafes = res.data or []
    if not cafes:
        return [], int(res.count or 0)

    cafe_ids = [str(c["id"]) for c in cafes]
    fac_map: dict[str, list[str]] = {}
    cover_map: dict[str, str] = {}
    gallery_map: dict[str, list[str]] = {}

    for batch in _chunked(cafe_ids, 100):
        facs_res = (
            sb.table("cafe_facilities")
            .select("cafe_id, label, is_available")
            .in_("cafe_id", batch)
            .eq("is_available", True)
            .execute()
        )
        for row in facs_res.data or []:
            fac_map.setdefault(str(row["cafe_id"]), []).append(str(row["label"]))

        photos_res = (
            sb.table("cafe_photos")
            .select("cafe_id, public_url, is_cover, sort_order")
            .in_("cafe_id", batch)
            .order("sort_order")
            .execute()
        )
        for row in photos_res.data or []:
            cid = str(row["cafe_id"])
            url = str(row["public_url"])
            gallery_map.setdefault(cid, []).append(url)
            if row.get("is_cover") or cid not in cover_map:
                cover_map[cid] = url

    enriched: list[dict] = []
    for c in cafes:
        cid = str(c["id"])
        gallery = gallery_map.get(cid, [])
        cover = cover_map.get(cid, gallery[0] if gallery else "")
        enriched.append(
            {
                "id": cid,
                "slug": str(c["slug"]),
                "name": str(c["name"]),
                "locality": str(c["locality"]),
                "address": str(c["address"]),
                "description": str(c.get("description") or ""),
                "latitude": float(c["latitude"]) if c.get("latitude") is not None else 26.9124,
                "longitude": float(c["longitude"]) if c.get("longitude") is not None else 75.7873,
                "price_for_two_inr": int(c["price_for_two_inr"]),
                "rating_avg": float(c.get("rating_avg") or 0.0),
                "review_count": int(c.get("review_count") or 0),
                "categories": list(c.get("categories") or []),
                "facilities": fac_map.get(cid, []),
                "opening_hours": c.get("opening_hours") or {},
                "cover_image": cover,
                "gallery": gallery,
            }
        )
    return enriched, int(res.count if res.count is not None else len(enriched))


def load_published_reviews(sb: Client, cafe_id: str) -> list[dict]:
    """Load anonymized published review texts and ratings (NO author email or user ID)."""
    res = (
        sb.table("reviews")
        .select("rating, comment, created_at")
        .eq("cafe_id", cafe_id)
        .eq("status", "published")
        .order("created_at", desc=True)
        .limit(500)
        .execute()
    )
    return res.data or []


def load_crowd_observations(sb: Client, cafe_id: str) -> list[dict]:
    """Load timestamped crowd/noise observations for historical estimation."""
    res = (
        sb.table("crowd_observations")
        .select("crowd_level, noise_level, observed_at")
        .eq("cafe_id", cafe_id)
        .order("observed_at", desc=True)
        .limit(1000)
        .execute()
    )
    return res.data or []


def load_user_signal(sb: Client, user_id: str) -> dict:
    """Load user preferences, favourite café IDs, and recent search queries."""
    pref_res = sb.table("user_preferences").select("*").eq("user_id", user_id).maybe_single().execute()
    fav_res = sb.table("favourites").select("cafe_id").eq("user_id", user_id).execute()
    hist_res = (
        sb.table("search_history")
        .select("query_text, filters_json")
        .eq("user_id", user_id)
        .order("created_at", desc=True)
        .limit(20)
        .execute()
    )
    pref = pref_res.data or {}
    return {
        "preferred_localities": list(pref.get("preferred_localities") or []),
        "preferred_vibes": list(pref.get("preferred_vibes") or []),
        "max_budget_inr": int(pref["max_budget_inr"]) if pref.get("max_budget_inr") else None,
        "favourite_ids": [str(r["cafe_id"]) for r in (fav_res.data or [])],
        "recent_queries": [str(r.get("query_text") or "") for r in (hist_res.data or [])],
    }


def load_owner_cafe_snapshot(sb: Client, cafe_id: str) -> dict:
    """Load aggregate business metrics and anonymized reviews strictly for an authorized owner's café."""
    analytics_res = (
        sb.table("cafe_analytics")
        .select("profile_views, favourites_added, map_clicks, offer_clicks, search_hits")
        .eq("cafe_id", cafe_id)
        .limit(90)
        .execute()
    )
    favs_res = sb.table("favourites").select("cafe_id", count="exact").eq("cafe_id", cafe_id).execute()
    menus_res = sb.table("cafe_menus").select("id", count="exact").eq("cafe_id", cafe_id).execute()
    cats_res = sb.table("menu_categories").select("id", count="exact").eq("cafe_id", cafe_id).execute()
    photos_res = sb.table("cafe_photos").select("is_cover").eq("cafe_id", cafe_id).execute()
    offers_res = sb.table("offers").select("status").eq("cafe_id", cafe_id).execute()
    redemptions_res = (
        sb.table("offer_redemptions")
        .select("id", count="exact")
        .eq("cafe_id", cafe_id)
        .eq("status", "redeemed")
        .execute()
    )
    unanswered_res = (
        sb.table("reviews")
        .select("id")
        .eq("cafe_id", cafe_id)
        .eq("status", "published")
        .execute()
    )
    replied_res = sb.table("review_responses").select("review_id").eq("cafe_id", cafe_id).execute()
    replied_ids = {str(r["review_id"]) for r in (replied_res.data or [])}
    unanswered_count = sum(1 for r in (unanswered_res.data or []) if str(r["id"]) not in replied_ids)

    rows = analytics_res.data or []
    return {
        "profile_views": sum(int(r.get("profile_views") or 0) for r in rows),
        "map_clicks": sum(int(r.get("map_clicks") or 0) for r in rows),
        "offer_clicks": sum(int(r.get("offer_clicks") or 0) for r in rows),
        "search_hits": sum(int(r.get("search_hits") or 0) for r in rows),
        "favourites_count": int(favs_res.count or 0),
        "menu_count": int(menus_res.count or 0),
        "category_count": int(cats_res.count or 0),
        "photo_count": len(photos_res.data or []),
        "has_cover_photo": any(bool(p.get("is_cover")) for p in (photos_res.data or [])),
        "active_offers_count": sum(1 for o in (offers_res.data or []) if o.get("status") == "active"),
        "redemptions_count": int(redemptions_res.count or 0),
        "unanswered_reviews": unanswered_count,
        "reviews": load_published_reviews(sb, cafe_id),
    }
