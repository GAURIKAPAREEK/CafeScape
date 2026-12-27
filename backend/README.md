# CafeScape Jaipur — AI Intelligence Service (FastAPI)

This backend service powers the five AI intelligence modules for CafeScape using real Supabase PostgreSQL records, **scikit-learn**, and an optional server-side LLM call with automatic deterministic fallback.

## Setup

```bash
cd backend
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env
# Populate SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, and optional GEMINI_API_KEY
uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload
```

Then set `VITE_API_BASE_URL=http://localhost:8000` in the frontend `.env` so React routes live AI requests to FastAPI.

## Run Tests

```bash
cd backend
pytest -v
```

## Endpoints & Algorithms

### 1. Natural Language Search (`POST /api/v1/ai/finder`)
- **Algorithm:** Deterministic regex and keyword extraction maps free-text requests (e.g. `"Find a quiet café in Vaishali Nagar under ₹300 with Wi-Fi."`) into strictly validated Pydantic bounds (`location`, `min_price_inr`, `max_price_inr`, `ambience`, `facilities`, `purpose`, `category`).
- **Filtering:** Applies exact locality, INR price range, and facility matching directly against approved café rows from Supabase, ranking matches by verified rating plus ambience/category relevance. Returns empty results when no cafés match instead of inventing listings.

### 2. Recommendation Engine (`POST /api/v1/ai/recommendations`)
- **Algorithm:** Hybrid content-based model using scikit-learn `TfidfVectorizer` (unigrams + bigrams) and `cosine_similarity` blended with explicit weights:
  - Preferred Jaipur locality (`0.22`)
  - Preferred café categories (`0.22`)
  - Budget fit (`0.16`)
  - Cosine similarity to the centroid of user favourites (`0.20`)
  - Cosine similarity to recent search history (`0.10`)
  - Verified database rating quality (`0.10`)
- **Explainability:** Every recommendation returns human-readable `reasons[]` tied strictly to the matching database fields.

### 3. Review Intelligence (`GET /api/v1/ai/reviews/{cafe_id}`)
- **Algorithm:** Negation-aware lexicon sentiment classifier combined with star ratings, plus scikit-learn TF-IDF n-gram extraction over positive and negative review groups, complaint-pattern detection, and facility mention breakdowns (`Wi-Fi`, `Power outlets`, `Seating`, `Parking`, `Air conditioning`, `Service`).
- **Honesty rule:** Returns `status: "no_reviews"` with zeroed counts whenever a café has no published reviews.

### 4. AI Business Assistant (`POST /api/v1/owner/ai-insights`)
- **Authorization:** Requires a valid Supabase JWT and verifies server-side via `assert_owner_or_admin()` that the caller owns the café (or holds server role `admin`).
- **Algorithm:** Runs rule-based operational checks (verification status, unanswered reviews, recurring complaints, gallery completeness, menu status, active offers) and answers natural-language owner questions strictly using that café's aggregate analytics and anonymized review themes. Uses optional server-side LLM synthesis when `GEMINI_API_KEY` is configured and falls back cleanly to grounded deterministic answers otherwise.

### 5. Historical Crowd Estimation (`GET /api/v1/ai/crowd/{cafe_id}?day_of_week=0..6&hour=0..23`)
- **Algorithm:** Trains two scikit-learn `RandomForestClassifier` models (crowd level and noise level) on cyclical time encodings: `sin/cos(day_of_week)`, `sin/cos(hour)`, and `is_weekend`.
- **Honesty rule:** Refuses to predict when fewer than `CROWD_MIN_OBSERVATIONS` (default `10`) valid timestamped rows exist (`status: "insufficient_data"`). Every response sets `is_estimate: true` with an explicit disclaimer stating it is NOT a live crowd measurement.

## Security & Privacy Safeguards
- API keys (`SUPABASE_SERVICE_ROLE_KEY`, `GEMINI_API_KEY`) are read strictly from server-side environment variables and never exposed to the browser.
- Only anonymized review text, ratings, and aggregate metrics are processed or passed to an optional LLM — never customer emails, names, phone numbers, or user IDs.
- All endpoints enforce strict Pydantic input validation, safe ID checks, allowlisted CORS origins, and a thread-safe sliding-window rate limiter (`429` with `Retry-After`).
- Unexpected errors return generic JSON messages without leaking internal stack traces.
