from __future__ import annotations

import asyncio
from datetime import datetime, timedelta, timezone
import pytest
from fastapi import HTTPException

from app.modules.business_assistant import run_business_assistant
from app.modules.crowd_estimation import estimate_crowd
from app.modules.nl_search import extract_search_filters, run_nl_search
from app.modules.recommendations import recommend_cafes
from app.modules.review_intelligence import analyze_reviews, classify_review_sentiment
from app.rate_limit import SlidingWindowRateLimiter


SAMPLE_CAFES = [
    {
        "id": "cafe-1",
        "slug": "vaishali-quiet-brew",
        "name": "Vaishali Quiet Brew",
        "locality": "Vaishali Nagar",
        "address": "14 Amrapali Circle, Vaishali Nagar, Jaipur",
        "description": "Quiet minimalist reading café with reliable high-speed Wi-Fi and sunlit seating.",
        "price_for_two_inr": 280,
        "rating_avg": 4.7,
        "review_count": 32,
        "categories": ["Quiet Spaces", "Work Friendly"],
        "facilities": ["High-speed Wi-Fi", "Power outlets", "Air conditioned"],
    },
    {
        "id": "cafe-2",
        "slug": "c-scheme-courtyard",
        "name": "C-Scheme Courtyard",
        "locality": "C-Scheme",
        "address": "22 Prithviraj Road, C-Scheme, Jaipur",
        "description": "Leafy heritage courtyard café known for specialty pour-overs and rooftop sunsets.",
        "price_for_two_inr": 850,
        "rating_avg": 4.8,
        "review_count": 88,
        "categories": ["Rooftop Cafés", "Date Night"],
        "facilities": ["Outdoor seating", "Parking", "Vegan options"],
    },
    {
        "id": "cafe-3",
        "slug": "bani-park-study-loft",
        "name": "Bani Park Study Loft",
        "locality": "Bani Park",
        "address": "8 Kabir Marg, Bani Park, Jaipur",
        "description": "Calm study loft with silent zone, fast Wi-Fi, and affordable espresso.",
        "price_for_two_inr": 320,
        "rating_avg": 4.4,
        "review_count": 19,
        "categories": ["Study Spots", "Quiet Spaces"],
        "facilities": ["High-speed Wi-Fi", "Silent zone", "Power outlets"],
    },
]


# ---------------------------------------------------------------------------
# Module 1: Natural Language Search
# ---------------------------------------------------------------------------
def test_nl_search_extracts_location_budget_ambience_facility():
    filters = extract_search_filters("Find a quiet café in Vaishali Nagar under ₹300 with Wi-Fi.")
    assert filters.location == "Vaishali Nagar"
    assert filters.max_price_inr == 300
    assert "quiet" in filters.ambience
    assert "High-speed Wi-Fi" in filters.facilities
    assert filters.category == "Quiet Spaces"


def test_nl_search_extracts_between_budget_and_swaps_bounds():
    filters = extract_search_filters("Study spot between 600 and 200 in C-Scheme with power outlets")
    assert filters.location == "C-Scheme"
    assert filters.min_price_inr == 200
    assert filters.max_price_inr == 600
    assert filters.purpose == "study"
    assert "Power outlets" in filters.facilities


def test_nl_search_filters_real_cafe_records():
    result = run_nl_search("Find a quiet café in Vaishali Nagar under ₹300 with Wi-Fi.", SAMPLE_CAFES)
    assert result.match_count == 1
    assert result.cafes[0].id == "cafe-1"
    assert result.mode == "deterministic_fallback"


def test_nl_search_returns_empty_without_inventing_matches():
    result = run_nl_search("Find a rooftop café in Johari Bazaar under ₹200", SAMPLE_CAFES)
    assert result.match_count == 0
    assert result.cafes == []
    assert "No approved cafés" in result.summary


# ---------------------------------------------------------------------------
# Module 2: Recommendation Engine
# ---------------------------------------------------------------------------
def test_recommendations_rank_and_explain_reasons():
    resp = recommend_cafes(
        SAMPLE_CAFES,
        preferred_localities=["Vaishali Nagar"],
        preferred_categories=["Work Friendly"],
        max_budget_inr=400,
        favourite_ids=["cafe-3"],
        recent_queries=["quiet wifi laptop"],
        limit=2,
    )
    assert len(resp.recommendations) == 2
    top = resp.recommendations[0]
    assert top.cafe.id == "cafe-1"
    assert 0.0 <= top.score <= 1.0
    assert any("Vaishali Nagar" in r for r in top.reasons)
    assert any("budget" in r.lower() for r in top.reasons)
    assert any("Work Friendly" in r for r in top.reasons)


