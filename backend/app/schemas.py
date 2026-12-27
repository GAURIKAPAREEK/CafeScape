from __future__ import annotations

from typing import Literal
from pydantic import BaseModel, Field, field_validator


# ---------------------------------------------------------------------------
# Module 1: Natural Language Search
# ---------------------------------------------------------------------------
class ExtractedSearchFilters(BaseModel):
    location: str | None = None
    max_price_inr: int | None = Field(default=None, ge=50, le=25000)
    min_price_inr: int | None = Field(default=None, ge=0, le=25000)
    ambience: list[str] = Field(default_factory=list)
    facilities: list[str] = Field(default_factory=list)
    purpose: str | None = None
    category: str | None = None


class NLSearchRequest(BaseModel):
    prompt: str = Field(..., min_length=2, max_length=400)

    @field_validator("prompt")
    @classmethod
    def strip_prompt(cls, v: str) -> str:
        clean = v.strip()
        if len(clean) < 2:
            raise ValueError("Search query must be at least 2 characters.")
        return clean


class CafeCardPayload(BaseModel):
    id: str
    slug: str
    name: str
    locality: str
    address: str
    description: str
    price_for_two_inr: int
    rating_avg: float
    review_count: int
    categories: list[str] = Field(default_factory=list)
    facilities: list[str] = Field(default_factory=list)


class NLSearchResponse(BaseModel):
    query: str
    extracted_filters: ExtractedSearchFilters
    summary: str
    cafes: list[CafeCardPayload]
    match_count: int
    mode: Literal["llm", "deterministic_fallback"]


# ---------------------------------------------------------------------------
# Module 2: Recommendation Engine
# ---------------------------------------------------------------------------
class RecommendationRequest(BaseModel):
    limit: int = Field(default=5, ge=1, le=20)
    preferred_localities: list[str] = Field(default_factory=list, max_length=15)
    preferred_categories: list[str] = Field(default_factory=list, max_length=15)
    max_budget_inr: int | None = Field(default=None, ge=50, le=25000)


class RecommendedCafe(BaseModel):
    cafe: CafeCardPayload
    score: float = Field(..., ge=0.0, le=1.0)
    reasons: list[str]


class RecommendationResponse(BaseModel):
    recommendations: list[RecommendedCafe]
    algorithm: str
    data_basis: str


# ---------------------------------------------------------------------------
# Module 3: Review Intelligence
# ---------------------------------------------------------------------------
class SentimentCounts(BaseModel):
    positive: int
    neutral: int
    negative: int


class FacilityFeedbackItem(BaseModel):
    facility: str
    mentions: int
    positive_mentions: int
    negative_mentions: int


class ReviewIntelligenceResponse(BaseModel):
    cafe_id: str
    total_reviews_analyzed: int
    status: Literal["ready", "no_reviews"]
    sentiment_counts: SentimentCounts
    positive_themes: list[str]
    negative_themes: list[str]
    common_complaints: list[str]
    facility_feedback: list[FacilityFeedbackItem]
    summary: str
    mode: Literal["llm", "deterministic_fallback"]


# ---------------------------------------------------------------------------
# Module 4: AI Business Assistant (Owner-Authorized Only)
# ---------------------------------------------------------------------------
class BusinessAssistantRequest(BaseModel):
    cafe_id: str = Field(..., min_length=1, max_length=80)
    prompt: str | None = Field(default=None, max_length=500)


class BusinessInsightItem(BaseModel):
    id: str
    category: Literal["reviews", "menu", "listing", "offers", "engagement"]
    title: str
    summary: str
    suggested_action: str
    source: Literal["llm", "data-check"]


class BusinessAssistantResponse(BaseModel):
    cafe_id: str
    cafe_name: str
    answer: str
    insights: list[BusinessInsightItem]
    mode: Literal["llm", "deterministic_fallback"]


# ---------------------------------------------------------------------------
# Module 5: Historical Crowd Estimation
# ---------------------------------------------------------------------------
class CrowdEstimationResponse(BaseModel):
    cafe_id: str
    status: Literal["estimated", "insufficient_data"]
    is_estimate: bool = True
    disclaimer: str
    observations_used: int
    minimum_required: int
    target_day_of_week: int = Field(..., ge=0, le=6)
    target_hour: int = Field(..., ge=0, le=23)
    estimated_crowd_level: Literal["quiet", "moderate", "busy", "packed"] | None = None
    estimated_noise_level: Literal["silent", "low", "conversational", "loud"] | None = None
    confidence: float | None = Field(default=None, ge=0.0, le=1.0)
    model_used: str | None = None
