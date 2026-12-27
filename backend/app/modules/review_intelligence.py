from __future__ import annotations

import re
from collections import Counter
from sklearn.feature_extraction.text import TfidfVectorizer

from app.schemas import FacilityFeedbackItem, ReviewIntelligenceResponse, SentimentCounts

POSITIVE_WORDS = {
    "great", "amazing", "excellent", "wonderful", "quiet", "peaceful", "friendly",
    "fresh", "delicious", "lovely", "cozy", "cosy", "fast", "reliable", "clean",
    "beautiful", "sunlit", "perfect", "warm", "smooth", "balanced", "authentic",
    "best", "love", "loved", "good", "nice", "calm", "attentive", "spacious",
}

NEGATIVE_WORDS = {
    "slow", "loud", "noisy", "dirty", "expensive", "overpriced", "rude", "cold",
    "bitter", "burnt", "crowded", "cramped", "bad", "poor", "worst", "terrible",
    "uncomfortable", "weak", "broken", "late", "stale", "limited", "small", "hot",
}

NEGATORS = {"not", "no", "never", "hardly", "barely", "isn't", "wasn't", "aren't", "don't"}

COMPLAINT_PATTERNS: dict[str, list[str]] = {
    "Noise level / crowds": ["loud", "noisy", "crowded", "packed", "echo"],
    "Slow service or wait time": ["slow service", "wait", "long wait", "delayed", "understaffed"],
    "Wi-Fi connectivity": ["slow wifi", "no wifi", "weak wifi", "wifi dropped", "internet issue"],
    "Pricing / value": ["expensive", "overpriced", "pricey", "costly"],
    "Parking availability": ["no parking", "parking issue", "hard to park", "parking"],
    "Seating comfort / outlets": ["no outlet", "no plug", "cramped", "hard chair", "uncomfortable seating"],
}

FACILITY_TERMS: dict[str, list[str]] = {
    "Wi-Fi": ["wifi", "wi-fi", "internet"],
    "Power outlets": ["outlet", "plug", "charging", "socket"],
    "Seating": ["seat", "seating", "chair", "table", "courtyard", "rooftop"],
    "Parking": ["parking", "valet"],
    "Air conditioning": ["ac", "air condition", "cool"],
    "Service": ["staff", "barista", "service"],
}


def _contains_phrase(text: str, phrase: str) -> bool:
    return bool(re.search(rf"\b{re.escape(phrase)}\b", text))


def classify_review_sentiment(text: str, rating: int | None = None) -> str:
    """Lexicon + negation-aware sentiment classifier blended with explicit star rating."""
    tokens = re.findall(r"[a-z']+", text.lower())
    score = 0
    for idx, tok in enumerate(tokens):
        window_start = max(0, idx - 3)
        negated = any(tokens[j] in NEGATORS for j in range(window_start, idx))
        if tok in POSITIVE_WORDS:
            score += -1 if negated else 1
        elif tok in NEGATIVE_WORDS:
            score += 1 if negated else -1

    if rating is not None:
        if rating >= 4:
            score += 1
        elif rating <= 2:
            score -= 2

    if score > 0:
        return "positive"
    if score < 0:
        return "negative"
    return "neutral"


def _top_themes(texts: list[str], top_k: int = 5) -> list[str]:
    clean = [t.strip() for t in texts if len(t.strip()) >= 8]
    if not clean:
        return []
    try:
        vec = TfidfVectorizer(stop_words="english", ngram_range=(1, 2), max_features=40)
        matrix = vec.fit_transform(clean)
        scores = matrix.sum(axis=0).A1
        features = vec.get_feature_names_out()
        ranked = sorted(zip(features, scores), key=lambda pair: pair[1], reverse=True)
        return [term for term, _ in ranked[:top_k]]
    except ValueError:
        return []


def analyze_reviews(cafe_id: str, reviews: list[dict]) -> ReviewIntelligenceResponse:
    """
    Anonymized review intelligence strictly from real published reviews.
    Zero fabricated text or fake counts when no reviews exist.
    """
    if not reviews:
        return ReviewIntelligenceResponse(
            cafe_id=cafe_id,
            total_reviews_analyzed=0,
            status="no_reviews",
            sentiment_counts=SentimentCounts(positive=0, neutral=0, negative=0),
            positive_themes=[],
            negative_themes=[],
            common_complaints=[],
            facility_feedback=[],
            summary="No published reviews are available for this café yet.",
            mode="deterministic_fallback",
        )

    pos_texts: list[str] = []
    neg_texts: list[str] = []
    sentiments: Counter[str] = Counter()
    complaints: Counter[str] = Counter()
    fac_stats: dict[str, dict[str, int]] = {
        name: {"mentions": 0, "positive": 0, "negative": 0} for name in FACILITY_TERMS
    }

    for rev in reviews:
        comment = str(rev.get("comment") or "")
        rating = int(rev["rating"]) if rev.get("rating") is not None else None
        sentiment = classify_review_sentiment(comment, rating)
        sentiments[sentiment] += 1

        if sentiment == "positive":
            pos_texts.append(comment)
        elif sentiment == "negative":
            neg_texts.append(comment)

        low = comment.lower()
        for label, patterns in COMPLAINT_PATTERNS.items():
            matched_neg_phrase = any(
                (p.startswith(("no ", "slow ", "long ", "weak ", "hard ")) and _contains_phrase(low, p))
                for p in patterns
            )
            if matched_neg_phrase or (sentiment == "negative" and any(_contains_phrase(low, p) for p in patterns)):
                complaints[label] += 1

        for fac_name, terms in FACILITY_TERMS.items():
            if any(_contains_phrase(low, t) for t in terms):
                fac_stats[fac_name]["mentions"] += 1
                if sentiment == "positive":
                    fac_stats[fac_name]["positive"] += 1
                elif sentiment == "negative":
                    fac_stats[fac_name]["negative"] += 1

    positive_themes = _top_themes(pos_texts, top_k=5)
    negative_themes = _top_themes(neg_texts, top_k=5)
    common_complaints = [label for label, _ in complaints.most_common(4)]
    facility_feedback = [
        FacilityFeedbackItem(
            facility=name,
            mentions=vals["mentions"],
            positive_mentions=vals["positive"],
            negative_mentions=vals["negative"],
        )
        for name, vals in fac_stats.items()
        if vals["mentions"] > 0
    ]
    facility_feedback.sort(key=lambda item: item.mentions, reverse=True)

    total = len(reviews)
    pos_c, neu_c, neg_c = sentiments["positive"], sentiments["neutral"], sentiments["negative"]
    summary_parts = [f"Analyzed {total} published review(s): {pos_c} positive, {neu_c} neutral, {neg_c} negative."]
    if positive_themes:
        summary_parts.append(f"Guests frequently highlight: {', '.join(positive_themes[:3])}.")
    if common_complaints:
        summary_parts.append(f"Watch areas noted: {', '.join(common_complaints[:2])}.")

    return ReviewIntelligenceResponse(
        cafe_id=cafe_id,
        total_reviews_analyzed=total,
        status="ready",
        sentiment_counts=SentimentCounts(positive=pos_c, neutral=neu_c, negative=neg_c),
        positive_themes=positive_themes,
        negative_themes=negative_themes,
        common_complaints=common_complaints,
        facility_feedback=facility_feedback,
        summary=" ".join(summary_parts),
        mode="deterministic_fallback",
    )