def test_recommendations_handles_empty_catalog():
    resp = recommend_cafes([], limit=5)
    assert resp.recommendations == []


# ---------------------------------------------------------------------------
# Module 3: Review Intelligence
# ---------------------------------------------------------------------------
def test_review_sentiment_handles_negation():
    assert classify_review_sentiment("The café was not quiet and very slow.", rating=2) == "negative"
    assert classify_review_sentiment("Amazing sunlit courtyard and friendly barista!", rating=5) == "positive"


def test_review_intelligence_empty_reviews_no_fabrication():
    resp = analyze_reviews("cafe-empty", [])
    assert resp.status == "no_reviews"
    assert resp.total_reviews_analyzed == 0
    assert resp.sentiment_counts.positive == 0
    assert resp.positive_themes == []
    assert resp.common_complaints == []


def test_review_intelligence_extracts_themes_complaints_and_facilities():
    reviews = [
        {"rating": 5, "comment": "Quiet atmosphere, reliable wifi, and friendly staff."},
        {"rating": 5, "comment": "Great pour-over coffee and clean seating with charging plugs."},
        {"rating": 2, "comment": "Too loud on Sunday evening and slow wifi with no parking."},
    ]
    resp = analyze_reviews("cafe-1", reviews)
    assert resp.status == "ready"
    assert resp.total_reviews_analyzed == 3
    assert resp.sentiment_counts.positive == 2
    assert resp.sentiment_counts.negative == 1
    assert len(resp.positive_themes) > 0
    assert any("Noise" in c or "Parking" in c or "Wi-Fi" in c for c in resp.common_complaints)
    fac_names = {f.facility for f in resp.facility_feedback}
    assert "Wi-Fi" in fac_names
    assert "Parking" in fac_names


# ---------------------------------------------------------------------------
# Module 4: AI Business Assistant
# ---------------------------------------------------------------------------
def test_business_assistant_answers_appreciation_question_without_pii():
    cafe = {
        "id": "cafe-1",
        "name": "Vaishali Quiet Brew",
        "locality": "Vaishali Nagar",
        "verification_status": "approved",
        "rating_avg": 4.7,
        "review_count": 2,
    }
    snapshot = {
        "profile_views": 120,
        "map_clicks": 24,
        "favourites_count": 15,
        "redemptions_count": 4,
        "menu_count": 0,
        "photo_count": 2,
        "has_cover_photo": False,
        "active_offers_count": 0,
        "unanswered_reviews": 1,
        "reviews": [
            {"rating": 5, "comment": "Peaceful reading room and fast wifi."},
            {"rating": 4, "comment": "Friendly baristas and balanced espresso."},
        ],
    }
    resp = asyncio.run(
        run_business_assistant(cafe, snapshot, prompt="What are customers appreciating most about my café?")
    )
    assert resp.cafe_id == "cafe-1"
    assert "published review" in resp.answer.lower()
    insight_ids = {i.id for i in resp.insights}
    assert {"unanswered-reviews", "gallery-gap", "menu-empty", "offers-none"}.issubset(insight_ids)


# ---------------------------------------------------------------------------
# Module 5: Historical Crowd Estimation
# ---------------------------------------------------------------------------
def test_crowd_estimation_refuses_when_insufficient_observations():
    now = datetime.now(timezone.utc)
    few_obs = [
        {"crowd_level": "quiet", "noise_level": "low", "observed_at": (now - timedelta(hours=i)).isoformat()}
        for i in range(4)
    ]
    resp = estimate_crowd("cafe-1", few_obs, target_day_of_week=2, target_hour=10, min_observations=10)
    assert resp.status == "insufficient_data"
    assert resp.is_estimate is True
    assert resp.estimated_crowd_level is None
    assert "Insufficient historical data" in resp.disclaimer


