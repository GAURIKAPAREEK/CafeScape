from __future__ import annotations

import re

from app.schemas import CafeCardPayload, ExtractedSearchFilters, NLSearchResponse

JAIPUR_LOCALITIES = [
    "C-Scheme",
    "Vaishali Nagar",
    "Malviya Nagar",
    "Bani Park",
    "Johari Bazaar",
    "Raja Park",
    "Mansarovar",
    "Tonk Road",
    "MI Road",
    "Civil Lines",
    "Shyam Nagar",
    "Jagatpura",
]

AMBIENCE_KEYWORDS: dict[str, list[str]] = {
    "quiet": ["quiet", "peaceful", "calm", "silent", "noise-free"],
    "courtyard": ["courtyard", "garden", "patio", "veranda", "trees"],
    "rooftop": ["rooftop", "terrace", "sunset", "skyline", "view"],
    "sunlit": ["sunlit", "sunny", "natural light", "bright"],
    "heritage": ["heritage", "haveli", "vintage", "old jaipur", "historic"],
    "acoustic": ["acoustic", "live music", "vinyl", "indie"],
    "cozy": ["cozy", "cosy", "intimate", "warm"],
}

FACILITY_KEYWORDS: dict[str, list[str]] = {
    "High-speed Wi-Fi": ["wi-fi", "wifi", "internet", "broadband"],
    "Power outlets": ["power outlet", "charging", "plug", "socket", "outlets"],
    "Parking": ["parking", "valet"],
    "Air conditioned": ["ac ", "air conditioned", "air-conditioned", "indoor"],
    "Vegan options": ["vegan", "plant-based", "oat milk", "almond milk"],
    "Silent zone": ["silent zone", "silent", "no calls"],
    "Outdoor seating": ["outdoor", "outside", "courtyard", "patio"],
    "Pet friendly": ["pet friendly", "pet-friendly", "dog", "pets"],
}

PURPOSE_MAP: dict[str, tuple[str, str | None]] = {
    "work": ("remote_work", "Work Friendly"),
    "laptop": ("remote_work", "Work Friendly"),
    "study": ("study", "Study Friendly"),
    "exam": ("study", "Study Friendly"),
    "read": ("reading", "Quiet Spaces"),
    "book": ("reading", "Quiet Spaces"),
    "date": ("date", "Date Night"),
    "romantic": ("date", "Date Night"),
    "photo": ("photography", "Aesthetic Cafés"),
    "meeting": ("meeting", "Work Friendly"),
    "group": ("hangout", None),
    "friends": ("hangout", None),
}


def _contains_word(text: str, term: str) -> bool:
    return bool(re.search(rf"\b{re.escape(term.strip())}\b", text))


