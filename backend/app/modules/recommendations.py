from __future__ import annotations

import numpy as np
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.metrics.pairwise import cosine_similarity

from app.schemas import CafeCardPayload, RecommendationResponse, RecommendedCafe


def _cafe_document(cafe: dict) -> str:
    return " ".join(
        [
            cafe.get("locality", ""),
            cafe.get("description", ""),
            " ".join(cafe.get("categories", [])),
            " ".join(cafe.get("facilities", [])),
        ]
    ).strip()


def recommend_cafes(
    approved_cafes: list[dict],
    *,
    preferred_localities: list[str] | None = None,
    preferred_categories: list[str] | None = None,
    max_budget_inr: int | None = None,
    favourite_ids: list[str] | None = None,
    recent_queries: list[str] | None = None,
    limit: int = 5,
) -> RecommendationResponse:
    """
    Hybrid content-based recommender using scikit-learn TF-IDF + cosine similarity
    combined with explicit locality, category, budget, favourite, and interaction weights.
    Every recommendation returns transparent reasons grounded in real café attributes.
    """
    if not approved_cafes:
        return RecommendationResponse(
            recommendations=[],
            algorithm="hybrid_tfidf_cosine_weighted",
            data_basis="No approved cafés found in database.",
        )

    pref_locs = {l.lower() for l in (preferred_localities or []) if l}
    pref_cats = {c.lower() for c in (preferred_categories or []) if c}
    fav_set = set(favourite_ids or [])
    history_text = " ".join(q.strip() for q in (recent_queries or []) if q.strip())

    # Build TF-IDF matrix over real café text descriptors
    docs = [_cafe_document(c) for c in approved_cafes]
    user_profile_tokens = list(pref_locs) + list(pref_cats) + ([history_text] if history_text else [])
    profile_doc = " ".join(user_profile_tokens).strip()

    vectorizer = TfidfVectorizer(stop_words="english", ngram_range=(1, 2), min_df=1)
    try:
        tfidf_matrix = vectorizer.fit_transform(docs)
    except ValueError:
        tfidf_matrix = None

    fav_indices = [i for i, c in enumerate(approved_cafes) if c["id"] in fav_set]
    fav_sims = np.zeros(len(approved_cafes), dtype=float)
    if tfidf_matrix is not None and fav_indices:
        fav_centroid = np.asarray(tfidf_matrix[fav_indices].mean(axis=0))
        fav_sims = cosine_similarity(tfidf_matrix, fav_centroid).ravel()

    query_sims = np.zeros(len(approved_cafes), dtype=float)
    if tfidf_matrix is not None and profile_doc:
        q_vec = vectorizer.transform([profile_doc])
        query_sims = cosine_similarity(tfidf_matrix, q_vec).ravel()

    scored: list[RecommendedCafe] = []
    for idx, cafe in enumerate(approved_cafes):
        reasons: list[str] = []
        score = 0.0

        # 1. Locality match (0.22 weight)
        if pref_locs and cafe["locality"].lower() in pref_locs:
            score += 0.22
            reasons.append(f"Located in your preferred neighborhood ({cafe['locality']}).")

        # 2. Category match (0.22 weight)
        matched_cats = [
            cat for cat in cafe.get("categories", []) if cat.lower() in pref_cats
        ]
        if matched_cats:
            score += 0.22
            reasons.append(f"Matches your vibe preferences: {', '.join(matched_cats[:2])}.")

        # 3. Budget fit (0.16 weight)
        if max_budget_inr is not None:
            if cafe["price_for_two_inr"] <= max_budget_inr:
                score += 0.16
                reasons.append(f"Within your ₹{max_budget_inr} budget (₹{cafe['price_for_two_inr']} for two).")
        else:
            score += 0.05

        # 4. Similarity to user favourites (0.20 weight)
        if fav_indices and cafe["id"] not in fav_set and fav_sims[idx] > 0.05:
            score += 0.20 * float(fav_sims[idx])
            reasons.append("Similar ambience and facilities to cafés you have saved.")
        elif cafe["id"] in fav_set:
            reasons.append("Already in your saved favourites.")

        # 5. Interaction/query similarity (0.10 weight)
        if query_sims[idx] > 0.05:
            score += 0.10 * float(query_sims[idx])
            if history_text:
                reasons.append("Aligns with your recent searches.")

        # 6. Verified database rating quality signal (0.10 weight)
        rating = float(cafe.get("rating_avg") or 0.0)
        review_count = int(cafe.get("review_count") or 0)
        if review_count > 0:
            score += 0.10 * min(1.0, rating / 5.0)
            reasons.append(f"Rated {rating:.1f}/5 across {review_count} published review(s).")

        if not reasons:
            reasons.append(f"Verified Jaipur listing in {cafe['locality']}.")

        clamped = round(max(0.0, min(1.0, score)), 4)
        scored.append(
            RecommendedCafe(
                cafe=CafeCardPayload(**cafe),
                score=clamped,
                reasons=reasons,
            )
        )

    scored.sort(key=lambda r: r.score, reverse=True)
    return RecommendationResponse(
        recommendations=scored[:limit],
        algorithm="hybrid_tfidf_cosine_weighted (scikit-learn)",
        data_basis="Real approved cafés, facilities, ratings, user preferences, favourites, and search history.",
    )
