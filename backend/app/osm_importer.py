from __future__ import annotations

import logging
import re
import httpx
from fastapi import HTTPException, status
from supabase import Client

logger = logging.getLogger("cafescape.ai.osm")

JAIPUR_LOCALITY_CENTERS = [
    ("C-Scheme", 26.9061, 75.8022),
    ("Bani Park", 26.9255, 75.7924),
    ("Malviya Nagar", 26.8549, 75.8147),
    ("Johari Bazaar", 26.9195, 75.8268),
    ("Vaishali Nagar", 26.9114, 75.7445),
    ("Civil Lines", 26.9069, 75.7834),
    ("Raja Park", 26.8975, 75.8295),
    ("Mansarovar", 26.8588, 75.7642),
    ("MI Road", 26.9163, 75.8124),
    ("Tonk Road", 26.8682, 75.7968),
    ("Jagatpura", 26.8275, 75.8624),
    ("Amer Road", 26.9535, 75.8442),
]

COVER_IMAGES = [
    "/images/cafe-half-light.png",
    "/images/cafe-curious-life.png",
    "/images/cafe-aravalli.png",
    "/images/cafe-town-coffee.png",
    "/images/cafe-explore-4.png",
    "/images/gallery-1.png",
    "/images/gallery-2.png",
    "/images/gallery-3.png",
    "/images/gallery-4.png",
    "/images/gallery-5.png",
    "/images/gallery-6.png",
]

_PIN_RE = re.compile(r"^302[0-9]{3}$")
_URL_RE = re.compile(r"^https?://", re.IGNORECASE)


def _nearest_locality(lat: float, lng: float) -> str:
    best_name = JAIPUR_LOCALITY_CENTERS[0][0]
    best_dist = float("inf")
    for name, l_lat, l_lng in JAIPUR_LOCALITY_CENTERS:
        d = (lat - l_lat) ** 2 + (lng - l_lng) ** 2
        if d < best_dist:
            best_dist = d
            best_name = name
    return best_name


def _slugify(name: str, suffix: str) -> str:
    cleaned = re.sub(r"[^a-z0-9\s-]", "", name.lower().strip())
    cleaned = re.sub(r"\s+", "-", cleaned)
    cleaned = re.sub(r"-+", "-", cleaned).strip("-")[:60]
    return f"{cleaned or 'jaipur-cafe'}-{suffix}"


_OSM_DAYS = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"]
_OSM_DAY_PREFIX = {
    "mo": 0, "tu": 1, "we": 2, "th": 3, "fr": 4, "sa": 5, "su": 6,
}


def _parse_osm_opening_hours(raw: str | None) -> dict:
    """Convert common OSM opening_hours strings into CafeScape's weekly JSONB schedule."""
    if not raw or not isinstance(raw, str):
        return {}
    text = raw.strip()
    if not text:
        return {}
    if text == "24/7":
        return {d: {"open": "00:00", "close": "23:59"} for d in _OSM_DAYS}

    schedule: dict[str, dict] = {}
    for segment in text.split(";"):
        part = segment.strip()
        if not part:
            continue
        m = re.search(r"(\d{1,2}:\d{2})\s*-\s*(\d{1,2}:\d{2})", part)
        if not m:
            continue
        open_t = m.group(1).zfill(5)
        close_t = m.group(2).zfill(5)
        prefix = part[: m.start()].strip().lower()
        target_days = list(_OSM_DAYS)
        range_m = re.search(r"\b(mo|tu|we|th|fr|sa|su)\s*-\s*(mo|tu|we|th|fr|sa|su)\b", prefix)
        if range_m:
            s_idx = _OSM_DAY_PREFIX[range_m.group(1)]
            e_idx = _OSM_DAY_PREFIX[range_m.group(2)]
            if s_idx <= e_idx:
                target_days = _OSM_DAYS[s_idx : e_idx + 1]
            else:
                target_days = _OSM_DAYS[s_idx:] + _OSM_DAYS[: e_idx + 1]
        elif any(k in prefix for k in _OSM_DAY_PREFIX):
            matched = [_OSM_DAYS[idx] for k, idx in _OSM_DAY_PREFIX.items() if re.search(rf"\b{k}\b", prefix)]
            if matched:
                target_days = matched
        for day in target_days:
            schedule[day] = {"open": open_t, "close": close_t}
    return schedule


