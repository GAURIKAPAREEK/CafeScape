import { env } from '@/config/env';
import { DEFAULT_JAIPUR_LOCALITIES } from '@/data/jaipurTaxonomy';
import { apiRequest } from './apiClient';
import type { Cafe, CafeReview } from '@/types';

export interface ExtractedSearchFilters {
  location: string | null;
  maxPriceINR: number | null;
  minPriceINR: number | null;
  ambience: string[];
  facilities: string[];
  purpose: string | null;
  category: string | null;
}

export interface AiFinderResult {
  query: string;
  extractedFilters: ExtractedSearchFilters;
  summary: string;
  cafes: Cafe[];
  matchCount: number;
  mode: 'live' | 'fallback';
}

export interface RecommendedCafeItem {
  cafe: Cafe;
  score: number;
  reasons: string[];
}

export interface RecommendationsResult {
  recommendations: RecommendedCafeItem[];
  algorithm: string;
  dataBasis: string;
  mode: 'live' | 'fallback';
}

export interface ReviewIntelligenceResult {
  cafeId: string;
  totalReviewsAnalyzed: number;
  status: 'ready' | 'no_reviews';
  sentimentCounts: {
    positive: number;
    neutral: number;
    negative: number;
  };
  positiveThemes: string[];
  negativeThemes: string[];
  commonComplaints: string[];
  facilityFeedback: {
    facility: string;
    mentions: number;
    positiveMentions: number;
    negativeMentions: number;
  }[];
  summary: string;
  mode: 'live' | 'fallback';
}

export interface CrowdEstimationResult {
  cafeId: string;
  status: 'estimated' | 'insufficient_data';
  isEstimate: true;
  disclaimer: string;
  observationsUsed: number;
  minimumRequired: number;
  targetDayOfWeek: number;
  targetHour: number;
  estimatedCrowdLevel: 'quiet' | 'moderate' | 'busy' | 'packed' | null;
  estimatedNoiseLevel: 'silent' | 'low' | 'conversational' | 'loud' | null;
  confidence: number | null;
  modelUsed: string | null;
  mode: 'live' | 'fallback';
}

interface BackendCafePayload {
  id: string;
  slug: string;
  name: string;
  locality: string;
  address: string;
  description: string;
  price_for_two_inr: number;
  rating_avg: number;
  review_count: number;
  categories: string[];
  facilities: string[];
}

function hydrateCafePayload(raw: BackendCafePayload, catalog: Cafe[]): Cafe {
  const existing = catalog.find((c) => c.id === raw.id || c.slug === raw.slug);
  if (existing) {
    return {
      ...existing,
      name: raw.name,
      locality: raw.locality,
      address: raw.address,
      description: raw.description,
      priceForTwoINR: raw.price_for_two_inr,
      rating: raw.rating_avg,
      reviewCount: raw.review_count,
      categories: raw.categories,
      facilities: raw.facilities,
    };
  }
  const loc = DEFAULT_JAIPUR_LOCALITIES.find((l) => l.name.toLowerCase() === raw.locality.toLowerCase());
  return {
    id: raw.id,
    slug: raw.slug,
    name: raw.name,
    locality: raw.locality,
    address: raw.address,
    description: raw.description,
    rating: raw.rating_avg,
    reviewCount: raw.review_count,
    distanceKm: 0,
    categories: raw.categories,
    facilities: raw.facilities,
    priceForTwoINR: raw.price_for_two_inr,
    openUntil: 'Hours unavailable',
    isOpenNow: false,
    coverImage: '',
    gallery: [],
    coordinates: {
      lat: loc?.lat ?? 26.9124,
      lng: loc?.lng ?? 75.7873,
    },
    verificationStatus: 'approved',
  };
}

// ---------------------------------------------------------------------------
// Deterministic client fallbacks (mirror Python backend logic honestly)
// ---------------------------------------------------------------------------
const AMBIENCE_TERMS: Record<string, string[]> = {
  quiet: ['quiet', 'peaceful', 'calm', 'silent', 'noise-free'],
  courtyard: ['courtyard', 'garden', 'patio', 'veranda'],
  rooftop: ['rooftop', 'terrace', 'sunset', 'skyline'],
  sunlit: ['sunlit', 'sunny', 'natural light', 'bright'],
  heritage: ['heritage', 'haveli', 'vintage', 'old jaipur'],
  cozy: ['cozy', 'cosy', 'intimate', 'warm'],
};

