import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Clock, RotateCcw, X } from 'lucide-react';
import {
  Button,
  CafeCard,
  Card,
  Pagination,
  SampleDataNotice,
  SearchBar,
  SelectField,
  TextField,
  useToast,
  ViewStateBoundary,
} from '@/components/ui';
import { useAuth } from '@/context/AuthContext';
import { useCompare } from '@/context/CompareContext';
import { useFavourites } from '@/context/FavouritesContext';
import { env } from '@/config/env';
import { DEFAULT_JAIPUR_CATEGORIES, DEFAULT_JAIPUR_LOCALITIES } from '@/data/jaipurTaxonomy';
import {
  AMBIENCE_OPTIONS,
  customerDataService,
  FACILITY_OPTIONS,
  type DataSource,
} from '@/services/customerDataService';
import type { AsyncViewStatus, Cafe, CafeCategory, CafeFilters, CafeLocality, SearchHistoryItem } from '@/types';

const DEFAULT_FILTERS: CafeFilters = {
  query: '',
  locality: 'All',
  category: 'All',
  ambience: 'All',
  facility: 'All',
  maxPriceINR: null,
  minRating: null,
  openNowOnly: false,
  sortBy: 'recommended',
  page: 1,
  pageSize: 6,
};

export function ExploreCafesPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const { user } = useAuth();
  const { isFavourite, toggleFavourite } = useFavourites();
  const { compareCafes, isCompared, toggleCompare } = useCompare();
  const { showToast } = useToast();

  const [filters, setFilters] = useState<CafeFilters>({
    ...DEFAULT_FILTERS,
    query: searchParams.get('q') ?? '',
    locality: searchParams.get('locality') ?? 'All',
    category: searchParams.get('category') ?? 'All',
  });

  const [status, setStatus] = useState<AsyncViewStatus>('loading');
  const [source, setSource] = useState<DataSource>('sample');
  const [cafes, setCafes] = useState<Cafe[]>([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [errorMessage, setErrorMessage] = useState<string | undefined>();
  const [history, setHistory] = useState<SearchHistoryItem[]>([]);
  const [categories, setCategories] = useState<CafeCategory[]>(() =>
    env.isSupabaseConfigured ? [] : DEFAULT_JAIPUR_CATEGORIES
  );
  const [localities, setLocalities] = useState<CafeLocality[]>(() =>
    env.isSupabaseConfigured ? [] : DEFAULT_JAIPUR_LOCALITIES
  );
  const requestSeqRef = useRef(0);
  const [debouncedQuery, setDebouncedQuery] = useState(filters.query);

  useEffect(() => {
    let active = true;
    void Promise.all([
      customerDataService.listActiveCategories(),
      customerDataService.listActiveLocalities(),
    ])
      .then(([catRes, locRes]) => {
        if (!active) return;
        setCategories(catRes.data);
        setLocalities(locRes.data);
      })
      .catch(() => {
        if (!active) return;
        if (!env.isSupabaseConfigured) {
          setCategories(DEFAULT_JAIPUR_CATEGORIES);
          setLocalities(DEFAULT_JAIPUR_LOCALITIES);
        } else {
          setCategories([]);
          setLocalities([]);
        }
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedQuery(filters.query), 280);
    return () => window.clearTimeout(timer);
  }, [filters.query]);

  // Keep shareable URL query params synced with active filters
  useEffect(() => {
    const next = new URLSearchParams();
    if (filters.query.trim()) next.set('q', filters.query.trim());
    if (filters.locality && filters.locality !== 'All') next.set('locality', filters.locality);
    if (filters.category && filters.category !== 'All') next.set('category', filters.category);
    setSearchParams(next, { replace: true });
  }, [filters.query, filters.locality, filters.category, setSearchParams]);

  const loadHistory = useCallback(async () => {
    try {
      const res = await customerDataService.listSearchHistory(user?.id);
      setHistory(res.data);
    } catch {
      // Non-critical history read
    }
  }, [user?.id]);

  const loadCafes = useCallback(
    async (activeFilters: CafeFilters, recordHistory = false) => {
      const seq = ++requestSeqRef.current;
      setStatus('loading');
      setErrorMessage(undefined);
      try {
        const res = await customerDataService.listCafes(activeFilters);
        if (seq !== requestSeqRef.current) return;
        setSource(res.source);
        setCafes(res.data.items);
        setTotal(res.data.total);
        setTotalPages(res.data.totalPages);
        setStatus(res.data.items.length === 0 ? 'empty' : 'ready');

        if (recordHistory && activeFilters.query.trim()) {
          await customerDataService.recordSearch(
            user?.id,
            activeFilters.query,
            { locality: activeFilters.locality, category: activeFilters.category },
            res.data.total
          );
          void loadHistory();
        }
      } catch (err) {
        if (seq !== requestSeqRef.current) return;
        setErrorMessage((err as Error).message || 'Could not load Jaipur cafés.');
        setStatus('error');
      }
    },
    [user?.id, loadHistory]
  );

  useEffect(() => {
    void loadCafes({ ...filters, query: debouncedQuery }, false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    debouncedQuery,
    filters.locality,
    filters.category,
    filters.ambience,
    filters.facility,
    filters.maxPriceINR,
    filters.minRating,
    filters.openNowOnly,
    filters.sortBy,
    filters.page,
    filters.pageSize,
    loadCafes,
  ]);

  useEffect(() => {
    void loadHistory();
  }, [loadHistory]);

  const updateFilter = <K extends keyof CafeFilters>(key: K, value: CafeFilters[K]) => {
    setFilters((prev) => ({
      ...prev,
      [key]: value,
      page: key === 'page' ? (value as number) : 1,
    }));
  };

  const resetFilters = () => {
    setSearchParams({});
    setFilters(DEFAULT_FILTERS);
  };

  const handleToggleCompare = (cafe: Cafe) => {
    const res = toggleCompare(cafe);
    if (res.limitReached) {
      showToast({
        title: 'Compare limit reached',
        description: 'You can compare up to 3 cafés at a time.',
        variant: 'warning',
      });
    } else {
      showToast({
        title: res.added ? 'Added to compare' : 'Removed from compare',
        description: cafe.name,
      });
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 flex flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-headline text-3xl sm:text-4xl text-deep-espresso">
            Explore Jaipur Cafés
          </h1>
          <p className="text-sm text-text-muted mt-1">
            Search by name or Jaipur locality, and filter by budget, ambience, facilities, and category.
          </p>
        </div>
        {compareCafes.length > 0 && (
          <Link to="/compare">
            <Button variant="secondary" size="sm">
              Compare ({compareCafes.length}/3)
            </Button>
          </Link>
        )}
      </div>

      <SampleDataNotice source={source} />

      <div className="flex flex-col gap-3">
        <SearchBar
          value={filters.query}
          onChange={(v) => updateFilter('query', v)}
          onSubmit={() => void loadCafes(filters, true)}
          submitLabel="Search"
          placeholder="Search café name or Jaipur locality (e.g. C-Scheme, Bani Park)..."
        />

        {history.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 text-xs text-text-muted">
            <span className="inline-flex items-center gap-1 font-semibold text-deep-espresso">
              <Clock className="h-3.5 w-3.5" aria-hidden="true" />
              Recent:
            </span>
            {history.slice(0, 5).map((item) => (
              <span
                key={item.id}
                className="inline-flex items-center gap-1 bg-warm-cream px-2.5 py-1 rounded-[8px] text-deep-espresso"
              >
                <button
                  type="button"
                  onClick={() => updateFilter('query', item.queryText)}
                  className="hover:underline cursor-pointer"
                >
                  {item.queryText}
                </button>
                <button
                  type="button"
                  aria-label={`Remove "${item.queryText}" from search history`}
                  onClick={() => {
                    void customerDataService
                      .deleteSearchHistoryItem(item.id)
                      .then(loadHistory)
                      .catch((err) =>
                        showToast({ title: 'Could not delete search item', description: (err as Error).message, variant: 'error' })
                      );
                  }}
                  className="text-text-muted hover:text-error cursor-pointer"
                >
                  <X className="h-3 w-3" aria-hidden="true" />
                </button>
              </span>
            ))}
            <button
              type="button"
              onClick={() => {
                void customerDataService
                  .clearSearchHistory(user?.id)
                  .then(loadHistory)
                  .catch((err) =>
                    showToast({ title: 'Could not clear history', description: (err as Error).message, variant: 'error' })
                  );
              }}
              className="text-sage-deep hover:underline font-semibold cursor-pointer ml-1"
            >
              Clear history
            </button>
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        <Card className="lg:col-span-3 p-5 flex flex-col gap-4">
          <div className="flex items-center justify-between">
            <h2 className="font-headline text-lg text-deep-espresso">Filters</h2>
            <button
              type="button"
              onClick={resetFilters}
              className="inline-flex items-center gap-1 text-xs font-semibold text-sage-deep hover:underline cursor-pointer"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              Reset
            </button>
          </div>

          <div className="flex flex-col gap-1.5">
            <TextField
              label="Jaipur Locality"
              list="explore-jaipur-localities"
              value={filters.locality === 'All' ? '' : filters.locality}
              onChange={(e) => updateFilter('locality', e.target.value.trim() ? e.target.value : 'All')}
              placeholder="Any locality (e.g. Amer, Mansarovar...)"
            />
            <datalist id="explore-jaipur-localities">
              {localities.map((l) => (
                <option key={l.id} value={l.name} />
              ))}
            </datalist>
          </div>

          <SelectField
            label="Café Category"
            value={filters.category}
            onChange={(e) => updateFilter('category', e.target.value)}
            options={[
              { value: 'All', label: 'All categories' },
              ...categories.map((c) => ({ value: c.name, label: c.name })),
            ]}
          />

          <SelectField
            label="Ambience"
            value={filters.ambience}
            onChange={(e) => updateFilter('ambience', e.target.value)}
            options={AMBIENCE_OPTIONS.map((a) => ({
              value: a,
              label: a === 'All' ? 'Any ambience' : a,
            }))}
          />

          <SelectField
            label="Facility"
            value={filters.facility}
            onChange={(e) => updateFilter('facility', e.target.value)}
            options={FACILITY_OPTIONS.map((f) => ({
              value: f,
              label: f === 'All' ? 'Any facility' : f,
            }))}
          />

          <SelectField
            label="Budget (for two)"
            value={filters.maxPriceINR ? String(filters.maxPriceINR) : ''}
            onChange={(e) =>
              updateFilter('maxPriceINR', e.target.value ? Number(e.target.value) : null)
            }
            options={[
              { value: '', label: 'Any budget' },
              { value: '400', label: 'Under ₹400' },
              { value: '600', label: 'Under ₹600' },
              { value: '800', label: 'Under ₹800' },
              { value: '1200', label: 'Under ₹1,200' },
            ]}
          />

          <SelectField
            label="Minimum rating"
            value={filters.minRating ? String(filters.minRating) : ''}
            onChange={(e) =>
              updateFilter('minRating', e.target.value ? Number(e.target.value) : null)
            }
            options={[
              { value: '', label: 'Any rating' },
              { value: '4.5', label: '4.5 & above' },
              { value: '4.8', label: '4.8 & above' },
            ]}
          />

          <label className="flex items-center gap-2.5 text-sm text-charcoal cursor-pointer pt-1">
            <input
              type="checkbox"
              checked={filters.openNowOnly}
              onChange={(e) => updateFilter('openNowOnly', e.target.checked)}
              className="h-4 w-4 rounded border-outline-base accent-deep-espresso"
            />
            Open now only
          </label>
        </Card>

        <div className="lg:col-span-9 flex flex-col gap-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-text-muted font-mono tabular-nums">
              {total} {total === 1 ? 'café' : 'cafés'} found
            </p>
            <div className="w-52">
              <SelectField
                label="Sort by"
                value={filters.sortBy}
                onChange={(e) =>
                  updateFilter('sortBy', e.target.value as CafeFilters['sortBy'])
                }
                options={[
                  { value: 'recommended', label: 'Recommended' },
                  { value: 'rating', label: 'Highest rated' },
                  { value: 'distance', label: 'Nearest first' },
                  { value: 'price_asc', label: 'Price: low to high' },
                  { value: 'price_desc', label: 'Price: high to low' },
                ]}
              />
            </div>
          </div>

          <ViewStateBoundary
            status={status}
            errorMessage={errorMessage}
            emptyTitle="No cafés match these filters"
            emptyDescription="Clear filters or try another Jaipur locality to continue exploring."
            emptyAction={
              <Button variant="secondary" onClick={resetFilters}>
                Clear filters
              </Button>
            }
            onRetry={() => void loadCafes(filters, false)}
          >
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {cafes.map((cafe) => (
                <CafeCard
                  key={cafe.id}
                  cafe={cafe}
                  isFavourite={isFavourite(cafe.id)}
                  onToggleFavourite={toggleFavourite}
                  isCompared={isCompared(cafe.id)}
                  onToggleCompare={handleToggleCompare}
                />
              ))}
            </div>
            <Pagination
              page={filters.page}
              totalPages={totalPages}
              totalItems={total}
              onPageChange={(p) => updateFilter('page', p)}
            />
          </ViewStateBoundary>
        </div>
      </div>
    </div>
  );
}