def extract_search_filters(prompt: str) -> ExtractedSearchFilters:
    """
    Deterministic NLP parser extracting Jaipur locality, budget bounds,
    ambience, facilities, purpose, and category from a natural-language query.
    """
    raw = prompt.strip()
    lower = f" {raw.lower()} "

    # 1. Location extraction
    location: str | None = None
    for loc in JAIPUR_LOCALITIES:
        if _contains_word(lower, loc.lower()):
            location = loc
            break

    # 2. Budget extraction (supports "under ₹300", "below 500", "between 200 and 600", "cheap/budget")
    max_price: int | None = None
    min_price: int | None = None

    between_match = re.search(
        r"between\s*(?:₹|rs\.?|inr)?\s*(\d{2,5})\s*(?:and|to|-)\s*(?:₹|rs\.?|inr)?\s*(\d{2,5})",
        lower,
    )
    if between_match:
        low_v, high_v = int(between_match.group(1)), int(between_match.group(2))
        if low_v > high_v:
            low_v, high_v = high_v, low_v
        min_price = max(0, min(low_v, 25000))
        max_price = max(50, min(high_v, 25000))
    else:
        under_match = re.search(
            r"(?:under|below|less\s+than|max|up\s*to|within)\s*(?:₹|rs\.?|inr)?\s*(\d{2,5})",
            lower,
        )
        if under_match:
            val = int(under_match.group(1))
            max_price = max(50, min(val, 25000))
        elif any(_contains_word(lower, t) for t in ("budget", "cheap", "affordable")):
            max_price = 450

    # 3. Ambience extraction
    ambience: list[str] = []
    for key, terms in AMBIENCE_KEYWORDS.items():
        if any(_contains_word(lower, t) for t in terms):
            ambience.append(key)

    # 4. Facilities extraction
    facilities: list[str] = []
    for label, terms in FACILITY_KEYWORDS.items():
        if any(_contains_word(lower, t) for t in terms):
            facilities.append(label)

    # 5. Purpose & category inference
    purpose: str | None = None
    category: str | None = None
    for kw, (purp, cat) in PURPOSE_MAP.items():
        if _contains_word(lower, kw):
            purpose = purp
            if cat:
                category = cat
            break

    if not category and "rooftop" in ambience:
        category = "Rooftop Cafés"
    elif not category and "quiet" in ambience:
        category = "Quiet Spaces"

    return ExtractedSearchFilters(
        location=location,
        max_price_inr=max_price,
        min_price_inr=min_price,
        ambience=ambience,
        facilities=facilities,
        purpose=purpose,
        category=category,
    )


def filter_cafes_by_extracted(
    cafes: list[dict],
    filters: ExtractedSearchFilters,
) -> list[CafeCardPayload]:
    """Filter real approved café records using strictly validated extracted filters."""
    scored: list[tuple[float, dict]] = []
    for c in cafes:
        if filters.location and c["locality"].lower() != filters.location.lower():
            continue
        if filters.max_price_inr is not None and c["price_for_two_inr"] > filters.max_price_inr:
            continue
        if filters.min_price_inr is not None and c["price_for_two_inr"] < filters.min_price_inr:
            continue

        cafe_facs_lower = {f.lower() for f in c.get("facilities", [])}
        missing_fac = False
        for req_fac in filters.facilities:
            req_tokens = req_fac.lower().split()
            if not any(any(tok in cf for tok in req_tokens if len(tok) > 2) for cf in cafe_facs_lower):
                missing_fac = True
                break
        if missing_fac:
            continue

        text_blob = f"{c['name']} {c['description']} {' '.join(c['categories'])} {' '.join(c['facilities'])}".lower()
        score = float(c.get("rating_avg") or 0.0)

        for amb in filters.ambience:
            if amb in text_blob:
                score += 2.0
        if filters.category and any(filters.category.lower() in cat.lower() for cat in c["categories"]):
            score += 2.5

        scored.append((score, c))

    scored.sort(key=lambda pair: pair[0], reverse=True)
    return [CafeCardPayload(**item) for _, item in scored]


def run_nl_search(prompt: str, approved_cafes: list[dict]) -> NLSearchResponse:
    filters = extract_search_filters(prompt)
    matched = filter_cafes_by_extracted(approved_cafes, filters)

    parts: list[str] = []
    if filters.location:
        parts.append(f"in {filters.location}")
    if filters.max_price_inr is not None:
        parts.append(f"under ₹{filters.max_price_inr}")
    if filters.ambience:
        parts.append(f"{', '.join(filters.ambience)} ambience")
    if filters.facilities:
        parts.append(f"with {', '.join(filters.facilities)}")

    criteria = " ".join(parts) if parts else "your request"
    if matched:
        summary = f"Found {len(matched)} approved Jaipur café(s) matching {criteria}."
    else:
        summary = (
            f"No approved cafés currently match all filters ({criteria}). "
            "Try raising the budget or removing a facility constraint."
        )

    return NLSearchResponse(
        query=prompt,
        extracted_filters=filters,
        summary=summary,
        cafes=matched,
        match_count=len(matched),
        mode="deterministic_fallback",
    )