const FACILITY_TERMS: Record<string, string[]> = {
  'High-speed Wi-Fi': ['wi-fi', 'wifi', 'internet', 'broadband'],
  'Power outlets': ['power outlet', 'charging', 'plug', 'socket', 'outlets'],
  Parking: ['parking', 'valet'],
  'Air conditioned': ['air conditioned', 'air-conditioned', 'indoor'],
  'Vegan options': ['vegan', 'plant-based', 'oat milk'],
  'Silent zone': ['silent zone', 'no calls'],
  'Outdoor seating': ['outdoor', 'outside', 'courtyard', 'patio'],
  'Pet friendly': ['pet friendly', 'pet-friendly', 'dog', 'pets'],
};

const PURPOSE_MAP: Record<string, { purpose: string; category: string | null }> = {
  work: { purpose: 'remote_work', category: 'Work Friendly' },
  laptop: { purpose: 'remote_work', category: 'Work Friendly' },
  study: { purpose: 'study', category: 'Study Friendly' },
  exam: { purpose: 'study', category: 'Study Friendly' },
  read: { purpose: 'reading', category: 'Quiet Spaces' },
  book: { purpose: 'reading', category: 'Quiet Spaces' },
  date: { purpose: 'date', category: 'Date Night' },
  romantic: { purpose: 'date', category: 'Date Night' },
  photo: { purpose: 'photography', category: 'Aesthetic Cafés' },
  meeting: { purpose: 'meeting', category: 'Work Friendly' },
};

function extractFiltersLocally(prompt: string): ExtractedSearchFilters {
  const lower = ` ${prompt.trim().toLowerCase()} `;

  let location: string | null = null;
  for (const loc of DEFAULT_JAIPUR_LOCALITIES) {
    if (lower.includes(loc.name.toLowerCase())) {
      location = loc.name;
      break;
    }
  }

  let minPriceINR: number | null = null;
  let maxPriceINR: number | null = null;
  const betweenMatch = lower.match(
    /between\s*(?:₹|rs\.?|inr)?\s*(\d{2,5})\s*(?:and|to|-)\s*(?:₹|rs\.?|inr)?\s*(\d{2,5})/
  );
  if (betweenMatch) {
    const a = Number(betweenMatch[1]);
    const b = Number(betweenMatch[2]);
    minPriceINR = Math.min(a, b);
    maxPriceINR = Math.max(a, b);
  } else {
    const underMatch = lower.match(
      /(?:under|below|less\s+than|max|up\s*to|within)\s*(?:₹|rs\.?|inr)?\s*(\d{2,5})/
    );
    if (underMatch) {
      maxPriceINR = Math.max(50, Math.min(Number(underMatch[1]), 25000));
    } else if (lower.includes('budget') || lower.includes('cheap') || lower.includes('affordable')) {
      maxPriceINR = 450;
    }
  }

  const ambience = Object.entries(AMBIENCE_TERMS)
    .filter(([, terms]) => terms.some((t) => lower.includes(t)))
    .map(([k]) => k);

  const facilities = Object.entries(FACILITY_TERMS)
    .filter(([, terms]) => terms.some((t) => lower.includes(t)))
    .map(([label]) => label);

  let purpose: string | null = null;
  let category: string | null = null;
  for (const [kw, mapped] of Object.entries(PURPOSE_MAP)) {
    if (lower.includes(kw)) {
      purpose = mapped.purpose;
      category = mapped.category;
      break;
    }
  }
  if (!category && ambience.includes('rooftop')) category = 'Rooftop Cafés';
  if (!category && ambience.includes('quiet')) category = 'Quiet Spaces';

  return { location, maxPriceINR, minPriceINR, ambience, facilities, purpose, category };
}

const POSITIVE_WORDS = new Set([
  'great', 'amazing', 'excellent', 'wonderful', 'quiet', 'peaceful', 'friendly',
  'fresh', 'delicious', 'lovely', 'cozy', 'cosy', 'fast', 'reliable', 'clean',
  'beautiful', 'sunlit', 'perfect', 'warm', 'smooth', 'balanced', 'authentic',
  'best', 'love', 'loved', 'good', 'nice', 'calm', 'attentive', 'spacious',
]);

