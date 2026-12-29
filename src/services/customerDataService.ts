import { env } from '@/config/env';
import { DEFAULT_JAIPUR_CATEGORIES, DEFAULT_JAIPUR_LOCALITIES } from '@/data/jaipurTaxonomy';
import { apiRequest } from '@/services/apiClient';
import { supabase } from '@/services/supabaseClient';
import { deriveOpenStatusIST } from '@/utils/format';

async function loadSampleData() {
  return import('@/data/jaipurData');
}
import {
  calculateDistanceKm,
  hasValidJaipurCoordinates,
  JAIPUR_CENTER,
  validateJaipurCoordinates,
} from '@/utils/geo';
import type {
  Cafe,
  CafeCategory,
  CafeDetailBundle,
  CafeFilters,
  CafeLocality,
  CafeMenuItem,
  CafeOffer,
  CafePhoto,
  CafeReview,
  NotificationItem,
  PaginatedResponse,
  SearchHistoryItem,
} from '@/types';

export type DataSource = 'live' | 'sample';

export interface SourcedResult<T> {
  data: T;
  source: DataSource;
}

const SAMPLE_SEARCH_KEY = 'cafescape:sample_search_history';
const SAMPLE_REVIEWS_KEY = 'cafescape:sample_reviews';
const SAMPLE_REDEEMED_KEY = 'cafescape:sample_redemptions';
const SAMPLE_NOTIF_KEY = 'cafescape:sample_notifications';
const SAMPLE_PREFS_KEY = 'cafescape:sample_preferences';

export const AMBIENCE_OPTIONS = [
  'All',
  'Courtyard',
  'Rooftop',
  'Quiet',
  'Sunlit',
  'Acoustic',
  'Heritage',
] as const;

export const FACILITY_OPTIONS = [
  'All',
  'High-speed Wi-Fi',
  'Power outlets',
  'Courtyard seating',
  'Rooftop seating',
  'Parking',
  'Air conditioned',
  'Vegan options',
  'Silent zone',
] as const;

interface SupabaseCafeRow {
  id: string;
  slug: string;
  name: string;
  description: string;
  locality: string;
  address: string;
  latitude: number;
  longitude: number;
  price_for_two_inr: number;
  categories: string[];
  rating_avg: number;
  review_count: number;
  verification_status: Cafe['verificationStatus'];
  opening_hours: Record<string, unknown> | null;
}

function mapCafeRow(row: SupabaseCafeRow, origin?: { lat: number; lng: number }): Cafe {
  const lat = Number(row.latitude);
  const lng = Number(row.longitude);
  const ref = origin ?? { lat: JAIPUR_CENTER[0], lng: JAIPUR_CENTER[1] };
  const distanceKm = validateJaipurCoordinates(lat, lng).valid
    ? calculateDistanceKm(ref.lat, ref.lng, lat, lng)
    : 0;
  const { openUntil, isOpenNow } = deriveOpenStatusIST(row.opening_hours);
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    locality: row.locality,
    address: row.address,
    description: row.description,
    rating: Number(row.rating_avg ?? 0),
    reviewCount: Number(row.review_count ?? 0),
    distanceKm,
    categories: Array.isArray(row.categories) ? row.categories : [],
    facilities: [],
    priceForTwoINR: Number(row.price_for_two_inr),
    openUntil,
    isOpenNow,
    coverImage: '/images/cafe-half-light.png',
    gallery: ['/images/cafe-half-light.png'],
    coordinates: { lat, lng },
    verificationStatus: row.verification_status,
  };
}

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    if (raw) return JSON.parse(raw) as T;
  } catch {
    // Ignore storage read issues
  }
  return fallback;
}

function writeJson<T>(key: string, value: T): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage write issues
  }
}

export interface CustomerPreferencesForm {
  fullName: string;
  phone: string;
  city: string;
  preferredLocalities: string[];
  preferredVibes: string[];
  maxBudgetINR: number | null;
  emailOffersOptIn: boolean;
  reviewReplyAlerts: boolean;
}

