from __future__ import annotations

import csv
import hashlib
import io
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


_CSV_AREA_COORDS: dict[str, tuple[float, float]] = {
    "c scheme": (26.9061, 75.8022),
    "c-scheme": (26.9061, 75.8022),
    "mi road": (26.9163, 75.8124),
    "malviya nagar": (26.8549, 75.8147),
    "vaishali nagar": (26.9114, 75.7445),
    "mansarovar": (26.8588, 75.7642),
    "raja park": (26.8975, 75.8295),
    "bani park": (26.9255, 75.7924),
    "civil lines": (26.9069, 75.7834),
    "tonk road": (26.8682, 75.7968),
    "jagatpura": (26.8275, 75.8624),
    "amer": (26.9855, 75.8513),
    "amer road": (26.9535, 75.8442),
    "gopalbari": (26.9175, 75.7945),
    "gopalpura": (26.8685, 75.7875),
    "durgapura": (26.8515, 75.7955),
    "bais godam": (26.9012, 75.7895),
    "sodala": (26.8965, 75.7745),
    "shyam nagar": (26.8905, 75.7645),
    "lal kothi": (26.8855, 75.8055),
    "adarsh nagar": (26.8965, 75.8345),
    "pink city": (26.9239, 75.8267),
    "johari bazaar": (26.9195, 75.8268),
    "bapu nagar": (26.8785, 75.8035),
    "shastri nagar": (26.9425, 75.7985),
    "vidhyadhar nagar": (26.9615, 75.7785),
    "chitrakoot": (26.9045, 75.7365),
    "pratap nagar": (26.8035, 75.8235),
    "sitapur": (26.7745, 75.8455),
    "kukas": (27.0395, 75.8935),
    "ajmer highway": (26.8855, 75.7125),
    "dcm": (26.8925, 75.7445),
    "gandhinagar jaipur": (26.8795, 75.8145),
    "narayan singh circle": (26.8965, 75.8145),
    "sansar chandra road": (26.9205, 75.8065),
    "sindhi camp": (26.9235, 75.7985),
    "sanganer": (26.8195, 75.7885),
    "jhotwara": (26.9455, 75.7445),
    "sikar road": (26.9765, 75.7685),
    "jawahar nagar": (26.8875, 75.8395),
    "khatipura road": (26.9245, 75.7545),
    "tonk phatak": (26.8785, 75.7965),
    "agra road": (26.9025, 75.8645),
    "achrol": (27.1365, 75.9555),
    "ajmer road": (26.8905, 75.7355),
    "gopalpura bypass": (26.8685, 75.7875),
    "jln marg": (26.8795, 75.8145),
    "jhotwara / kalwar road": (26.9455, 75.7445),
    "mi road / sindhi camp": (26.9185, 75.8065),
    "murlipura / sikar road": (26.9765, 75.7685),
    "old city": (26.9239, 75.8267),
    "pratap nagar / sitapura": (26.7985, 75.8305),
    "shyam nagar / sodala": (26.8935, 75.7695),
    "sirsi road": (26.9185, 75.7245),
}

_CAFE_KEYWORD_RE = re.compile(
    r"\b(cafe|café|coffee|tea|chai|bakery|patisserie|bistro|roaster|roasters|bubble tea|waffle|shake|kafe|caffe)\b",
    re.IGNORECASE,
)


def _coords_for_area(area: str, name: str) -> tuple[str, float, float]:
    clean_area = re.sub(r",?\s*jaipur\s*$", "", area or "", flags=re.IGNORECASE).strip()
    locality = "C-Scheme" if clean_area.lower() == "c scheme" else (clean_area or "Jaipur")
    base_lat, base_lng = _CSV_AREA_COORDS.get(clean_area.lower(), (26.9124, 75.7873))
    digest = hashlib.md5(f"{name}:{locality}".encode("utf-8")).hexdigest()
    lat_off = ((int(digest[:4], 16) / 65535.0) - 0.5) * 0.008
    lng_off = ((int(digest[4:8], 16) / 65535.0) - 0.5) * 0.008
    return locality, round(base_lat + lat_off, 5), round(base_lng + lng_off, 5)


def _parse_csv_price(cost_raw: str, price_level_raw: str) -> int:
    """Parse '₹500–1,000', '₹2,000+', '₹700 for two', or '₹₹' price level into an INR integer."""
    nums = [int(n.replace(",", "")) for n in re.findall(r"\d[\d,]*", cost_raw or "")]
    if len(nums) >= 2:
        val = (nums[0] + nums[1]) // 2
    elif len(nums) == 1:
        val = nums[0] + 200 if "+" in (cost_raw or "") else nums[0]
    else:
        rupees = (price_level_raw or "").count("₹")
        val = {1: 350, 2: 750, 3: 1400, 4: 2200}.get(rupees, 650)
    return max(100, min(15000, val))