def test_crowd_estimation_predicts_with_sufficient_observations():
    # 03:30 UTC == 09:00 IST (Monday morning in Jaipur)
    base = datetime(2026, 3, 2, 3, 30, tzinfo=timezone.utc)
    obs = []
    for week in range(4):
        obs.append({
            "crowd_level": "quiet",
            "noise_level": "low",
            "observed_at": (base + timedelta(days=week * 7, hours=0)).isoformat(),
        })
        obs.append({
            "crowd_level": "busy",
            "noise_level": "loud",
            "observed_at": (base + timedelta(days=week * 7 + 5, hours=10)).isoformat(),
        })
        obs.append({
            "crowd_level": "moderate",
            "noise_level": "conversational",
            "observed_at": (base + timedelta(days=week * 7 + 2, hours=6)).isoformat(),
        })
    resp = estimate_crowd("cafe-1", obs, target_day_of_week=0, target_hour=9, min_observations=10)
    assert resp.status == "estimated"
    assert resp.is_estimate is True
    assert resp.estimated_crowd_level == "quiet"
    assert resp.confidence is not None and 0.0 <= resp.confidence <= 1.0
    assert "NOT a live crowd measurement" in resp.disclaimer


def test_nl_search_avoids_substring_false_positives():
    filters = extract_search_filters("cafe with sourdough bread and updated menu for booking")
    assert filters.purpose is None


def test_review_intelligence_avoids_substring_false_positives():
    reviews = [
        {"rating": 5, "comment": "Peaceful place with space to relax and no wait time!"},
    ]
    resp = analyze_reviews("cafe-sub", reviews)
    assert resp.common_complaints == []
    fac_names = {f.facility for f in resp.facility_feedback}
    assert "Air conditioning" not in fac_names


def test_business_assistant_rejects_hallucinated_numbers():
    from app.modules.business_assistant import _numbers_grounded_in_context
    ctx = {"cafe_name": "Roastery 18", "rating_avg": 4.7, "review_count": 12, "profile_views": 120}
    assert _numbers_grounded_in_context("Roastery 18 has 120 profile views and 12 reviews.", ctx) is True
    assert _numbers_grounded_in_context("Roastery 18 monthly revenue is ₹99,000.", ctx) is False


def test_nl_search_uses_canonical_category_names():
    assert extract_search_filters("Quiet study spot in Bani Park").category == "Study Friendly"
    assert extract_search_filters("Great photo spot in C-Scheme").category == "Aesthetic Cafés"


def test_rate_limiter_evicts_when_max_keys_exceeded():
    limiter = SlidingWindowRateLimiter(max_requests=5, window_seconds=60, max_keys=3)
    limiter.check("ip:1")
    limiter.check("ip:2")
    limiter.check("ip:3")
    limiter.check("ip:4")
    assert len(limiter._buckets) <= 3


def test_image_sanitizer_strips_exif_and_rejects_spoofed_files():
    from io import BytesIO
    from PIL import Image
    from app.image_sanitizer import sanitize_cafe_image

    # Create a real JPEG with EXIF bytes
    buf = BytesIO()
    img = Image.new("RGB", (16, 16), color=(120, 80, 60))
    exif = Image.Exif()
    exif[0x010E] = "Secret GPS / Camera Info"
    img.save(buf, format="JPEG", exif=exif)

    clean_bytes, ext, mime = sanitize_cafe_image(buf.getvalue())
    assert ext == "jpg"
    assert mime == "image/jpeg"
    with Image.open(BytesIO(clean_bytes)) as clean_img:
        assert len(clean_img.getexif()) == 0

    # Spoofed text masquerading as an image must be rejected
    with pytest.raises(HTTPException) as exc:
        sanitize_cafe_image(b"<html><script>alert(1)</script></html>")
    assert exc.value.status_code == 400


# ---------------------------------------------------------------------------
# Security: Sliding Window Rate Limiter
# ---------------------------------------------------------------------------
def test_rate_limiter_enforces_429():
    limiter = SlidingWindowRateLimiter(max_requests=2, window_seconds=60)
    limiter.check("ip:127.0.0.1")
    limiter.check("ip:127.0.0.1")
    with pytest.raises(HTTPException) as exc:
        limiter.check("ip:127.0.0.1")
    assert exc.value.status_code == 429
    assert "Retry-After" in (exc.value.headers or {})