def _extract_osm_facilities(tags: dict) -> list[tuple[str, str]]:
    """Extract real OSM amenity/facility tags as (facility_key, label) pairs."""
    facilities: list[tuple[str, str]] = []
    if tags.get("internet_access") in ("wlan", "yes", "wifi"):
        facilities.append(("wifi", "High-speed Wi-Fi"))
    if tags.get("outdoor_seating") == "yes":
        facilities.append(("courtyard", "Courtyard seating"))
    if tags.get("air_conditioning") == "yes":
        facilities.append(("ac", "Air conditioned"))
    if tags.get("diet:vegan") in ("yes", "only"):
        facilities.append(("vegan", "Vegan options"))
    if tags.get("diet:vegetarian") in ("yes", "only"):
        facilities.append(("vegetarian", "Vegetarian friendly"))
    if tags.get("takeaway") in ("yes", "only"):
        facilities.append(("takeaway", "Takeaway available"))
    if tags.get("wheelchair") in ("yes", "limited"):
        facilities.append(("wheelchair", "Wheelchair accessible"))
    return facilities


def import_osm_jaipur_cafes(
    sb: Client,
    owner_id: str,
    preloaded_elements: list[dict] | None = None,
) -> dict:
    """
    Fetch all Jaipur cafés (26.5..27.3 N, 75.4..76.2 E) from OpenStreetMap Overpass API
    (with proper User-Agent + fallback mirrors, or preloaded_elements from admin browser)
    and insert them into public.cafes as approved listings.
    """
    elements: list[dict] = preloaded_elements or []

    if not elements:
        overpass_query = """
        [out:json][timeout:15];
        (
          node["amenity"="cafe"](26.5,75.4,27.3,76.2);
          way["amenity"="cafe"](26.5,75.4,27.3,76.2);
          node["shop"~"^(coffee|tea|bakery)$"](26.5,75.4,27.3,76.2);
          way["shop"~"^(coffee|tea|bakery)$"](26.5,75.4,27.3,76.2);
          node["cuisine"~"coffee|cafe|tea",i](26.5,75.4,27.3,76.2);
          way["cuisine"~"coffee|cafe|tea",i](26.5,75.4,27.3,76.2);
        );
        out center tags;
        """
        headers = {
            "User-Agent": "CafeScapeJaipur/1.0 (+https://cafe-scape.vercel.app)",
            "Accept": "application/json",
        }
        mirrors = (
            "https://overpass-api.de/api/interpreter",
            "https://overpass.kumi.systems/api/interpreter",
            "https://maps.mail.ru/osm/tools/overpass/api/interpreter",
        )
        last_err: Exception | None = None
        for mirror in mirrors:
            try:
                resp = httpx.post(mirror, data={"data": overpass_query}, headers=headers, timeout=15.0)
                resp.raise_for_status()
                elements = resp.json().get("elements") or []
                break
            except Exception as exc:
                logger.warning("Overpass mirror %s failed (%s: %s)", mirror, type(exc).__name__, exc)
                last_err = exc
                continue
        else:
            raise HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY,
                detail=f"OpenStreetMap Overpass mirrors unavailable ({type(last_err).__name__ if last_err else 'Error'}).",
            )

    rows: list[dict] = []
    seen: set[tuple[str, float, float]] = set()

    for el in elements:
        tags = el.get("tags") or {}
        name = str(tags.get("name") or "").strip()
        if len(name) < 2 or len(name) > 160:
            continue

        center = el.get("center") or {}
        try:
            lat = float(el.get("lat") if el.get("lat") is not None else center.get("lat"))
            lng = float(el.get("lon") if el.get("lon") is not None else center.get("lon"))
        except (TypeError, ValueError):
            continue

        if not (26.5 <= lat <= 27.3 and 75.4 <= lng <= 76.2):
            continue

        dedupe_key = (name.lower(), round(lat, 3), round(lng, 3))
        if dedupe_key in seen:
            continue
        seen.add(dedupe_key)

        locality = (
            str(tags.get("addr:suburb") or tags.get("addr:neighbourhood") or "").strip()
            or _nearest_locality(lat, lng)
        )
        addr_parts = [
            str(tags.get("addr:housenumber") or "").strip(),
            str(tags.get("addr:street") or "").strip(),
            str(tags.get("addr:suburb") or locality).strip(),
            "Jaipur, Rajasthan",
        ]
        address = ", ".join(p for p in addr_parts if p)[:240]

        raw_pin = str(tags.get("addr:postcode") or "").strip()
        pin_code = raw_pin if _PIN_RE.match(raw_pin) else None

        raw_web = str(tags.get("website") or tags.get("contact:website") or "").strip()
        website_url = raw_web if _URL_RE.match(raw_web) else None

        facilities = _extract_osm_facilities(tags)
        has_wifi = any(k == "wifi" for k, _ in facilities)
        shop_tag = str(tags.get("shop") or "").strip().lower()
        cuisine_raw = str(tags.get("cuisine") or "").strip()
        cuisine_parts = [c.strip().replace("_", " ").title() for c in re.split(r"[;,]", cuisine_raw) if c.strip()]

        categories = ["Specialty Coffee"]
        if shop_tag == "bakery":
            categories = ["Bakery & Pastries"]
        elif shop_tag == "tea" or any("tea" in c.lower() or "chai" in c.lower() for c in cuisine_parts):
            categories = ["Chai & Tea"]
        if has_wifi and "Work Friendly" not in categories:
            categories.append("Work Friendly")
        if tags.get("outdoor_seating") == "yes" and "Aesthetic Cafés" not in categories:
            categories.append("Aesthetic Cafés")

        opening_hours = _parse_osm_opening_hours(tags.get("opening_hours"))

        raw_desc = str(tags.get("description") or "").strip()
        if raw_desc:
            desc = raw_desc
        elif cuisine_parts:
            desc = f"Located in {locality}, Jaipur. Known for {', '.join(cuisine_parts[:4])}."
        else:
            desc = f"Local café in {locality}, Jaipur."

        rows.append(
            {
                "owner_id": owner_id,
                "slug": _slugify(name, str(el.get("id", "0"))[-5:]),
                "name": name,
                "description": desc,
                "locality": locality,
                "address": address,
                "pin_code": pin_code,
                "latitude": lat,
                "longitude": lng,
                "phone": str(tags.get("phone") or tags.get("contact:phone") or "").strip() or None,
                "website_url": website_url,
                "opening_hours": opening_hours,
                "price_for_two_inr": 450,
                "categories": categories,
                "verification_status": "approved",
                "_facilities": facilities,
            }
        )

    imported = 0
    for i in range(0, len(rows), 100):
        batch = rows[i : i + 100]
        payload = [{k: v for k, v in r.items() if k != "_facilities"} for r in batch]
        res = (
            sb.table("cafes")
            .upsert(payload, on_conflict="slug", ignore_duplicates=True)
            .execute()
        )
        inserted = res.data or []
        imported += len(inserted)

        if inserted:
            photo_rows = [
                {
                    "cafe_id": c["id"],
                    "storage_path": f"seed/osm-{c['slug']}.png",
                    "public_url": COVER_IMAGES[(i + idx) % len(COVER_IMAGES)],
                    "caption": f"{c['name']} — {c['locality']}",
                    "photo_group": "Interior",
                    "is_cover": True,
                }
                for idx, c in enumerate(inserted)
            ]
            sb.table("cafe_photos").insert(photo_rows).execute()

            facility_rows = [
                {
                    "cafe_id": c["id"],
                    "facility_key": f_key,
                    "label": f_label,
                    "is_available": True,
                }
                for idx, c in enumerate(inserted)
                if idx < len(batch)
                for f_key, f_label in batch[idx].get("_facilities", [])
            ]
            if facility_rows:
                sb.table("cafe_facilities").upsert(
                    facility_rows, on_conflict="cafe_id,facility_key", ignore_duplicates=True
                ).execute()

    return {"found_in_osm": len(rows), "imported_new": imported}