def import_zomato_csv_jaipur_cafes(
    sb: Client,
    owner_id: str,
    csv_text: str,
    cafes_only: bool = True,
) -> dict:
    """
    Import Jaipur cafés from either:
    - Curated CSV: Name, Area, Rating, Price level, Cost for 2 (estimate), Cuisine / speciality, Official website, Reviews
    - Zomato CSV: name, area, rating, price_range, cuisine, link
    Updates rating_avg, price_for_two_inr, review_count, and website_url on matching cafés, and inserts new ones.
    """
    reader = csv.DictReader(io.StringIO(csv_text))
    if not reader.fieldnames:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="CSV file is empty or missing headers.")

    lower_fields = {f.strip().lower() for f in reader.fieldnames if f}
    is_curated_cafe_csv = (
        "cost for 2 (estimate)" in lower_fields or "cuisine / speciality" in lower_fields
    )

    def _norm_name(s: str) -> str:
        s_clean = s.lower().replace("é", "e").replace("&", "and")
        return re.sub(r"[^a-z0-9]+", " ", s_clean).strip()

    existing_res = sb.table("cafes").select("id, name, locality, slug").execute()
    existing_map: dict[tuple[str, str], str] = {}
    existing_names: dict[str, str] = {}
    for row in existing_res.data or []:
        n = _norm_name(str(row.get("name") or ""))
        loc = _norm_name(str(row.get("locality") or ""))
        cid = str(row.get("id") or "")
        if n and cid:
            existing_map[(n, loc)] = cid
            existing_names[n] = cid

    to_insert: list[dict] = []
    updated_existing = 0
    skipped_non_cafe = 0
    seen_csv: set[tuple[str, str]] = set()

    for raw_row in reader:
        raw = {str(k).strip().lower(): (v or "").strip() for k, v in raw_row.items() if k}
        name = raw.get("name", "")
        if len(name) < 2 or len(name) > 160:
            continue
        area = raw.get("area", "")
        cuisine_raw = raw.get("cuisine / speciality") or raw.get("cuisine") or ""

        if cafes_only and not is_curated_cafe_csv and not (
            _CAFE_KEYWORD_RE.search(name) or _CAFE_KEYWORD_RE.search(cuisine_raw)
        ):
            skipped_non_cafe += 1
            continue

        locality, lat, lng = _coords_for_area(area, name)
        norm_n = _norm_name(name)
        norm_loc = _norm_name(locality)
        key = (norm_n, norm_loc)
        if key in seen_csv:
            continue
        seen_csv.add(key)

        rating_val = 0.0
        try:
            parsed_r = float(raw.get("rating", ""))
            if 0.0 < parsed_r <= 5.0:
                rating_val = round(parsed_r, 1)
        except ValueError:
            pass

        cost_raw = raw.get("cost for 2 (estimate)") or raw.get("price_range") or ""
        price_level_raw = raw.get("price level") or ""
        price_val = _parse_csv_price(cost_raw, price_level_raw)

        reviews_digits = re.sub(r"[^\d]", "", raw.get("reviews", ""))
        review_count = int(reviews_digits) if reviews_digits else 0

        raw_web = raw.get("official website", "")
        website_url = raw_web if _URL_RE.match(raw_web) else None

        match_id = existing_map.get(key) or existing_names.get(norm_n)
        if match_id:
            patch: dict = {"price_for_two_inr": price_val}
            if rating_val > 0:
                patch["rating_avg"] = rating_val
            if review_count > 0:
                patch["review_count"] = review_count
            if website_url:
                patch["website_url"] = website_url
            sb.table("cafes").update(patch).eq("id", match_id).execute()
            updated_existing += 1
            continue

        cleaned_cuisines = re.sub(r"^\[|\]$|^'|'$", "", cuisine_raw).replace("'", "").strip()
        cuisine_list = [c.strip() for c in re.split(r"[,:]", cleaned_cuisines) if c.strip()]
        categories = ["Specialty Coffee"]
        low_c = cleaned_cuisines.lower()
        if "bakery" in low_c or "patisserie" in low_c or "waffle" in low_c:
            categories = ["Bakery & Pastries"]
        elif "tea" in low_c or "chai" in low_c:
            categories = ["Chai & Tea"]
        if any(w in low_c for w in ("rooftop", "aesthetic", "garden", "courtyard", "candlelight", "cafe", "café")):
            if "Aesthetic Cafés" not in categories:
                categories.append("Aesthetic Cafés")
        if "coworking" in low_c and "Work Friendly" not in categories:
            categories.append("Work Friendly")

        desc = (
            f"{cleaned_cuisines} in {locality}, Jaipur."
            if cleaned_cuisines
            else f"Popular café in {locality}, Jaipur."
        )
        slug_suffix = hashlib.md5(f"{name}:{locality}".encode("utf-8")).hexdigest()[:5]

        to_insert.append(
            {
                "owner_id": owner_id,
                "slug": _slugify(name, slug_suffix),
                "name": name,
                "description": desc,
                "locality": locality,
                "address": f"{locality}, Jaipur, Rajasthan",
                "latitude": lat,
                "longitude": lng,
                "website_url": website_url,
                "price_for_two_inr": price_val,
                "rating_avg": rating_val,
                "review_count": review_count,
                "categories": categories,
                "verification_status": "approved",
            }
        )

    imported_new = 0
    for i in range(0, len(to_insert), 100):
        batch = to_insert[i : i + 100]
        res = sb.table("cafes").upsert(batch, on_conflict="slug", ignore_duplicates=True).execute()
        inserted = res.data or []
        imported_new += len(inserted)
        if inserted:
            photo_rows = [
                {
                    "cafe_id": c["id"],
                    "storage_path": f"seed/csv-{c['slug']}.png",
                    "public_url": COVER_IMAGES[(i + idx) % len(COVER_IMAGES)],
                    "caption": f"{c['name']} — {c['locality']}",
                    "photo_group": "Interior",
                    "is_cover": True,
                }
                for idx, c in enumerate(inserted)
            ]
            sb.table("cafe_photos").insert(photo_rows).execute()

    return {
        "imported_new": imported_new,
        "updated_existing": updated_existing,
        "skipped_non_cafe": skipped_non_cafe,
    }
