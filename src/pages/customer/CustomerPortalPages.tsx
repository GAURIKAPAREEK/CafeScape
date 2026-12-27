import React, { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Check, LocateFixed, Navigation, Pencil, Send, Tag, Trash2, X } from 'lucide-react';
import {
  Button,
  CafeCard,
  Card,
  ConfirmModal,
  DataTable,
  Modal,
  SampleDataNotice,
  TextAreaField,
  TextField,
  useToast,
  ViewStateBoundary,
} from '@/components/ui';
import { JaipurCafeMap } from '@/components/maps/JaipurCafeMap';
import { useAuth } from '@/context/AuthContext';
import { useCompare } from '@/context/CompareContext';
import { useFavourites } from '@/context/FavouritesContext';
import { env } from '@/config/env';
import { DEFAULT_JAIPUR_CATEGORIES, DEFAULT_JAIPUR_LOCALITIES } from '@/data/jaipurTaxonomy';
import { aiService } from '@/services/aiService';
import {
  customerDataService,
  type CustomerPreferencesForm,
  type DataSource,
} from '@/services/customerDataService';
import type { AsyncViewStatus, Cafe, CafeOffer, CafeReview, NotificationItem, SearchHistoryItem } from '@/types';
import { formatDateShort, formatINR } from '@/utils/format';
import {
  buildDirectionsUrls,
  formatDistanceKm,
  isVerifiedCafe,
  JAIPUR_CENTER,
  JAIPUR_ZONE_ANCHORS,
  validateJaipurCoordinates,
} from '@/utils/geo';