const NEGATIVE_WORDS = new Set([
  'slow', 'loud', 'noisy', 'dirty', 'expensive', 'overpriced', 'rude', 'cold',
  'bitter', 'burnt', 'crowded', 'cramped', 'bad', 'poor', 'worst', 'terrible',
  'uncomfortable', 'weak', 'broken', 'late', 'stale', 'limited', 'hot',
]);

const NEGATORS = new Set(['not', 'no', 'never', 'hardly', 'barely', "isn't", "wasn't", "don't"]);

const COMPLAINT_PATTERNS: Record<string, string[]> = {
  'Noise level / crowds': ['loud', 'noisy', 'crowded', 'packed'],
  'Slow service or wait time': ['slow service', 'long wait', 'delayed', 'understaffed'],
  'Wi-Fi connectivity': ['slow wifi', 'no wifi', 'weak wifi', 'wifi dropped'],
  'Pricing / value': ['expensive', 'overpriced', 'pricey', 'costly'],
  'Parking availability': ['no parking', 'parking issue', 'hard to park'],
  'Seating comfort / outlets': ['no outlet', 'no plug', 'cramped', 'uncomfortable'],
};

const REVIEW_FACILITY_TERMS: Record<string, string[]> = {
  'Wi-Fi': ['wifi', 'wi-fi', 'internet'],
  'Power outlets': ['outlet', 'plug', 'charging', 'socket'],
  Seating: ['seat', 'seating', 'chair', 'table', 'courtyard', 'rooftop'],
  Parking: ['parking', 'valet'],
  'Air conditioning': ['air condition', 'cool'],
  Service: ['staff', 'barista', 'service'],
};