export const customerDataService = {
  async listCafes(
    filters: Partial<CafeFilters> = {}
  ): Promise<SourcedResult<PaginatedResponse<Cafe>>> {
    const page = filters.page ?? 1;
    const pageSize = filters.pageSize ?? 6;

    // 1. Try FastAPI backend if configured
    if (env.isBackendConfigured) {
      const data = await apiRequest<PaginatedResponse<Cafe>>('/api/v1/cafes', {
        query: {
          q: filters.query,
          locality: filters.locality !== 'All' ? filters.locality : undefined,
          category: filters.category !== 'All' ? filters.category : undefined,
          ambience: filters.ambience !== 'All' ? filters.ambience : undefined,
          facility: filters.facility !== 'All' ? filters.facility : undefined,
          max_price: filters.maxPriceINR,
          min_rating: filters.minRating,
          open_now: filters.openNowOnly,
          sort: filters.sortBy,
          page,
          page_size: pageSize,
        },
      });
      return { data, source: 'live' };
    }

    // 2. Try Supabase directly when configured
    if (supabase) {
      let query = supabase
        .from('cafes')
        .select(
          'id, slug, name, description, locality, address, latitude, longitude, price_for_two_inr, categories, rating_avg, review_count, verification_status, opening_hours',
          { count: 'exact' }
        )
        .eq('verification_status', 'approved');

      const q = (filters.query ?? '').trim();
      if (q) {
        // Strip PostgREST filter syntax characters and LIKE wildcards
        const escaped = q.replace(/[%_,()."\\]/g, '').trim();
        if (escaped) {
          query = query.or(`name.ilike.%${escaped}%,locality.ilike.%${escaped}%,description.ilike.%${escaped}%`);
        }
      }
      if (filters.locality && filters.locality !== 'All') {
        const cleanLoc = filters.locality.trim().replace(/[%_,()."\\]/g, '');
        if (cleanLoc) {
          query = query.ilike('locality', `%${cleanLoc}%`);
        }
      }
      if (filters.category && filters.category !== 'All') {
        query = query.contains('categories', [filters.category]);
      }
      if (filters.maxPriceINR) {
        query = query.lte('price_for_two_inr', filters.maxPriceINR);
      }
      if (filters.minRating) {
        query = query.gte('rating_avg', filters.minRating);
      }

      switch (filters.sortBy) {
        case 'price_asc':
          query = query.order('price_for_two_inr', { ascending: true });
          break;
        case 'price_desc':
          query = query.order('price_for_two_inr', { ascending: false });
          break;
        default:
          query = query.order('rating_avg', { ascending: false });
      }

      // Apply DB-level range only when no secondary client-side filter is active;
      // otherwise filter first so total/totalPages stay accurate.
      const needsSecondaryFilter = Boolean(
        (filters.ambience && filters.ambience !== 'All') ||
        (filters.facility && filters.facility !== 'All') ||
        filters.openNowOnly
      );

      const from = (page - 1) * pageSize;
      const to = from + pageSize - 1;
      const { data, count, error } = needsSecondaryFilter
        ? await query
        : await query.range(from, to);
      if (error) throw new Error(error.message);

      const cafeIds = (data ?? []).map((r) => r.id);
      const photoMap = new Map<string, string>();
      const facilityMap = new Map<string, string[]>();

      if (cafeIds.length > 0) {
        const [{ data: photos }, { data: facs }] = await Promise.all([
          supabase.from('cafe_photos').select('cafe_id, public_url, is_cover').in('cafe_id', cafeIds),
          supabase.from('cafe_facilities').select('cafe_id, label, is_available').in('cafe_id', cafeIds),
        ]);
        for (const p of photos ?? []) {
          if (!photoMap.has(p.cafe_id) || p.is_cover) {
            photoMap.set(p.cafe_id, p.public_url);
          }
        }
        for (const f of facs ?? []) {
          if (f.is_available) {
            const list = facilityMap.get(f.cafe_id) ?? [];
            list.push(f.label);
            facilityMap.set(f.cafe_id, list);
          }
        }
      }

      let mapped = (data ?? []).map((row) => {
        const base = mapCafeRow(row as SupabaseCafeRow);
        const cover = photoMap.get(base.id);
        return {
          ...base,
          coverImage: cover ?? base.coverImage,
          gallery: cover ? [cover] : base.gallery,
          facilities: facilityMap.get(base.id) ?? [],
        };
      });

      if (filters.ambience && filters.ambience !== 'All') {
        const amb = filters.ambience.toLowerCase();
        mapped = mapped.filter(
          (c) =>
            c.description.toLowerCase().includes(amb) ||
            c.categories.some((cat) => cat.toLowerCase().includes(amb))
        );
      }
      if (filters.facility && filters.facility !== 'All') {
        mapped = mapped.filter((c) => c.facilities.includes(filters.facility!));
      }
      if (filters.openNowOnly) {
        mapped = mapped.filter((c) => c.isOpenNow);
      }

      const total = needsSecondaryFilter ? mapped.length : (count ?? mapped.length);
      const pageItems = needsSecondaryFilter ? mapped.slice(from, from + pageSize) : mapped;
      return {
        source: 'live',
        data: {
          items: pageItems,
          total,
          page,
          pageSize,
          totalPages: Math.max(1, Math.ceil(total / pageSize)),
        },
      };
    }

    // 3. Clearly labelled sample fallback when no backend/Supabase env vars exist
    const { JAIPUR_CAFES } = await loadSampleData();
    let results = [...JAIPUR_CAFES];
    const queryText = (filters.query ?? '').trim().toLowerCase();
    if (queryText) {
      results = results.filter(
        (c) =>
          c.name.toLowerCase().includes(queryText) ||
          c.locality.toLowerCase().includes(queryText) ||
          c.description.toLowerCase().includes(queryText) ||
          c.categories.some((cat) => cat.toLowerCase().includes(queryText))
      );
    }
    if (filters.locality && filters.locality !== 'All') {
      const locNeedle = filters.locality.trim().toLowerCase();
      results = results.filter((c) => c.locality.toLowerCase().includes(locNeedle));
    }
    if (filters.category && filters.category !== 'All') {
      results = results.filter((c) => c.categories.includes(filters.category!));
    }
    if (filters.ambience && filters.ambience !== 'All') {
      const amb = filters.ambience.toLowerCase();
      results = results.filter(
        (c) =>
          c.description.toLowerCase().includes(amb) ||
          c.categories.some((cat) => cat.toLowerCase().includes(amb))
      );
    }
    if (filters.facility && filters.facility !== 'All') {
      results = results.filter((c) => c.facilities.includes(filters.facility!));
    }
    if (filters.maxPriceINR) {
      results = results.filter((c) => c.priceForTwoINR <= filters.maxPriceINR!);
    }
    if (filters.minRating) {
      results = results.filter((c) => c.rating >= filters.minRating!);
    }
    if (filters.openNowOnly) {
      results = results.filter((c) => c.isOpenNow);
    }

    switch (filters.sortBy) {
      case 'rating':
        results.sort((a, b) => b.rating - a.rating);
        break;
      case 'price_asc':
        results.sort((a, b) => a.priceForTwoINR - b.priceForTwoINR);
        break;
      case 'price_desc':
        results.sort((a, b) => b.priceForTwoINR - a.priceForTwoINR);
        break;
      case 'distance':
        results.sort((a, b) => a.distanceKm - b.distanceKm);
        break;
      default:
        results.sort((a, b) => (b.aiMatchScore ?? 0) - (a.aiMatchScore ?? 0));
    }

    const start = (page - 1) * pageSize;
    return {
      source: 'sample',
      data: {
        items: results.slice(start, start + pageSize),
        total: results.length,
        page,
        pageSize,
        totalPages: Math.max(1, Math.ceil(results.length / pageSize)),
      },
    };
  },

  async listCafesNearby(params: {
    lat: number;
    lng: number;
    radiusKm: number | null;
    query?: string;
    locality?: string;
    category?: string;
    facility?: string;
    maxPriceINR?: number | null;
    minRating?: number | null;
    verifiedOnly?: boolean;
  }): Promise<SourcedResult<Cafe[]>> {
    const check = validateJaipurCoordinates(params.lat, params.lng);
    if (!check.valid) {
      throw new Error(check.error || 'Selected search point is outside the Jaipur service area.');
    }

    const effectiveRadius = params.radiusKm ?? 80;

    if (supabase) {
      const { data, error } = await supabase.rpc('cafes_within_radius', {
        p_lat: params.lat,
        p_lng: params.lng,
        p_radius_km: effectiveRadius,
        p_locality: params.locality?.trim() || null,
        p_query: params.query?.trim() || null,
        p_category: params.category && params.category !== 'All' ? params.category : null,
        p_max_price: params.maxPriceINR ?? null,
        p_min_rating: params.minRating ?? null,
        p_include_unverified: !params.verifiedOnly,
        p_limit: 200,
      });

      if (error) {
        const isMissingRpc =
          error.code === 'PGRST202' ||
          error.message.toLowerCase().includes('could not find the function') ||
          error.message.toLowerCase().includes('does not exist');
        if (!isMissingRpc) {
          throw new Error(error.message);
        }
      } else if (Array.isArray(data)) {
        const rows = data as (SupabaseCafeRow & { distance_km?: number })[];
        const cafeIds = rows.map((r) => r.id);
        const photoMap = new Map<string, string>();
        const facilityMap = new Map<string, string[]>();

        if (cafeIds.length > 0) {
          const [{ data: photos }, { data: facs }] = await Promise.all([
            supabase.from('cafe_photos').select('cafe_id, public_url, is_cover').in('cafe_id', cafeIds),
            supabase.from('cafe_facilities').select('cafe_id, label, is_available').in('cafe_id', cafeIds),
          ]);
          for (const p of photos ?? []) {
            if (!photoMap.has(p.cafe_id) || p.is_cover) {
              photoMap.set(p.cafe_id, p.public_url);
            }
          }
          for (const f of facs ?? []) {
            if (f.is_available) {
              const list = facilityMap.get(f.cafe_id) ?? [];
              list.push(f.label);
              facilityMap.set(f.cafe_id, list);
            }
          }
        }

        let mapped = rows
          .map((row) => {
            const base = mapCafeRow(row, { lat: params.lat, lng: params.lng });
            const cover = photoMap.get(base.id);
            return {
              ...base,
              distanceKm:
                typeof row.distance_km === 'number'
                  ? Number(row.distance_km)
                  : base.distanceKm,
              coverImage: cover ?? base.coverImage,
              gallery: cover ? [cover] : base.gallery,
              facilities: facilityMap.get(base.id) ?? [],
            };
          })
          .filter(hasValidJaipurCoordinates);

        if (params.facility && params.facility !== 'All') {
          mapped = mapped.filter((c) => c.facilities.includes(params.facility!));
        }
        if (params.verifiedOnly) {
          mapped = mapped.filter((c) => c.verificationStatus === 'approved');
        }
        return { source: 'live', data: mapped };
      }

      const fallbackRes = await this.listCafes({
        query: params.query,
        locality: params.locality || 'All',
        category: params.category || 'All',
        facility: params.facility || 'All',
        maxPriceINR: params.maxPriceINR ?? null,
        minRating: params.minRating ?? null,
        pageSize: 200,
      });

      const computed = fallbackRes.data.items
        .filter(hasValidJaipurCoordinates)
        .map((c) => ({
          ...c,
          distanceKm: calculateDistanceKm(
            params.lat,
            params.lng,
            c.coordinates.lat,
            c.coordinates.lng
          ),
        }))
        .filter((c) => params.radiusKm == null || c.distanceKm <= params.radiusKm)
        .filter((c) => !params.verifiedOnly || c.verificationStatus === 'approved')
        .sort((a, b) => a.distanceKm - b.distanceKm);

      return { source: fallbackRes.source, data: computed };
    }

    // Sample fallback mode
    const { JAIPUR_CAFES } = await loadSampleData();
    const q = (params.query ?? '').trim().toLowerCase();
    const loc = (params.locality ?? '').trim().toLowerCase();
    const filtered = JAIPUR_CAFES.filter(hasValidJaipurCoordinates)
      .map((c) => ({
        ...c,
        distanceKm: calculateDistanceKm(
          params.lat,
          params.lng,
          c.coordinates.lat,
          c.coordinates.lng
        ),
      }))
      .filter((c) => params.radiusKm == null || c.distanceKm <= params.radiusKm)
      .filter((c) => !loc || c.locality.toLowerCase().includes(loc))
      .filter(
        (c) =>
          !q ||
          c.name.toLowerCase().includes(q) ||
          c.locality.toLowerCase().includes(q) ||
          c.address.toLowerCase().includes(q) ||
          c.description.toLowerCase().includes(q)
      )
      .filter(
        (c) =>
          !params.category ||
          params.category === 'All' ||
          c.categories.includes(params.category)
      )
      .filter(
        (c) =>
          !params.facility ||
          params.facility === 'All' ||
          c.facilities.includes(params.facility)
      )
      .filter((c) => !params.maxPriceINR || c.priceForTwoINR <= params.maxPriceINR)
      .filter((c) => !params.minRating || c.rating >= params.minRating)
      .filter((c) => !params.verifiedOnly || c.verificationStatus === 'approved')
      .sort((a, b) => a.distanceKm - b.distanceKm);

    return { source: 'sample', data: filtered };
  },

  async getCafeDetails(slug: string): Promise<SourcedResult<CafeDetailBundle | null>> {
    if (supabase) {
      // Explicit public columns only — never request KYC/compliance fields (FSSAI, GST, verification_doc_url)
      const { data: cafeRow, error } = await supabase
        .from('cafes')
        .select(
          'id, slug, name, description, locality, address, pin_code, latitude, longitude, phone, website_url, opening_hours, price_for_two_inr, categories, rating_avg, review_count, verification_status, is_featured'
        )
        .eq('slug', slug)
        .maybeSingle();
      if (error) throw new Error(error.message);
      if (!cafeRow) return { source: 'live', data: null };

      const cafeId = cafeRow.id as string;
      const [photosRes, menusRes, catsRes, facsRes, offersRes, reviewsRes, responsesRes] =
        await Promise.all([
          supabase.from('cafe_photos').select('*').eq('cafe_id', cafeId).order('sort_order'),
          supabase.from('cafe_menus').select('*').eq('cafe_id', cafeId).eq('is_available', true),
          supabase.from('menu_categories').select('id, name').eq('cafe_id', cafeId),
          supabase.from('cafe_facilities').select('*').eq('cafe_id', cafeId).eq('is_available', true),
          supabase
            .from('offers')
            .select('*')
            .eq('cafe_id', cafeId)
            .eq('status', 'active')
            .gt('ends_at', new Date().toISOString()),
          supabase
            .from('reviews')
            .select('id, cafe_id, user_id, rating, comment, created_at')
            .eq('cafe_id', cafeId)
            .eq('status', 'published')
            .order('created_at', { ascending: false }),
          supabase.from('review_responses').select('review_id, response_text').eq('cafe_id', cafeId),
        ]);

      const authorIds = Array.from(
        new Set((reviewsRes.data ?? []).map((r) => String(r.user_id)).filter(Boolean))
      );
      const authorNameMap = new Map<string, string>();
      if (authorIds.length > 0) {
        const { data: authorRows } = await supabase.rpc('get_public_author_names', {
          p_user_ids: authorIds,
        });
        for (const a of (authorRows ?? []) as { user_id: string; full_name: string }[]) {
          authorNameMap.set(String(a.user_id), String(a.full_name));
        }
      }

      const catNameMap = new Map((catsRes.data ?? []).map((c) => [c.id as string, c.name as string]));
      const replyMap = new Map(
        (responsesRes.data ?? []).map((r) => [r.review_id as string, r.response_text as string])
      );

      const photos: CafePhoto[] = (photosRes.data ?? []).map((p) => ({
        id: p.id as string,
        url: p.public_url as string,
        caption: (p.caption as string) || '',
        category: (p.photo_group as CafePhoto['category']) || 'Interior',
        isCover: Boolean(p.is_cover),
        uploadedAt: p.created_at as string,
      }));

      const facilities = (facsRes.data ?? []).map((f) => f.label as string);
      const cafe = mapCafeRow(cafeRow as SupabaseCafeRow);
      cafe.facilities = facilities;
      if (photos.length > 0) {
        cafe.coverImage = photos.find((p) => p.isCover)?.url ?? photos[0].url;
        cafe.gallery = photos.map((p) => p.url);
      }

      const menus: CafeMenuItem[] = (menusRes.data ?? []).map((m) => ({
        id: m.id as string,
        cafeId,
        name: m.name as string,
        category: (catNameMap.get(m.menu_category_id as string) ?? 'Pour-Over') as CafeMenuItem['category'],
        description: (m.description as string) || '',
        priceINR: Number(m.price_inr),
        isVeg: Boolean(m.is_veg),
        isAvailable: Boolean(m.is_available),
        isSignature: Boolean(m.is_signature),
      }));

      const offers: CafeOffer[] = (offersRes.data ?? []).map((o) => ({
        id: o.id as string,
        cafeId,
        cafeName: cafe.name,
        locality: cafe.locality,
        code: o.code as string,
        title: o.title as string,
        description: (o.description as string) || '',
        discountLabel:
          o.discount_type === 'percentage' ? `${o.discount_value}% off` : `₹${o.discount_value} off`,
        validUntil: o.ends_at as string,
        status: o.status as CafeOffer['status'],
      }));

      const reviews: CafeReview[] = (reviewsRes.data ?? []).map((r) => {
        const author = authorNameMap.get(String(r.user_id)) || 'CafeScape guest';
        return {
          id: r.id as string,
          cafeId,
          cafeName: cafe.name,
          authorName: author,
          authorInitials: author
            .split(' ')
            .map((p) => p[0])
            .join('')
            .slice(0, 2)
            .toUpperCase(),
          rating: Number(r.rating),
          comment: r.comment as string,
          createdAt: r.created_at as string,
          ownerReply: replyMap.get(r.id as string),
        };
      });

      return { source: 'live', data: { cafe, photos, menus, facilities, offers, reviews } };
    }

    const { INITIAL_MENU_ITEMS, INITIAL_OFFERS, INITIAL_PHOTOS, INITIAL_REVIEWS, JAIPUR_CAFES } =
      await loadSampleData();
    const found = JAIPUR_CAFES.find((c) => c.slug === slug) ?? null;
    if (!found) return { source: 'sample', data: null };

    const storedReviews = readJson<CafeReview[]>(SAMPLE_REVIEWS_KEY, INITIAL_REVIEWS);
    return {
      source: 'sample',
      data: {
        cafe: found,
        photos: found.gallery.map((url, idx) => ({
          id: `${found.id}-p-${idx}`,
          url,
          caption: INITIAL_PHOTOS[idx % INITIAL_PHOTOS.length]?.caption ?? found.name,
          category: 'Interior',
          isCover: idx === 0,
          uploadedAt: '2026-12-01',
        })),
        menus: INITIAL_MENU_ITEMS,
        facilities: found.facilities,
        offers: INITIAL_OFFERS.filter((o) => o.cafeId === found.id),
        reviews: storedReviews.filter((r) => r.cafeId === found.id),
      },
    };
  },

  async listFavourites(userId: string): Promise<SourcedResult<string[]>> {
    if (supabase && userId) {
      const { data, error } = await supabase
        .from('favourites')
        .select('cafe_id')
        .eq('user_id', userId);
      if (error) throw new Error(error.message);
      return { source: 'live', data: (data ?? []).map((r) => r.cafe_id as string) };
    }
    return {
      source: 'sample',
      data: readJson<string[]>('cafescape:favourites', ['cafe-half-light', 'cafe-curious-life']),
    };
  },

  async setFavourite(userId: string, cafeId: string, save: boolean): Promise<DataSource> {
    if (supabase && userId) {
      if (save) {
        const { error } = await supabase
          .from('favourites')
          .insert({ user_id: userId, cafe_id: cafeId });
        if (error && !error.message.includes('duplicate')) throw new Error(error.message);
      } else {
        const { error } = await supabase
          .from('favourites')
          .delete()
          .eq('user_id', userId)
          .eq('cafe_id', cafeId);
        if (error) throw new Error(error.message);
      }
      return 'live';
    }
    return 'sample';
  },

  async submitReview(params: {
    userId: string;
    authorName: string;
    cafeId: string;
    cafeName: string;
    rating: number;
    comment: string;
  }): Promise<SourcedResult<CafeReview>> {
    const trimmed = params.comment.trim();
    if (params.rating < 1 || params.rating > 5) {
      throw new Error('Select a rating between 1 and 5.');
    }
    if (trimmed.length < 5 || trimmed.length > 2000) {
      throw new Error('Review must be between 5 and 2,000 characters.');
    }

    if (supabase && params.userId) {
      const { data, error } = await supabase
        .from('reviews')
        .upsert(
          {
            cafe_id: params.cafeId,
            user_id: params.userId,
            rating: params.rating,
            comment: trimmed,
            status: 'published',
          },
          { onConflict: 'cafe_id,user_id' }
        )
        .select('id, cafe_id, rating, comment, created_at')
        .single();
      if (error) throw new Error(error.message);
      return {
        source: 'live',
        data: {
          id: data.id as string,
          cafeId: data.cafe_id as string,
          cafeName: params.cafeName,
          authorName: params.authorName,
          authorInitials: params.authorName
            .split(' ')
            .map((p) => p[0])
            .join('')
            .slice(0, 2)
            .toUpperCase(),
          rating: Number(data.rating),
          comment: data.comment as string,
          createdAt: data.created_at as string,
        },
      };
    }

    const next: CafeReview = {
      id: `rev-${Date.now()}`,
      cafeId: params.cafeId,
      cafeName: params.cafeName,
      authorName: params.authorName,
      authorInitials: params.authorName.slice(0, 2).toUpperCase(),
      rating: params.rating,
      comment: trimmed,
      createdAt: new Date().toISOString(),
    };
    const { INITIAL_REVIEWS } = await loadSampleData();
    const all = readJson<CafeReview[]>(SAMPLE_REVIEWS_KEY, INITIAL_REVIEWS);
    writeJson(SAMPLE_REVIEWS_KEY, [next, ...all]);
    return { source: 'sample', data: next };
  },

  async listMyReviews(userId: string): Promise<SourcedResult<CafeReview[]>> {
    if (supabase && userId) {
      const { data, error } = await supabase
        .from('reviews')
        .select('id, cafe_id, rating, comment, created_at, cafes(name)')
        .eq('user_id', userId)
        .order('created_at', { ascending: false });
      if (error) throw new Error(error.message);
      return {
        source: 'live',
        data: (data ?? []).map((r) => {
          const rawCafe = r.cafes as { name?: string } | { name?: string }[] | null;
          const cafeName = Array.isArray(rawCafe) ? rawCafe[0]?.name : rawCafe?.name;
          return {
            id: r.id as string,
            cafeId: r.cafe_id as string,
            cafeName: cafeName || 'Jaipur café',
            authorName: 'You',
            authorInitials: 'ME',
            rating: Number(r.rating),
            comment: r.comment as string,
            createdAt: r.created_at as string,
          };
        }),
      };
    }
    const { INITIAL_REVIEWS } = await loadSampleData();
    return {
      source: 'sample',
      data: readJson<CafeReview[]>(SAMPLE_REVIEWS_KEY, INITIAL_REVIEWS.slice(0, 2)),
    };
  },

  async updateReview(reviewId: string, rating: number, comment: string): Promise<DataSource> {
    if (supabase) {
      const { error } = await supabase
        .from('reviews')
        .update({ rating, comment: comment.trim() })
        .eq('id', reviewId);
      if (error) throw new Error(error.message);
      return 'live';
    }
    const { INITIAL_REVIEWS } = await loadSampleData();
    const all = readJson<CafeReview[]>(SAMPLE_REVIEWS_KEY, INITIAL_REVIEWS);
    writeJson(
      SAMPLE_REVIEWS_KEY,
      all.map((r) => (r.id === reviewId ? { ...r, rating, comment: comment.trim() } : r))
    );
    return 'sample';
  },

  async deleteReview(reviewId: string): Promise<DataSource> {
    if (supabase) {
      const { error } = await supabase.from('reviews').delete().eq('id', reviewId);
      if (error) throw new Error(error.message);
      return 'live';
    }
    const { INITIAL_REVIEWS } = await loadSampleData();
    const all = readJson<CafeReview[]>(SAMPLE_REVIEWS_KEY, INITIAL_REVIEWS);
    writeJson(
      SAMPLE_REVIEWS_KEY,
      all.filter((r) => r.id !== reviewId)
    );
    return 'sample';
  },

  async listOffers(): Promise<SourcedResult<CafeOffer[]>> {
    if (supabase) {
      const { data, error } = await supabase
        .from('offers')
        .select('id, cafe_id, code, title, description, discount_type, discount_value, ends_at, status, cafes(name, locality)')
        .eq('status', 'active')
        .gt('ends_at', new Date().toISOString())
        .order('ends_at', { ascending: true });
      if (error) throw new Error(error.message);
      return {
        source: 'live',
        data: (data ?? []).map((o) => {
          const rawCafe = o.cafes as { name?: string; locality?: string } | { name?: string; locality?: string }[] | null;
          const cafe = Array.isArray(rawCafe) ? rawCafe[0] : rawCafe;
          return {
            id: o.id as string,
            cafeId: o.cafe_id as string,
            cafeName: cafe?.name || 'Jaipur café',
            locality: cafe?.locality || 'Jaipur',
            code: o.code as string,
            title: o.title as string,
            description: (o.description as string) || '',
            discountLabel:
              o.discount_type === 'percentage' ? `${o.discount_value}% off` : `₹${o.discount_value} off`,
            validUntil: o.ends_at as string,
            status: o.status as CafeOffer['status'],
          };
        }),
      };
    }
    const { INITIAL_OFFERS } = await loadSampleData();
    return { source: 'sample', data: INITIAL_OFFERS };
  },

  async listActiveCategories(): Promise<SourcedResult<CafeCategory[]>> {
    if (supabase) {
      const { data, error } = await supabase
        .from('cafe_categories')
        .select('id, name, slug, description, icon_name')
        .eq('is_active', true)
        .order('sort_order', { ascending: true });
      if (error) throw new Error(error.message);
      return {
        source: 'live',
        data: (data ?? []).map((c) => ({
          id: String(c.id),
          name: String(c.name),
          slug: String(c.slug),
          description: String(c.description ?? ''),
          cafeCount: 0,
          iconName: (String(c.icon_name ?? 'coffee') as CafeCategory['iconName']),
        })),
      };
    }
    return { source: 'sample', data: DEFAULT_JAIPUR_CATEGORIES };
  },

  async listActiveLocalities(): Promise<SourcedResult<CafeLocality[]>> {
    if (supabase) {
      const { data, error } = await supabase
        .from('jaipur_localities')
        .select('id, name, slug, pin_code, description, latitude, longitude')
        .eq('is_active', true)
        .order('name', { ascending: true });
      if (error) throw new Error(error.message);
      return {
        source: 'live',
        data: (data ?? []).map((l) => ({
          id: String(l.id),
          name: String(l.name),
          slug: String(l.slug),
          pinCode: String(l.pin_code),
          cafeCount: 0,
          description: String(l.description ?? ''),
          lat: Number(l.latitude),
          lng: Number(l.longitude),
        })),
      };
    }
    return { source: 'sample', data: DEFAULT_JAIPUR_LOCALITIES };
  },

  async listRedeemedOfferIds(userId: string): Promise<string[]> {
    if (supabase) {
      if (!userId) return [];
      const { data, error } = await supabase
        .from('offer_redemptions')
        .select('offer_id')
        .eq('user_id', userId);
      if (error) throw new Error(error.message);
      return (data ?? []).map((r) => r.offer_id as string);
    }
    return readJson<string[]>(SAMPLE_REDEEMED_KEY, []);
  },

  async redeemOffer(userId: string, offer: CafeOffer): Promise<DataSource> {
    if (supabase && userId) {
      const { error } = await supabase.rpc('redeem_offer', { p_offer_id: offer.id });
      if (error) throw new Error(error.message);
      return 'live';
    }
    const existing = readJson<string[]>(SAMPLE_REDEEMED_KEY, []);
    if (!existing.includes(offer.id)) {
      writeJson(SAMPLE_REDEEMED_KEY, [...existing, offer.id]);
    }
    return 'sample';
  },

  async listNotifications(userId: string): Promise<SourcedResult<NotificationItem[]>> {
    if (supabase && userId) {
      const { data, error } = await supabase
        .from('notifications')
        .select('id, title, message, category, read_at, created_at')
        .eq('user_id', userId)
        .order('created_at', { ascending: false });
      if (error) throw new Error(error.message);
      return {
        source: 'live',
        data: (data ?? []).map((n) => ({
          id: n.id as string,
          title: n.title as string,
          message: n.message as string,
          category: (n.category as NotificationItem['category']) || 'system',
          read: Boolean(n.read_at),
          createdAt: n.created_at as string,
        })),
      };
    }
    const { INITIAL_NOTIFICATIONS } = await loadSampleData();
    return {
      source: 'sample',
      data: readJson<NotificationItem[]>(SAMPLE_NOTIF_KEY, INITIAL_NOTIFICATIONS),
    };
  },

  async markNotificationRead(id: string): Promise<void> {
    if (supabase) {
      const { error } = await supabase
        .from('notifications')
        .update({ read_at: new Date().toISOString() })
        .eq('id', id);
      if (error) throw new Error(error.message);
      return;
    }
    const { INITIAL_NOTIFICATIONS } = await loadSampleData();
    const items = readJson<NotificationItem[]>(SAMPLE_NOTIF_KEY, INITIAL_NOTIFICATIONS);
    writeJson(
      SAMPLE_NOTIF_KEY,
      items.map((n) => (n.id === id ? { ...n, read: true } : n))
    );
  },

  async markAllNotificationsRead(userId: string): Promise<void> {
    if (supabase && userId) {
      const { error } = await supabase
        .from('notifications')
        .update({ read_at: new Date().toISOString() })
        .eq('user_id', userId)
        .is('read_at', null);
      if (error) throw new Error(error.message);
      return;
    }
    const { INITIAL_NOTIFICATIONS } = await loadSampleData();
    const items = readJson<NotificationItem[]>(SAMPLE_NOTIF_KEY, INITIAL_NOTIFICATIONS);
    writeJson(
      SAMPLE_NOTIF_KEY,
      items.map((n) => ({ ...n, read: true }))
    );
  },

  async getProfileAndPreferences(
    userId: string,
    fallbackName: string
  ): Promise<SourcedResult<CustomerPreferencesForm>> {
    if (supabase && userId) {
      const [{ data: prof }, { data: pref }] = await Promise.all([
        supabase.from('profiles').select('full_name, phone, city').eq('id', userId).maybeSingle(),
        supabase.from('user_preferences').select('*').eq('user_id', userId).maybeSingle(),
      ]);
      return {
        source: 'live',
        data: {
          fullName: (prof?.full_name as string) ?? fallbackName,
          phone: (prof?.phone as string) ?? '',
          city: (prof?.city as string) ?? 'Jaipur',
          preferredLocalities: (pref?.preferred_localities as string[]) ?? [],
          preferredVibes: (pref?.preferred_vibes as string[]) ?? [],
          maxBudgetINR: pref?.max_budget_inr ? Number(pref.max_budget_inr) : null,
          emailOffersOptIn: Boolean(pref?.email_offers_opt_in ?? true),
          reviewReplyAlerts: Boolean(pref?.review_reply_alerts ?? true),
        },
      };
    }
    return {
      source: 'sample',
      data: readJson<CustomerPreferencesForm>(SAMPLE_PREFS_KEY, {
        fullName: fallbackName,
        phone: '',
        city: 'Jaipur',
        preferredLocalities: ['C-Scheme', 'Bani Park'],
        preferredVibes: ['Specialty Coffee', 'Work Friendly'],
        maxBudgetINR: 600,
        emailOffersOptIn: true,
        reviewReplyAlerts: true,
      }),
    };
  },

  async saveProfileAndPreferences(
    userId: string,
    form: CustomerPreferencesForm
  ): Promise<DataSource> {
    const cleanName = form.fullName.trim();
    if (cleanName.length < 2) {
      throw new Error('Full name must be at least 2 characters.');
    }
    if (form.phone && !/^\+?[0-9\s-]{7,16}$/.test(form.phone)) {
      throw new Error('Enter a valid phone number.');
    }
    if (supabase && userId) {
      const [{ error: pErr }, { error: prefErr }] = await Promise.all([
        supabase
          .from('profiles')
          .update({ full_name: cleanName, phone: form.phone || null, city: form.city.trim() || 'Jaipur' })
          .eq('id', userId),
        supabase.from('user_preferences').upsert({
          user_id: userId,
          preferred_localities: form.preferredLocalities,
          preferred_vibes: form.preferredVibes,
          max_budget_inr: form.maxBudgetINR,
          email_offers_opt_in: form.emailOffersOptIn,
          review_reply_alerts: form.reviewReplyAlerts,
        }),
      ]);
      if (pErr) throw new Error(pErr.message);
      if (prefErr) throw new Error(prefErr.message);
      return 'live';
    }
    writeJson(SAMPLE_PREFS_KEY, { ...form, fullName: cleanName });
    return 'sample';
  },

  async listSearchHistory(userId?: string): Promise<SourcedResult<SearchHistoryItem[]>> {
    if (supabase && userId) {
      const { data, error } = await supabase
        .from('search_history')
        .select('id, query_text, filters_json, result_count, created_at')
        .eq('user_id', userId)
        .order('created_at', { ascending: false })
        .limit(10);
      if (error) throw new Error(error.message);
      return {
        source: 'live',
        data: (data ?? []).map((s) => ({
          id: s.id as string,
          queryText: s.query_text as string,
          filters: (s.filters_json as Partial<CafeFilters>) ?? {},
          resultCount: Number(s.result_count ?? 0),
          createdAt: s.created_at as string,
        })),
      };
    }
    return { source: 'sample', data: readJson<SearchHistoryItem[]>(SAMPLE_SEARCH_KEY, []) };
  },

  async recordSearch(
    userId: string | undefined,
    queryText: string,
    filters: Partial<CafeFilters>,
    resultCount: number
  ): Promise<void> {
    const clean = queryText.trim();
    if (!clean) return;
    if (supabase && userId) {
      await supabase.from('search_history').insert({
        user_id: userId,
        query_text: clean.slice(0, 400),
        filters_json: filters,
        result_count: resultCount,
      });
      return;
    }
    const existing = readJson<SearchHistoryItem[]>(SAMPLE_SEARCH_KEY, []).filter(
      (i) => i.queryText.toLowerCase() !== clean.toLowerCase()
    );
    const next: SearchHistoryItem = {
      id: `sh-${Date.now()}`,
      queryText: clean,
      filters,
      resultCount,
      createdAt: new Date().toISOString(),
    };
    writeJson(SAMPLE_SEARCH_KEY, [next, ...existing].slice(0, 10));
  },

  async deleteSearchHistoryItem(id: string): Promise<void> {
    if (supabase) {
      const { error } = await supabase.from('search_history').delete().eq('id', id);
      if (error) throw new Error(error.message);
      return;
    }
    const existing = readJson<SearchHistoryItem[]>(SAMPLE_SEARCH_KEY, []);
    writeJson(
      SAMPLE_SEARCH_KEY,
      existing.filter((i) => i.id !== id)
    );
  },

  async clearSearchHistory(userId?: string): Promise<void> {
    if (supabase && userId) {
      const { error } = await supabase.from('search_history').delete().eq('user_id', userId);
      if (error) throw new Error(error.message);
      return;
    }
    writeJson(SAMPLE_SEARCH_KEY, []);
  },
};