export function AiFinderPage() {
  const [searchParams] = useSearchParams();
  const { favouriteIds, isFavourite, toggleFavourite } = useFavourites();
  const [prompt, setPrompt] = useState(searchParams.get('prompt') ?? '');
  const [loading, setLoading] = useState(false);
  const [summary, setSummary] = useState('');
  const [finderMode, setFinderMode] = useState<'live' | 'fallback'>('fallback');
  const [extractedFilters, setExtractedFilters] = useState<{
    location: string | null;
    maxPriceINR: number | null;
    minPriceINR: number | null;
    ambience: string[];
    facilities: string[];
    purpose: string | null;
    category: string | null;
  } | null>(null);
  const [catalog, setCatalog] = useState<Cafe[]>([]);
  const [matches, setMatches] = useState<Cafe[]>([]);
  const [recommendations, setRecommendations] = useState<
    { cafe: Cafe; score: number; reasons: string[] }[]
  >([]);
  const [recAlgorithm, setRecAlgorithm] = useState('');

  useEffect(() => {
    let active = true;
    const initialPrompt = (searchParams.get('prompt') ?? '').trim();
    void customerDataService.listCafes({ pageSize: 50 }).then(async (res) => {
      if (!active) return;
      const allCafes = res.data.items;
      setCatalog(allCafes);
      if (initialPrompt) {
        setLoading(true);
        try {
          const result = await aiService.findCafesByPrompt(initialPrompt, allCafes);
          if (active) {
            setSummary(result.summary);
            setFinderMode(result.mode);
            setExtractedFilters(result.extractedFilters);
            setMatches(result.cafes);
          }
        } finally {
          if (active) setLoading(false);
        }
      } else {
        setMatches(allCafes.slice(0, 3));
      }
      const recRes = await aiService.getRecommendations({
        catalog: allCafes,
        favouriteIds,
        limit: 3,
      });
      if (!active) return;
      setRecommendations(recRes.recommendations);
      setRecAlgorithm(recRes.algorithm);
    });
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [favouriteIds.length]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!prompt.trim()) return;
    setLoading(true);
    try {
      const result = await aiService.findCafesByPrompt(prompt, catalog.length > 0 ? catalog : undefined);
      setSummary(result.summary);
      setFinderMode(result.mode);
      setExtractedFilters(result.extractedFilters);
      setMatches(result.cafes);
    } finally {
      setLoading(false);
    }
  };

  const activeFilterParts: string[] = [];
  if (extractedFilters?.location) activeFilterParts.push(`Locality: ${extractedFilters.location}`);
  if (extractedFilters?.minPriceINR != null || extractedFilters?.maxPriceINR != null) {
    if (extractedFilters.minPriceINR != null && extractedFilters.maxPriceINR != null) {
      activeFilterParts.push(`Budget: ₹${extractedFilters.minPriceINR}–₹${extractedFilters.maxPriceINR}`);
    } else if (extractedFilters.maxPriceINR != null) {
      activeFilterParts.push(`Max budget: ₹${extractedFilters.maxPriceINR}`);
    }
  }
  if (extractedFilters && extractedFilters.ambience.length > 0) {
    activeFilterParts.push(`Ambience: ${extractedFilters.ambience.join(', ')}`);
  }
  if (extractedFilters && extractedFilters.facilities.length > 0) {
    activeFilterParts.push(`Facilities: ${extractedFilters.facilities.join(', ')}`);
  }
  if (extractedFilters?.purpose) activeFilterParts.push(`Purpose: ${extractedFilters.purpose.replace('_', ' ')}`);

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 flex flex-col gap-8">
      <div>
        <h1 className="font-headline text-3xl sm:text-4xl text-deep-espresso">AI Café Finder</h1>
        <p className="text-sm text-text-muted mt-1">
          Describe the vibe, work needs, budget, or Jaipur locality you want.
        </p>
      </div>

      <SampleDataNotice
        source={finderMode === 'live' ? 'live' : 'sample'}
        message="Running deterministic filter extraction over loaded Jaipur listings until the FastAPI AI backend (VITE_API_BASE_URL) is connected."
      />

      <Card className="p-6">
        <form onSubmit={(e) => void handleSubmit(e)} className="flex flex-col sm:flex-row gap-3 items-end">
          <TextField
            label="What are you looking for today?"
            placeholder="e.g. Find a quiet café in Vaishali Nagar under ₹300 with Wi-Fi."
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            className="flex-1 w-full"
          />
          <Button type="submit" isLoading={loading} leftIcon={<Send className="h-4 w-4" aria-hidden="true" />}>
            Find matches
          </Button>
        </form>
        {summary && <p className="text-xs text-sage-deep mt-4">{summary}</p>}
        {activeFilterParts.length > 0 && (
          <div className="mt-3 pt-3 border-t border-outline-soft/70 text-xs text-text-muted">
            <span className="font-semibold text-deep-espresso">Extracted filters: </span>
            {activeFilterParts.join(' · ')}
          </div>
        )}
      </Card>

      {matches.length === 0 ? (
        <Card className="p-6 text-sm text-text-muted">
          No listings matched all extracted filters. Try raising your budget or broadening the locality.
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {matches.map((cafe) => (
            <CafeCard
              key={cafe.id}
              cafe={cafe}
              isFavourite={isFavourite(cafe.id)}
              onToggleFavourite={toggleFavourite}
            />
          ))}
        </div>
      )}

      {recommendations.length > 0 && (
        <section className="flex flex-col gap-4 pt-4 border-t border-outline-soft/70">
          <div>
            <h2 className="font-headline text-2xl text-deep-espresso">Recommended for you</h2>
            <p className="text-xs text-text-muted mt-0.5">{recAlgorithm}</p>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {recommendations.map((rec) => (
              <div key={rec.cafe.id} className="flex flex-col gap-2">
                <CafeCard
                  cafe={rec.cafe}
                  isFavourite={isFavourite(rec.cafe.id)}
                  onToggleFavourite={toggleFavourite}
                />
                <div className="px-1 text-xs text-text-muted leading-relaxed">
                  <span className="font-semibold text-deep-espresso font-mono tabular-nums">
                    Match {Math.round(rec.score * 100)}%
                  </span>
                  <span aria-hidden="true"> · </span>
                  {rec.reasons.join(' ')}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

export function MapViewPage() {
  const { showToast } = useToast();
  const [searchQuery, setSearchQuery] = useState('');
  const [localityInput, setLocalityInput] = useState('');
  const [category, setCategory] = useState('All');
  const [maxPriceINR, setMaxPriceINR] = useState<string>('');
  const [radiusKm, setRadiusKm] = useState<number | null>(null);
  const [verifiedOnly, setVerifiedOnly] = useState(true);
  const [activeZoneId, setActiveZoneId] = useState<string>('outer');
  const [originPoint, setOriginPoint] = useState<{ lat: number; lng: number; label: string } | null>({
    lat: JAIPUR_CENTER[0],
    lng: JAIPUR_CENTER[1],
    label: 'Central Jaipur',
  });
  const [locating, setLocating] = useState(false);
  const [categoryOptions, setCategoryOptions] = useState<{ id: string; name: string }[]>(() =>
    env.isSupabaseConfigured ? [] : DEFAULT_JAIPUR_CATEGORIES
  );

  useEffect(() => {
    let active = true;
    void customerDataService
      .listActiveCategories()
      .then((res) => {
        if (active) setCategoryOptions(res.data);
      })
      .catch(() => {
        if (active && env.isSupabaseConfigured) setCategoryOptions([]);
      });
    return () => {
      active = false;
    };
  }, []);

  const [cafes, setCafes] = useState<Cafe[]>([]);
  const [source, setSource] = useState<DataSource>('sample');
  const [selectedCafe, setSelectedCafe] = useState<Cafe | null>(null);
  const [status, setStatus] = useState<AsyncViewStatus>('loading');

  useEffect(() => {
    let active = true;
    const targetOrigin = originPoint ?? {
      lat: JAIPUR_CENTER[0],
      lng: JAIPUR_CENTER[1],
      label: 'Central Jaipur',
    };
    const parsedMax = Number(maxPriceINR);
    setStatus('loading');
    void customerDataService
      .listCafesNearby({
        lat: targetOrigin.lat,
        lng: targetOrigin.lng,
        radiusKm,
        query: searchQuery,
        locality: localityInput,
        category,
        maxPriceINR: Number.isFinite(parsedMax) && parsedMax > 0 ? parsedMax : null,
        verifiedOnly,
      })
      .then((res) => {
        if (!active) return;
        setSource(res.source);
        setCafes(res.data);
        setSelectedCafe((prev) =>
          prev && res.data.some((c) => c.id === prev.id) ? prev : (res.data[0] ?? null)
        );
        setStatus(res.data.length === 0 ? 'empty' : 'ready');
      })
      .catch(() => {
        if (active) setStatus('error');
      });
    return () => {
      active = false;
    };
  }, [originPoint, radiusKm, searchQuery, localityInput, category, maxPriceINR, verifiedOnly]);

  const handleUseMyLocation = () => {
    if (!navigator.geolocation) {
      showToast({
        title: 'Geolocation unavailable',
        description: 'Your browser does not support location access.',
        variant: 'warning',
      });
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocating(false);
        const { latitude, longitude } = pos.coords;
        const check = validateJaipurCoordinates(latitude, longitude);
        if (!check.valid) {
          showToast({
            title: 'Outside Jaipur service area',
            description: 'CafeScape exclusively covers Jaipur, Rajasthan. Pick a Jaipur zone instead.',
            variant: 'warning',
          });
          return;
        }
        setActiveZoneId('user');
        setOriginPoint({ lat: latitude, lng: longitude, label: 'Your location' });
        if (radiusKm === null) setRadiusKm(5);
        showToast({ title: 'Centered on your location', description: 'Sorting cafés by distance.' });
      },
      () => {
        setLocating(false);
        showToast({
          title: 'Location permission declined',
          description: 'Select any Jaipur zone or enter a locality name manually.',
          variant: 'warning',
        });
      },
      { enableHighAccuracy: false, timeout: 8000 }
    );
  };

  const resetFilters = () => {
    setSearchQuery('');
    setLocalityInput('');
    setCategory('All');
    setMaxPriceINR('');
    setRadiusKm(null);
    setVerifiedOnly(true);
    setActiveZoneId('outer');
    setOriginPoint({ lat: JAIPUR_CENTER[0], lng: JAIPUR_CENTER[1], label: 'Central Jaipur' });
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 flex flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-headline text-3xl sm:text-4xl text-deep-espresso">
            Jaipur Geographical Discovery
          </h1>
          <p className="text-sm text-text-muted mt-1">
            Explore cafés across central, north, south, east, west, and outer Jaipur using OpenStreetMap and Leaflet.
          </p>
        </div>
        <Button
          variant="secondary"
          size="sm"
          isLoading={locating}
          onClick={handleUseMyLocation}
          leftIcon={<LocateFixed className="h-4 w-4" aria-hidden="true" />}
        >
          Use my location
        </Button>
      </div>

      <SampleDataNotice
        source={source}
        message="Showing sample Jaipur coordinates until Supabase PostGIS (migration 0006) is connected."
      />

      {/* Search & active filters wired directly to map markers */}
      <Card className="p-5 flex flex-col gap-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end">
          <TextField
            label="Café or keyword"
            placeholder="Search name, vibe, coffee..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
          <TextField
            label="Any Jaipur locality"
            placeholder="e.g. Mansarovar, Amer, Sanganer..."
            value={localityInput}
            onChange={(e) => setLocalityInput(e.target.value)}
          />
          <label className="text-xs font-medium text-deep-espresso flex flex-col gap-1.5">
            Category
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="h-10 rounded-[12px] border border-outline-soft bg-ivory px-3 text-sm text-deep-espresso"
            >
              <option value="All">All categories</option>
              {categoryOptions.map((c) => (
                <option key={c.id} value={c.name}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
          <label className="text-xs font-medium text-deep-espresso flex flex-col gap-1.5">
            Distance radius
            <select
              value={radiusKm ?? ''}
              onChange={(e) => setRadiusKm(e.target.value ? Number(e.target.value) : null)}
              className="h-10 rounded-[12px] border border-outline-soft bg-ivory px-3 text-sm text-deep-espresso"
            >
              <option value="">All of Jaipur</option>
              <option value="2">Within 2 km</option>
              <option value="5">Within 5 km</option>
              <option value="10">Within 10 km</option>
              <option value="20">Within 20 km</option>
              <option value="40">Within 40 km</option>
            </select>
          </label>
          <TextField
            label="Max budget for two (₹)"
            type="number"
            min={50}
            max={25000}
            placeholder="e.g. 600"
            value={maxPriceINR}
            onChange={(e) => setMaxPriceINR(e.target.value)}
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-outline-soft/70">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs text-text-muted mr-1">Focus zone:</span>
            {JAIPUR_ZONE_ANCHORS.map((zone) => (
              <button
                key={zone.id}
                type="button"
                title={zone.description}
                onClick={() => {
                  setActiveZoneId(zone.id);
                  setOriginPoint({ lat: zone.lat, lng: zone.lng, label: zone.label });
                }}
                className={`px-3 py-1.5 rounded-[8px] text-xs font-medium transition-colors cursor-pointer ${
                  activeZoneId === zone.id
                    ? 'bg-deep-espresso text-ivory'
                    : 'bg-warm-cream text-deep-espresso hover:bg-beige'
                }`}
              >
                {zone.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-4 text-xs">
            <label className="inline-flex items-center gap-1.5 text-deep-espresso cursor-pointer">
              <input
                type="checkbox"
                checked={verifiedOnly}
                onChange={(e) => setVerifiedOnly(e.target.checked)}
                className="accent-deep-espresso"
              />
              Verified only
            </label>
            <button
              type="button"
              onClick={resetFilters}
              className="text-sage-deep font-semibold hover:underline cursor-pointer"
            >
              Reset
            </button>
          </div>
        </div>
      </Card>

      <ViewStateBoundary
        status={status}
        emptyTitle="No cafés match these map filters"
        emptyDescription="Try widening the distance radius, clearing the locality text, or resetting filters."
        emptyAction={<Button onClick={resetFilters}>Reset map filters</Button>}
      >
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-7">
            <JaipurCafeMap
              cafes={cafes}
              selectedCafeId={selectedCafe?.id}
              onSelectCafe={setSelectedCafe}
              originPoint={radiusKm ? originPoint : null}
              radiusKm={radiusKm}
              showLegend
              fitToCafes={!radiusKm}
              className="h-[360px] sm:h-[520px] w-full rounded-[16px]"
            />
          </div>

          <div className="lg:col-span-5 flex flex-col gap-3 max-h-[550px] overflow-y-auto pr-1">
            <p className="text-xs text-text-muted px-1 font-mono tabular-nums">
              {cafes.length} listing{cafes.length === 1 ? '' : 's'} shown
              {originPoint ? ` · sorted from ${originPoint.label}` : ''}
            </p>
            {cafes.map((cafe) => {
              const verified = isVerifiedCafe(cafe);
              const { osmUrl, googleMapsUrl } = buildDirectionsUrls(
                cafe.coordinates.lat,
                cafe.coordinates.lng,
                originPoint
              );
              return (
                <div
                  key={cafe.id}
                  role="button"
                  tabIndex={0}
                  onClick={() => setSelectedCafe(cafe)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setSelectedCafe(cafe);
                    }
                  }}
                  className={`text-left p-4 rounded-[16px] border transition-colors cursor-pointer bg-surface-card ${
                    selectedCafe?.id === cafe.id
                      ? 'border-deep-espresso bg-warm-cream/40'
                      : 'border-outline-soft hover:border-deep-espresso/50'
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className={`text-[11px] font-semibold ${verified ? 'text-sage-deep' : 'text-[#9A6324]'}`}>
                        {verified ? 'Verified' : `Unverified (${cafe.verificationStatus})`}
                      </p>
                      <p className="font-headline text-lg text-deep-espresso truncate">{cafe.name}</p>
                      <p className="text-xs text-text-muted mt-0.5">
                        {cafe.locality} · {formatINR(cafe.priceForTwoINR)} for two
                        {cafe.distanceKm > 0 ? ` · ${formatDistanceKm(cafe.distanceKm)}` : ''}
                      </p>
                    </div>
                    {cafe.reviewCount > 0 && (
                      <span className="font-mono text-xs text-deep-espresso tabular-nums shrink-0">
                        {cafe.rating.toFixed(1)}
                      </span>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-4 mt-3 pt-2.5 border-t border-outline-soft/70 text-xs font-semibold">
                    <Link
                      to={`/cafes/${cafe.slug}`}
                      onClick={(e) => e.stopPropagation()}
                      className="text-deep-espresso hover:underline"
                    >
                      Open details →
                    </Link>
                    <a
                      href={osmUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={(e) => e.stopPropagation()}
                      className="inline-flex items-center gap-1 text-sage-deep hover:underline"
                    >
                      <Navigation className="h-3 w-3" aria-hidden="true" />
                      OSM route
                    </a>
                    <a
                      href={googleMapsUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={(e) => e.stopPropagation()}
                      className="text-sage-deep hover:underline"
                    >
                      Google Maps
                    </a>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </ViewStateBoundary>
    </div>
  );
}

export function CompareCafesPage() {
  const { compareCafes, removeCompare, clearCompare, toggleCompare, isCompared } = useCompare();
  const [availableCafes, setAvailableCafes] = useState<Cafe[]>([]);
  const [source, setSource] = useState<DataSource>('sample');

  useEffect(() => {
    let active = true;
    void customerDataService.listCafes({ pageSize: 24 }).then((res) => {
      if (!active) return;
      setSource(res.source);
      setAvailableCafes(res.data.items);
    });
    return () => {
      active = false;
    };
  }, []);

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 flex flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-headline text-3xl sm:text-4xl text-deep-espresso">Compare Cafés</h1>
          <p className="text-sm text-text-muted mt-1">
            Compare up to 3 Jaipur cafés side by side on rating, budget, hours, and facilities.
          </p>
        </div>
        {compareCafes.length > 0 && (
          <Button variant="secondary" size="sm" onClick={clearCompare}>
            Clear selection
          </Button>
        )}
      </div>

      <SampleDataNotice source={source} />

      <ViewStateBoundary
        status={compareCafes.length === 0 ? 'empty' : 'ready'}
        emptyTitle="No cafés selected for comparison"
        emptyDescription="Add up to 3 cafés from Explore or select one below."
        emptyAction={
          <Link to="/explore">
            <Button>Explore cafés</Button>
          </Link>
        }
      >
        <DataTable
          rows={compareCafes}
          getRowId={(r) => r.id}
          caption="Side-by-side comparison of selected Jaipur cafés"
          columns={[
            {
              key: 'name',
              header: 'Café',
              sortable: true,
              sortValue: (r) => r.name,
              render: (r) => (
                <Link to={`/cafes/${r.slug}`} className="font-semibold text-deep-espresso hover:underline">
                  {r.name}
                </Link>
              ),
            },
            { key: 'locality', header: 'Locality', sortable: true, sortValue: (r) => r.locality, render: (r) => r.locality },
            {
              key: 'rating',
              header: 'Rating',
              align: 'right',
              sortable: true,
              sortValue: (r) => r.rating,
              render: (r) => <span className="font-mono tabular-nums">{r.rating.toFixed(1)}</span>,
            },
            {
              key: 'price',
              header: 'Price for two',
              align: 'right',
              sortable: true,
              sortValue: (r) => r.priceForTwoINR,
              render: (r) => <span className="font-mono tabular-nums">{formatINR(r.priceForTwoINR)}</span>,
            },
            { key: 'hours', header: 'Open until', render: (r) => r.openUntil },
            { key: 'facilities', header: 'Facilities', render: (r) => r.facilities.slice(0, 3).join(', ') },
            {
              key: 'remove',
              header: '',
              align: 'right',
              render: (r) => (
                <button
                  type="button"
                  onClick={() => removeCompare(r.id)}
                  aria-label={`Remove ${r.name} from comparison`}
                  className="text-text-muted hover:text-error cursor-pointer"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              ),
            },
          ]}
        />
      </ViewStateBoundary>

      {compareCafes.length < 3 && (
        <div className="flex flex-col gap-3">
          <h2 className="font-headline text-xl text-deep-espresso">Quick add another café</h2>
          <div className="flex flex-wrap gap-2">
            {availableCafes
              .filter((c) => !isCompared(c.id))
              .map((cafe) => (
                <Button key={cafe.id} variant="secondary" size="sm" onClick={() => toggleCompare(cafe)}>
                  + {cafe.name}
                </Button>
              ))}
          </div>
        </div>
      )}
    </div>
  );
}

export function FavouritesPage() {
  const { favouriteIds, source, isFavourite, toggleFavourite } = useFavourites();
  const { isCompared, toggleCompare } = useCompare();
  const [cafes, setCafes] = useState<Cafe[]>([]);
  const [status, setStatus] = useState<AsyncViewStatus>('loading');

  useEffect(() => {
    let active = true;
    void customerDataService
      .listCafes({ pageSize: 50 })
      .then((res) => {
        if (!active) return;
        const filtered = res.data.items.filter((c) => favouriteIds.includes(c.id));
        setCafes(filtered);
        setStatus(filtered.length === 0 ? 'empty' : 'ready');
      })
      .catch(() => {
        if (active) setStatus('error');
      });
    return () => {
      active = false;
    };
  }, [favouriteIds]);

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 flex flex-col gap-6">
      <div>
        <h1 className="font-headline text-3xl sm:text-4xl text-deep-espresso">Favourites</h1>
        <p className="text-sm text-text-muted mt-1">Your saved Jaipur cafés.</p>
      </div>
      <SampleDataNotice source={source} />
      <ViewStateBoundary
        status={status}
        emptyTitle="No saved cafés yet"
        emptyDescription="Tap the heart icon on any Jaipur café card to build your shortlist."
        emptyAction={
          <Link to="/explore">
            <Button>Explore cafés</Button>
          </Link>
        }
      >
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {cafes.map((cafe) => (
            <CafeCard
              key={cafe.id}
              cafe={cafe}
              isFavourite={isFavourite(cafe.id)}
              onToggleFavourite={toggleFavourite}
              isCompared={isCompared(cafe.id)}
              onToggleCompare={toggleCompare}
            />
          ))}
        </div>
      </ViewStateBoundary>
    </div>
  );
}

export function OffersPage() {
  const { user, isAuthenticated } = useAuth();
  const { showToast } = useToast();
  const [offers, setOffers] = useState<CafeOffer[]>([]);
  const [redeemedIds, setRedeemedIds] = useState<string[]>([]);
  const [source, setSource] = useState<DataSource>('sample');
  const [status, setStatus] = useState<AsyncViewStatus>('loading');

  useEffect(() => {
    let active = true;
    void Promise.all([
      customerDataService.listOffers(),
      customerDataService.listRedeemedOfferIds(user?.id ?? ''),
    ])
      .then(([offersRes, redeemed]) => {
        if (!active) return;
        setOffers(offersRes.data);
        setSource(offersRes.source);
        setRedeemedIds(redeemed);
        setStatus(offersRes.data.length === 0 ? 'empty' : 'ready');
      })
      .catch(() => {
        if (active) setStatus('error');
      });
    return () => {
      active = false;
    };
  }, [user?.id]);

  const handleRedeem = async (offer: CafeOffer) => {
    if (source === 'live' && !isAuthenticated) {
      showToast({
        title: 'Sign in required',
        description: 'Please sign in to redeem this offer.',
        variant: 'warning',
      });
      return;
    }
    try {
      await customerDataService.redeemOffer(user?.id ?? '', offer);
      setRedeemedIds((prev) => (prev.includes(offer.id) ? prev : [...prev, offer.id]));
      showToast({ title: 'Offer redeemed', description: `${offer.code} saved to your account.` });
    } catch (err) {
      showToast({ title: 'Could not redeem offer', description: (err as Error).message, variant: 'error' });
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 flex flex-col gap-6">
      <div>
        <h1 className="font-headline text-3xl sm:text-4xl text-deep-espresso">Jaipur Offers</h1>
        <p className="text-sm text-text-muted mt-1">Verified café promotions and morning pour-over codes.</p>
      </div>
      <SampleDataNotice source={source} />
      <ViewStateBoundary status={status} emptyTitle="No active offers right now">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {offers.map((offer) => {
            const isRedeemed = redeemedIds.includes(offer.id);
            return (
              <Card key={offer.id} className="p-6 flex flex-col gap-3">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-sage-deep">
                  <Tag className="h-3.5 w-3.5" aria-hidden="true" />
                  {offer.discountLabel} · {offer.locality}
                </span>
                <h2 className="font-headline text-xl text-deep-espresso">{offer.title}</h2>
                <p className="text-sm font-medium text-charcoal">{offer.cafeName}</p>
                <p className="text-sm text-text-muted flex-1">{offer.description}</p>
                <p className="text-xs text-text-muted">Valid until {formatDateShort(offer.validUntil)}</p>
                <div className="pt-3 border-t border-outline-soft/70 flex flex-wrap items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      void navigator.clipboard?.writeText(offer.code);
                      showToast({ title: 'Code copied', description: offer.code });
                    }}
                    className="font-mono text-xs font-semibold bg-warm-cream text-deep-espresso px-2.5 py-1.5 rounded-[6px] cursor-pointer hover:bg-beige"
                  >
                    {offer.code}
                  </button>
                  <Button
                    variant={isRedeemed ? 'sage' : 'primary'}
                    size="sm"
                    disabled={isRedeemed}
                    onClick={() => void handleRedeem(offer)}
                    leftIcon={isRedeemed ? <Check className="h-3.5 w-3.5" aria-hidden="true" /> : undefined}
                  >
                    {isRedeemed ? 'Redeemed' : 'Redeem'}
                  </Button>
                </div>
              </Card>
            );
          })}
        </div>
      </ViewStateBoundary>
    </div>
  );
}

export function MyReviewsPage() {
  const { user } = useAuth();
  const { showToast } = useToast();
  const [reviews, setReviews] = useState<CafeReview[]>([]);
  const [source, setSource] = useState<DataSource>('sample');
  const [status, setStatus] = useState<AsyncViewStatus>('loading');
  const [editing, setEditing] = useState<CafeReview | null>(null);
  const [editComment, setEditComment] = useState('');
  const [editRating, setEditRating] = useState(5);
  const [deleting, setDeleting] = useState<CafeReview | null>(null);

  useEffect(() => {
    let active = true;
    void customerDataService
      .listMyReviews(user?.id ?? '')
      .then((res) => {
        if (!active) return;
        setReviews(res.data);
        setSource(res.source);
        setStatus(res.data.length === 0 ? 'empty' : 'ready');
      })
      .catch(() => {
        if (active) setStatus('error');
      });
    return () => {
      active = false;
    };
  }, [user?.id]);

  const handleSaveEdit = async () => {
    if (!editing || editComment.trim().length < 5) return;
    try {
      await customerDataService.updateReview(editing.id, editRating, editComment);
      setReviews((prev) =>
        prev.map((r) => (r.id === editing.id ? { ...r, rating: editRating, comment: editComment.trim() } : r))
      );
      showToast({ title: 'Review updated' });
      setEditing(null);
    } catch (err) {
      showToast({ title: 'Could not update review', description: (err as Error).message, variant: 'error' });
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleting) return;
    try {
      await customerDataService.deleteReview(deleting.id);
      setReviews((prev) => prev.filter((r) => r.id !== deleting.id));
      showToast({ title: 'Review deleted' });
    } catch (err) {
      showToast({ title: 'Could not delete review', description: (err as Error).message, variant: 'error' });
    }
  };

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-10 flex flex-col gap-6">
      <div>
        <h1 className="font-headline text-3xl text-deep-espresso">My Reviews</h1>
        <p className="text-sm text-text-muted mt-1">Manage your review history across Jaipur cafés.</p>
      </div>
      <SampleDataNotice source={source} />
      <ViewStateBoundary
        status={status}
        emptyTitle="You haven't written any reviews yet"
        emptyDescription="Visit a Jaipur café page to share your experience."
        emptyAction={
          <Link to="/explore">
            <Button>Explore cafés</Button>
          </Link>
        }
      >
        <div className="flex flex-col gap-4">
          {reviews.map((rev) => (
            <Card key={rev.id} className="p-6 flex flex-col gap-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-headline text-xl text-deep-espresso">{rev.cafeName}</h2>
                <span className="font-mono text-sm tabular-nums text-deep-espresso">
                  {rev.rating.toFixed(1)} / 5
                </span>
              </div>
              <p className="text-xs text-text-muted">{formatDateShort(rev.createdAt)}</p>
              <p className="text-sm text-charcoal leading-relaxed mt-1">{rev.comment}</p>
              <div className="pt-3 flex gap-2 justify-end">
                <Button
                  variant="ghost"
                  size="sm"
                  leftIcon={<Pencil className="h-3.5 w-3.5" aria-hidden="true" />}
                  onClick={() => {
                    setEditing(rev);
                    setEditComment(rev.comment);
                    setEditRating(rev.rating);
                  }}
                >
                  Edit
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  className="text-error"
                  leftIcon={<Trash2 className="h-3.5 w-3.5" aria-hidden="true" />}
                  onClick={() => setDeleting(rev)}
                >
                  Delete
                </Button>
              </div>
            </Card>
          ))}
        </div>
      </ViewStateBoundary>

      <Modal
        open={Boolean(editing)}
        title="Edit review"
        onClose={() => setEditing(null)}
        footer={
          <>
            <Button variant="secondary" onClick={() => setEditing(null)}>Cancel</Button>
            <Button onClick={() => void handleSaveEdit()}>Save review</Button>
          </>
        }
      >
        <div className="flex flex-col gap-4">
          <TextField
            label="Rating (1 to 5)"
            type="number"
            min={1}
            max={5}
            value={String(editRating)}
            onChange={(e) => setEditRating(Math.min(5, Math.max(1, Number(e.target.value))))}
          />
          <TextAreaField
            label="Comment"
            value={editComment}
            onChange={(e) => setEditComment(e.target.value)}
            required
          />
        </div>
      </Modal>

      <ConfirmModal
        open={Boolean(deleting)}
        title="Delete review?"
        description={`Remove your review for "${deleting?.cafeName ?? ''}"?`}
        confirmLabel="Delete"
        destructive
        onClose={() => setDeleting(null)}
        onConfirm={() => void handleConfirmDelete()}
      />
    </div>
  );
}

export function CustomerProfilePage() {
  const { user, signOut, refreshProfile } = useAuth();
  const { showToast } = useToast();
  const [source, setSource] = useState<DataSource>('sample');
  const [history, setHistory] = useState<SearchHistoryItem[]>([]);
  const [categoryOptions, setCategoryOptions] = useState<{ id: string; name: string }[]>(() =>
    env.isSupabaseConfigured ? [] : DEFAULT_JAIPUR_CATEGORIES
  );
  const [localityOptions, setLocalityOptions] = useState<{ id: string; name: string }[]>(() =>
    env.isSupabaseConfigured ? [] : DEFAULT_JAIPUR_LOCALITIES
  );
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [form, setForm] = useState<CustomerPreferencesForm>({
    fullName: user?.fullName ?? '',
    phone: '',
    city: 'Jaipur',
    preferredLocalities: [],
    preferredVibes: [],
    maxBudgetINR: 600,
    emailOffersOptIn: true,
    reviewReplyAlerts: true,
  });

  useEffect(() => {
    let active = true;
    void Promise.all([
      customerDataService.getProfileAndPreferences(user?.id ?? '', user?.fullName ?? 'Explorer'),
      customerDataService.listSearchHistory(user?.id),
      customerDataService.listActiveCategories(),
      customerDataService.listActiveLocalities(),
    ]).then(([prefRes, histRes, catRes, locRes]) => {
      if (!active) return;
      setSource(prefRes.source);
      setForm(prefRes.data);
      setHistory(histRes.data);
      setCategoryOptions(catRes.data);
      setLocalityOptions(locRes.data);
    });
    return () => {
      active = false;
    };
  }, [user?.id, user?.fullName]);

  const toggleItem = (list: string[], value: string) =>
    list.includes(value) ? list.filter((i) => i !== value) : [...list, value];

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    setSaving(true);
    try {
      await customerDataService.saveProfileAndPreferences(user?.id ?? '', form);
      await refreshProfile();
      showToast({ title: 'Profile & preferences saved' });
    } catch (err) {
      setFormError((err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-10 flex flex-col gap-6">
      <div>
        <h1 className="font-headline text-3xl text-deep-espresso">Profile & Preferences</h1>
        <p className="text-sm text-text-muted mt-1">Manage your account details, Jaipur vibes, and search history.</p>
      </div>
      <SampleDataNotice source={source} />

      <Card className="p-6">
        <form onSubmit={(e) => void handleSave(e)} className="flex flex-col gap-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <TextField
              label="Full name"
              required
              value={form.fullName}
              onChange={(e) => setForm((f) => ({ ...f, fullName: e.target.value }))}
            />
            <TextField
              label="Phone"
              placeholder="+91 98290 00000"
              value={form.phone}
              onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))}
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <TextField label="Email" type="email" value={user?.email ?? ''} disabled />
            <TextField label="Role (server-managed)" value={user?.role ?? 'customer'} disabled />
          </div>

          <div>
            <p className="text-xs font-semibold text-deep-espresso mb-2">Preferred localities</p>
            <div className="flex flex-wrap gap-2">
              {localityOptions.map((loc) => {
                const active = form.preferredLocalities.includes(loc.name);
                return (
                  <button
                    key={loc.id}
                    type="button"
                    onClick={() =>
                      setForm((f) => ({
                        ...f,
                        preferredLocalities: toggleItem(f.preferredLocalities, loc.name),
                      }))
                    }
                    className={`px-3 py-1.5 rounded-[10px] text-xs font-semibold cursor-pointer ${
                      active ? 'bg-deep-espresso text-ivory' : 'bg-warm-cream text-deep-espresso'
                    }`}
                  >
                    {loc.name}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <p className="text-xs font-semibold text-deep-espresso mb-2">Preferred vibes</p>
            <div className="flex flex-wrap gap-2">
              {categoryOptions.map((cat) => {
                const active = form.preferredVibes.includes(cat.name);
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() =>
                      setForm((f) => ({
                        ...f,
                        preferredVibes: toggleItem(f.preferredVibes, cat.name),
                      }))
                    }
                    className={`px-3 py-1.5 rounded-[10px] text-xs font-semibold cursor-pointer ${
                      active ? 'bg-sage-deep text-ivory' : 'bg-warm-cream text-deep-espresso'
                    }`}
                  >
                    {cat.name}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex flex-col gap-2 text-sm">
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={form.emailOffersOptIn}
                onChange={(e) => setForm((f) => ({ ...f, emailOffersOptIn: e.target.checked }))}
                className="h-4 w-4 accent-deep-espresso"
              />
              Email me new Jaipur café offers
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={form.reviewReplyAlerts}
                onChange={(e) => setForm((f) => ({ ...f, reviewReplyAlerts: e.target.checked }))}
                className="h-4 w-4 accent-deep-espresso"
              />
              Notify me when owners reply to my reviews
            </label>
          </div>

          {formError && <p className="text-xs text-error">{formError}</p>}

          <div className="flex flex-wrap justify-between gap-3 pt-2 border-t border-outline-soft/70">
            <Button variant="secondary" onClick={() => void signOut()}>
              Sign out
            </Button>
            <Button type="submit" isLoading={saving}>
              Save changes
            </Button>
          </div>
        </form>
      </Card>

      <section className="flex flex-col gap-3">
        <div className="flex items-center justify-between">
          <h2 className="font-headline text-xl text-deep-espresso">Recent Search History</h2>
          {history.length > 0 && (
            <button
              type="button"
              onClick={() =>
                void customerDataService.clearSearchHistory(user?.id).then(() => setHistory([]))
              }
              className="text-xs font-semibold text-sage-deep hover:underline cursor-pointer"
            >
              Clear all
            </button>
          )}
        </div>
        <Card className="divide-y divide-outline-soft/70">
          {history.length === 0 ? (
            <p className="p-5 text-sm text-text-muted">No recent searches yet.</p>
          ) : (
            history.map((item) => (
              <div key={item.id} className="p-4 flex items-center justify-between gap-3 text-sm">
                <Link
                  to={`/explore?q=${encodeURIComponent(item.queryText)}`}
                  className="font-medium text-deep-espresso hover:underline"
                >
                  {item.queryText}
                </Link>
                <span className="text-xs text-text-muted font-mono tabular-nums">
                  {item.resultCount} results · {formatDateShort(item.createdAt)}
                </span>
              </div>
            ))
          )}
        </Card>
      </section>
    </div>
  );
}

export function NotificationsPage() {
  const { user } = useAuth();
  const { showToast } = useToast();
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [filterUnread, setFilterUnread] = useState(false);
  const [source, setSource] = useState<DataSource>('sample');
  const [status, setStatus] = useState<AsyncViewStatus>('loading');

  useEffect(() => {
    let active = true;
    void customerDataService
      .listNotifications(user?.id ?? '')
      .then((res) => {
        if (!active) return;
        setItems(res.data);
        setSource(res.source);
        setStatus(res.data.length === 0 ? 'empty' : 'ready');
      })
      .catch(() => {
        if (active) setStatus('error');
      });
    return () => {
      active = false;
    };
  }, [user?.id]);

  const markRead = async (id: string) => {
    try {
      await customerDataService.markNotificationRead(id);
      setItems((prev) => prev.map((n) => (n.id === id ? { ...n, read: true } : n)));
    } catch (err) {
      showToast({ title: 'Could not update notification', description: (err as Error).message, variant: 'error' });
    }
  };

  const markAllRead = async () => {
    try {
      await customerDataService.markAllNotificationsRead(user?.id ?? '');
      setItems((prev) => prev.map((n) => ({ ...n, read: true })));
    } catch (err) {
      showToast({ title: 'Could not update notifications', description: (err as Error).message, variant: 'error' });
    }
  };

  const visible = filterUnread ? items.filter((n) => !n.read) : items;

  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-10 flex flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-headline text-3xl text-deep-espresso">Notifications</h1>
          <p className="text-sm text-text-muted mt-1">Offer alerts and review updates.</p>
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant="secondary"
            size="sm"
            onClick={() => setFilterUnread((v) => !v)}
          >
            {filterUnread ? 'Show all' : 'Unread only'}
          </Button>
          {items.some((n) => !n.read) && (
            <Button size="sm" onClick={() => void markAllRead()}>
              Mark all read
            </Button>
          )}
        </div>
      </div>

      <SampleDataNotice source={source} />

      <ViewStateBoundary
        status={status === 'ready' && visible.length === 0 ? 'empty' : status}
        emptyTitle="You're all caught up"
        emptyDescription="No unread notifications right now."
      >
        <Card className="divide-y divide-outline-soft/70">
          {visible.map((n) => (
            <div key={n.id} className="p-5 flex items-start justify-between gap-4">
              <div>
                <p className={`text-sm ${n.read ? 'font-medium text-charcoal' : 'font-semibold text-deep-espresso'}`}>
                  {n.title}
                </p>
                <p className="text-sm text-text-muted mt-1">{n.message}</p>
                <p className="text-xs text-text-muted mt-1">{formatDateShort(n.createdAt)}</p>
              </div>
              {!n.read && (
                <Button variant="ghost" size="sm" onClick={() => void markRead(n.id)}>
                  Mark read
                </Button>
              )}
            </div>
          ))}
        </Card>
      </ViewStateBoundary>
    </div>
  );
}