function analyzeReviewsLocally(cafeId: string, reviews: CafeReview[]): ReviewIntelligenceResult {
  if (reviews.length === 0) {
    return {
      cafeId,
      totalReviewsAnalyzed: 0,
      status: 'no_reviews',
      sentimentCounts: { positive: 0, neutral: 0, negative: 0 },
      positiveThemes: [],
      negativeThemes: [],
      commonComplaints: [],
      facilityFeedback: [],
      summary: 'No published reviews are available for this café yet.',
      mode: 'fallback',
    };
  }

  let positive = 0;
  let neutral = 0;
  let negative = 0;
  const posWords = new Map<string, number>();
  const negWords = new Map<string, number>();
  const complaintCounts = new Map<string, number>();
  const facStats = new Map<string, { mentions: number; positive: number; negative: number }>();

  for (const rev of reviews) {
    const tokens = rev.comment.toLowerCase().match(/[a-z']+/g) ?? [];
    let score = 0;
    tokens.forEach((tok, i) => {
      const negated = i > 0 && NEGATORS.has(tokens[i - 1]);
      if (POSITIVE_WORDS.has(tok)) {
        score += negated ? -1 : 1;
        if (!negated) posWords.set(tok, (posWords.get(tok) ?? 0) + 1);
      } else if (NEGATIVE_WORDS.has(tok)) {
        score += negated ? 1 : -1;
        if (!negated) negWords.set(tok, (negWords.get(tok) ?? 0) + 1);
      }
    });
    if (rev.rating >= 4) score += 1;
    else if (rev.rating <= 2) score -= 2;

    const sentiment = score > 0 ? 'positive' : score < 0 ? 'negative' : 'neutral';
    if (sentiment === 'positive') positive += 1;
    else if (sentiment === 'negative') negative += 1;
    else neutral += 1;

    const low = rev.comment.toLowerCase();
    for (const [label, patterns] of Object.entries(COMPLAINT_PATTERNS)) {
      if (patterns.some((p) => low.includes(p)) && (sentiment === 'negative' || low.includes('no '))) {
        complaintCounts.set(label, (complaintCounts.get(label) ?? 0) + 1);
      }
    }

    for (const [fac, terms] of Object.entries(REVIEW_FACILITY_TERMS)) {
      if (terms.some((t) => low.includes(t))) {
        const entry = facStats.get(fac) ?? { mentions: 0, positive: 0, negative: 0 };
        entry.mentions += 1;
        if (sentiment === 'positive') entry.positive += 1;
        else if (sentiment === 'negative') entry.negative += 1;
        facStats.set(fac, entry);
      }
    }
  }

  const positiveThemes = [...posWords.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([w]) => w);
  const negativeThemes = [...negWords.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([w]) => w);
  const commonComplaints = [...complaintCounts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 4)
    .map(([k]) => k);
  const facilityFeedback = [...facStats.entries()]
    .map(([facility, v]) => ({
      facility,
      mentions: v.mentions,
      positiveMentions: v.positive,
      negativeMentions: v.negative,
    }))
    .sort((a, b) => b.mentions - a.mentions);

  const summaryParts = [
    `Analyzed ${reviews.length} review(s): ${positive} positive, ${neutral} neutral, ${negative} negative.`,
  ];
  if (positiveThemes.length > 0) {
    summaryParts.push(`Frequently appreciated: ${positiveThemes.slice(0, 3).join(', ')}.`);
  }
  if (commonComplaints.length > 0) {
    summaryParts.push(`Watch areas: ${commonComplaints.slice(0, 2).join(', ')}.`);
  }

  return {
    cafeId,
    totalReviewsAnalyzed: reviews.length,
    status: 'ready',
    sentimentCounts: { positive, neutral, negative },
    positiveThemes,
    negativeThemes,
    commonComplaints,
    facilityFeedback,
    summary: summaryParts.join(' '),
    mode: 'fallback',
  };
}

export const aiService = {
  // Module 1: Natural Language Search
  async findCafesByPrompt(prompt: string, catalog?: Cafe[]): Promise<AiFinderResult> {
    if (env.isBackendConfigured) {
      const baseCatalog = catalog ?? [];
      const response = await apiRequest<{
        query: string;
        extracted_filters: {
          location: string | null;
          max_price_inr: number | null;
          min_price_inr: number | null;
          ambience: string[];
          facilities: string[];
          purpose: string | null;
          category: string | null;
        };
        summary: string;
        cafes: BackendCafePayload[];
        match_count: number;
      }>('/api/v1/ai/finder', {
        method: 'POST',
        body: { prompt },
      });

      return {
        query: response.query,
        extractedFilters: {
          location: response.extracted_filters.location,
          maxPriceINR: response.extracted_filters.max_price_inr,
          minPriceINR: response.extracted_filters.min_price_inr,
          ambience: response.extracted_filters.ambience,
          facilities: response.extracted_filters.facilities,
          purpose: response.extracted_filters.purpose,
          category: response.extracted_filters.category,
        },
        summary: response.summary,
        cafes: response.cafes.map((c) => hydrateCafePayload(c, baseCatalog)),
        matchCount: response.match_count,
        mode: 'live',
      };
    }

    const activeCatalog =
      catalog && catalog.length > 0
        ? catalog
        : env.isSupabaseConfigured
          ? []
          : (await import('@/data/jaipurData')).JAIPUR_CAFES;

    const filters = extractFiltersLocally(prompt);
    const matched = activeCatalog
      .filter((c) => {
        if (filters.location && c.locality.toLowerCase() !== filters.location.toLowerCase()) return false;
        if (filters.maxPriceINR !== null && c.priceForTwoINR > filters.maxPriceINR) return false;
        if (filters.minPriceINR !== null && c.priceForTwoINR < filters.minPriceINR) return false;
        for (const reqFac of filters.facilities) {
          const tokens = reqFac.toLowerCase().split(/\s+/).filter((t) => t.length > 2);
          const hasFac = c.facilities.some((cf) => tokens.some((tok) => cf.toLowerCase().includes(tok)));
          if (!hasFac) return false;
        }
        return true;
      })
      .map((c) => {
        const blob = `${c.name} ${c.description} ${c.categories.join(' ')} ${c.facilities.join(' ')}`.toLowerCase();
        let score = c.rating;
        for (const amb of filters.ambience) if (blob.includes(amb)) score += 2;
        if (filters.category && c.categories.some((cat) => cat.toLowerCase().includes(filters.category!.toLowerCase()))) {
          score += 2.5;
        }
        return { c, score };
      })
      .sort((a, b) => b.score - a.score)
      .map((pair) => pair.c);

    const parts: string[] = [];
    if (filters.location) parts.push(`in ${filters.location}`);
    if (filters.maxPriceINR !== null) parts.push(`under ₹${filters.maxPriceINR}`);
    if (filters.ambience.length > 0) parts.push(`${filters.ambience.join(', ')} ambience`);
    if (filters.facilities.length > 0) parts.push(`with ${filters.facilities.join(', ')}`);
    const criteria = parts.length > 0 ? parts.join(' ') : 'your request';

    return {
      query: prompt,
      extractedFilters: filters,
      summary:
        matched.length > 0
          ? `Found ${matched.length} listing(s) matching ${criteria} (local deterministic filter).`
          : `No listings match all extracted filters (${criteria}). Try raising the budget or removing a constraint.`,
      cafes: matched,
      matchCount: matched.length,
      mode: 'fallback',
    };
  },

  // Module 2: Hybrid Explainable Recommendations
  async getRecommendations(params: {
    catalog?: Cafe[];
    favouriteIds?: string[];
    preferredLocalities?: string[];
    preferredCategories?: string[];
    maxBudgetINR?: number | null;
    limit?: number;
  }): Promise<RecommendationsResult> {
    const catalog =
      params.catalog && params.catalog.length > 0
        ? params.catalog
        : env.isSupabaseConfigured
          ? []
          : (await import('@/data/jaipurData')).JAIPUR_CAFES;
    const limit = params.limit ?? 3;

    if (env.isBackendConfigured) {
      const response = await apiRequest<{
        recommendations: { cafe: BackendCafePayload; score: number; reasons: string[] }[];
        algorithm: string;
        data_basis: string;
      }>('/api/v1/ai/recommendations', {
        method: 'POST',
        body: {
          limit,
          preferred_localities: params.preferredLocalities ?? [],
          preferred_categories: params.preferredCategories ?? [],
          max_budget_inr: params.maxBudgetINR ?? null,
        },
      });
      return {
        recommendations: response.recommendations.map((rec) => ({
          cafe: hydrateCafePayload(rec.cafe, catalog),
          score: rec.score,
          reasons: rec.reasons,
        })),
        algorithm: response.algorithm,
        dataBasis: response.data_basis,
        mode: 'live',
      };
    }

    const prefLocs = new Set((params.preferredLocalities ?? []).map((l) => l.toLowerCase()));
    const prefCats = new Set((params.preferredCategories ?? []).map((c) => c.toLowerCase()));
    const favSet = new Set(params.favouriteIds ?? []);

    const favCafes = catalog.filter((c) => favSet.has(c.id));
    const favCats = new Set(favCafes.flatMap((c) => c.categories.map((cat) => cat.toLowerCase())));
    const favLocs = new Set(favCafes.map((c) => c.locality.toLowerCase()));

    const scored = catalog.map((cafe) => {
      const reasons: string[] = [];
      let score = 0;

      if (prefLocs.has(cafe.locality.toLowerCase())) {
        score += 0.25;
        reasons.push(`Located in your preferred locality (${cafe.locality}).`);
      } else if (!favSet.has(cafe.id) && favLocs.has(cafe.locality.toLowerCase())) {
        score += 0.14;
        reasons.push(`In ${cafe.locality}, near cafés you have saved.`);
      }

      const matchedCats = cafe.categories.filter((cat) => prefCats.has(cat.toLowerCase()));
      if (matchedCats.length > 0) {
        score += 0.25;
        reasons.push(`Matches your vibe preferences: ${matchedCats.slice(0, 2).join(', ')}.`);
      } else if (!favSet.has(cafe.id)) {
        const similarCats = cafe.categories.filter((cat) => favCats.has(cat.toLowerCase()));
        if (similarCats.length > 0) {
          score += 0.18;
          reasons.push(`Shares categories with your saved favourites (${similarCats[0]}).`);
        }
      }

      if (params.maxBudgetINR != null && cafe.priceForTwoINR <= params.maxBudgetINR) {
        score += 0.15;
        reasons.push(`Within your ₹${params.maxBudgetINR} budget (₹${cafe.priceForTwoINR} for two).`);
      }

      if (favSet.has(cafe.id)) {
        reasons.push('Already in your saved favourites.');
      }

      if (cafe.reviewCount > 0) {
        score += 0.1 * Math.min(1, cafe.rating / 5);
        reasons.push(`Rated ${cafe.rating.toFixed(1)}/5 across ${cafe.reviewCount} review(s).`);
      }

      if (reasons.length === 0) {
        reasons.push(`Listed café in ${cafe.locality}, Jaipur.`);
      }

      return {
        cafe,
        score: Math.min(1, Math.round(score * 1000) / 1000),
        reasons,
      };
    });

    scored.sort((a, b) => b.score - a.score);
    return {
      recommendations: scored.slice(0, limit),
      algorithm: 'Local preference & favourite similarity (connect FastAPI for TF-IDF)',
      dataBasis: 'Loaded café listings, saved favourites, and local preferences.',
      mode: 'fallback',
    };
  },

  // Module 3: Review Intelligence
  async getReviewIntelligence(
    cafeId: string,
    loadedReviews: CafeReview[]
  ): Promise<ReviewIntelligenceResult> {
    if (env.isBackendConfigured) {
      const res = await apiRequest<{
        cafe_id: string;
        total_reviews_analyzed: number;
        status: 'ready' | 'no_reviews';
        sentiment_counts: { positive: number; neutral: number; negative: number };
        positive_themes: string[];
        negative_themes: string[];
        common_complaints: string[];
        facility_feedback: {
          facility: string;
          mentions: number;
          positive_mentions: number;
          negative_mentions: number;
        }[];
        summary: string;
      }>(`/api/v1/ai/reviews/${encodeURIComponent(cafeId)}`);

      return {
        cafeId: res.cafe_id,
        totalReviewsAnalyzed: res.total_reviews_analyzed,
        status: res.status,
        sentimentCounts: res.sentiment_counts,
        positiveThemes: res.positive_themes,
        negativeThemes: res.negative_themes,
        commonComplaints: res.common_complaints,
        facilityFeedback: res.facility_feedback.map((f) => ({
          facility: f.facility,
          mentions: f.mentions,
          positiveMentions: f.positive_mentions,
          negativeMentions: f.negative_mentions,
        })),
        summary: res.summary,
        mode: 'live',
      };
    }

    return analyzeReviewsLocally(cafeId, loadedReviews);
  },

  // Module 5: Historical Crowd Estimation (never fabricates live crowd data)
  async getCrowdEstimate(
    cafeId: string,
    dayOfWeek: number,
    hour: number
  ): Promise<CrowdEstimationResult> {
    if (env.isBackendConfigured) {
      const res = await apiRequest<{
        cafe_id: string;
        status: 'estimated' | 'insufficient_data';
        is_estimate: true;
        disclaimer: string;
        observations_used: number;
        minimum_required: number;
        target_day_of_week: number;
        target_hour: number;
        estimated_crowd_level: 'quiet' | 'moderate' | 'busy' | 'packed' | null;
        estimated_noise_level: 'silent' | 'low' | 'conversational' | 'loud' | null;
        confidence: number | null;
        model_used: string | null;
      }>(`/api/v1/ai/crowd/${encodeURIComponent(cafeId)}`, {
        query: { day_of_week: dayOfWeek, hour },
      });

      return {
        cafeId: res.cafe_id,
        status: res.status,
        isEstimate: true,
        disclaimer: res.disclaimer,
        observationsUsed: res.observations_used,
        minimumRequired: res.minimum_required,
        targetDayOfWeek: res.target_day_of_week,
        targetHour: res.target_hour,
        estimatedCrowdLevel: res.estimated_crowd_level,
        estimatedNoiseLevel: res.estimated_noise_level,
        confidence: res.confidence,
        modelUsed: res.model_used,
        mode: 'live',
      };
    }

    return {
      cafeId,
      status: 'insufficient_data',
      isEstimate: true,
      disclaimer:
        'Insufficient historical data (0/10 observations). Connect the FastAPI service backed by crowd_observations to generate historical estimates (never live crowd measurements).',
      observationsUsed: 0,
      minimumRequired: 10,
      targetDayOfWeek: dayOfWeek,
      targetHour: hour,
      estimatedCrowdLevel: null,
      estimatedNoiseLevel: null,
      confidence: null,
      modelUsed: null,
      mode: 'fallback',
    };
  },
};
