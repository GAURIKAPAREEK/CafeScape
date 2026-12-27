import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import {
  CafeCard,
  CategoryCard,
  CategoryIcon,
  SafeImage,
  SampleDataNotice,
  SearchBar,
  useToast,
} from '@/components/ui';
import { env } from '@/config/env';
import { useCompare } from '@/context/CompareContext';
import { useFavourites } from '@/context/FavouritesContext';
import { DEFAULT_JAIPUR_CATEGORIES, DEFAULT_JAIPUR_LOCALITIES } from '@/data/jaipurTaxonomy';
import { customerDataService, type DataSource } from '@/services/customerDataService';
import type { Cafe, CafeCategory, CafeLocality } from '@/types';

export function HomePage() {
  const [query, setQuery] = useState('');
  const [trendingCafes, setTrendingCafes] = useState<Cafe[]>([]);
  const [categories, setCategories] = useState<CafeCategory[]>(() =>
    env.isSupabaseConfigured ? [] : DEFAULT_JAIPUR_CATEGORIES
  );
  const [localities, setLocalities] = useState<CafeLocality[]>(() =>
    env.isSupabaseConfigured ? [] : DEFAULT_JAIPUR_LOCALITIES
  );
  const [source, setSource] = useState<DataSource>(env.isSupabaseConfigured ? 'live' : 'sample');
  const navigate = useNavigate();
  const { isFavourite, toggleFavourite } = useFavourites();
  const { isCompared, toggleCompare } = useCompare();
  const { showToast } = useToast();

  useEffect(() => {
    let active = true;
    void Promise.all([
      customerDataService.listCafes({ pageSize: 3, sortBy: 'rating' }),
      customerDataService.listActiveCategories(),
      customerDataService.listActiveLocalities(),
    ])
      .then(([cafesRes, catRes, locRes]) => {
        if (!active) return;
        setSource(cafesRes.source);
        setTrendingCafes(cafesRes.data.items);
        setCategories(catRes.data);
        setLocalities(locRes.data);
      })
      .catch(() => {
        if (!active) return;
        if (!env.isSupabaseConfigured) {
          void import('@/data/jaipurData').then(({ JAIPUR_CAFES }) => {
            if (!active) return;
            setSource('sample');
            setTrendingCafes(JAIPUR_CAFES.slice(0, 3));
            setCategories(DEFAULT_JAIPUR_CATEGORIES);
            setLocalities(DEFAULT_JAIPUR_LOCALITIES);
          });
        } else {
          // Never show static fallback records when live Supabase fails
          setTrendingCafes([]);
          setCategories([]);
          setLocalities([]);
        }
      });
    return () => {
      active = false;
    };
  }, []);

  const heroCafe = trendingCafes[0] ?? null;

  const handleSearch = () => {
    const trimmed = query.trim();
    navigate(trimmed ? `/explore?q=${encodeURIComponent(trimmed)}` : '/explore');
  };

  return (
    <div>
      {/* Hero Section */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-10 sm:pt-14 pb-16">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-stretch">
          <div className="lg:col-span-7 flex flex-col justify-center gap-6">
            <p className="text-xs font-semibold text-sage-deep tracking-wide">
              Jaipur specialty coffee guide · Pink City roasteries & courtyards
            </p>
            <h1 className="font-headline text-[clamp(2.25rem,4.4vw,3.5rem)] leading-[1.1] font-semibold text-deep-espresso">
              Find Your Perfect Coffee Spot in Jaipur.
            </h1>
            <p className="text-base text-text-muted max-w-[58ch] leading-relaxed">
              Explore heritage courtyard roasteries, quiet work-friendly bars, and rooftop
              pour-overs across C-Scheme, Bani Park, and Johari Bazaar.
            </p>

            <SearchBar
              value={query}
              onChange={setQuery}
              onSubmit={handleSearch}
              submitLabel="Find cafés"
              placeholder="Search cafés, localities, or vibes (e.g. quiet pour-over in C-Scheme)"
              className="max-w-2xl"
            />

            <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-text-muted">
              <span>Try asking:</span>
              <Link
                to="/ai-finder?prompt=Quiet%20pour-over%20in%20C-Scheme"
                className="font-semibold text-deep-espresso hover:text-sage-deep underline underline-offset-4"
              >
                Quiet pour-over in C-Scheme
              </Link>
              <Link
                to="/ai-finder?prompt=Sunset%20rooftop%20in%20Bani%20Park"
                className="font-semibold text-deep-espresso hover:text-sage-deep underline underline-offset-4"
              >
                Sunset rooftop in Bani Park
              </Link>
            </div>
          </div>

          <div className="lg:col-span-5 flex flex-col">
            <div className="relative rounded-[24px] overflow-hidden border border-outline-soft shadow-[var(--shadow-elevated)] aspect-[4/3] lg:aspect-auto lg:h-full min-h-[280px] bg-warm-cream">
              {heroCafe ? (
                <>
                  <SafeImage
                    src={heroCafe.coverImage}
                    alt={`${heroCafe.name} in ${heroCafe.locality}, Jaipur`}
                    fallbackLabel={heroCafe.name}
                    className="w-full h-full object-cover"
                  />
                  <div className="absolute inset-x-4 bottom-4 bg-ivory/95 backdrop-blur rounded-[14px] p-4 border border-outline-soft flex items-center justify-between gap-4">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-deep-espresso truncate">
                        {heroCafe.name}
                      </p>
                      <p className="text-xs text-text-muted truncate">
                        {heroCafe.locality} ·{' '}
                        {heroCafe.isOpenNow
                          ? `Open until ${heroCafe.openUntil}`
                          : heroCafe.openUntil}
                      </p>
                    </div>
                    <Link
                      to={`/cafes/${heroCafe.slug}`}
                      className="px-3.5 py-2 rounded-[10px] bg-deep-espresso text-ivory text-xs font-semibold hover:bg-espresso-hover transition-colors whitespace-nowrap shrink-0"
                    >
                      View
                    </Link>
                  </div>
                </>
              ) : (
                <div className="w-full h-full flex flex-col items-center justify-center gap-4 p-8 text-center">
                  <p className="font-headline text-2xl text-deep-espresso">
                    Discover Jaipur’s Coffee Scene
                  </p>
                  <p className="text-sm text-text-muted max-w-xs">
                    Browse verified specialty cafés, quiet workspaces, and rooftop roasteries across Jaipur.
                  </p>
                  <Link
                    to="/explore"
                    className="px-5 py-2.5 rounded-[10px] bg-deep-espresso text-ivory text-sm font-semibold hover:bg-espresso-hover transition-colors"
                  >
                    Browse Jaipur Cafés
                  </Link>
                </div>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* 8 Jaipur Categories */}
      <section className="bg-warm-cream/60 border-y border-outline-soft py-16">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-8">
            <div>
              <h2 className="font-headline text-3xl text-deep-espresso">
                Browse by Vibe & Purpose
              </h2>
              <p className="text-sm text-text-muted mt-1">
                Eight curated ways Jaipur drinks coffee.
              </p>
            </div>
            <Link
              to="/explore"
              className="inline-flex items-center gap-1.5 text-sm font-semibold text-deep-espresso hover:text-sage-deep transition-colors"
            >
              <span>View all cafés</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {categories.length === 0 ? (
              <p className="text-sm text-text-muted sm:col-span-2 lg:col-span-4">
                No active café categories available yet.
              </p>
            ) : (
              categories.map((category) => (
                <CategoryCard
                  key={category.id}
                  category={category}
                  icon={<CategoryIcon name={category.iconName} />}
                  to={`/explore?category=${encodeURIComponent(category.name)}`}
                />
              ))
            )}
          </div>
        </div>
      </section>

      {/* Trending Cafés */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-6">
          <div>
            <h2 className="font-headline text-3xl text-deep-espresso">
              Trending in Jaipur This Week
            </h2>
            <p className="text-sm text-text-muted mt-1">
              Standout courtyard roasteries and work-friendly spaces.
            </p>
          </div>
          <Link
            to="/compare"
            className="inline-flex items-center justify-center px-4 py-2 rounded-[10px] bg-warm-cream text-deep-espresso text-sm font-semibold hover:bg-beige transition-colors whitespace-nowrap"
          >
            Compare top 3
          </Link>
        </div>

        <div className="mb-6">
          <SampleDataNotice source={source} />
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {trendingCafes.map((cafe) => (
            <CafeCard
              key={cafe.id}
              cafe={cafe}
              isFavourite={isFavourite(cafe.id)}
              onToggleFavourite={toggleFavourite}
              isCompared={isCompared(cafe.id)}
              onToggleCompare={(c) => {
                const res = toggleCompare(c);
                showToast(
                  res.limitReached
                    ? { title: 'Compare limit reached', description: 'You can compare up to 3 cafés.', variant: 'warning' }
                    : { title: res.added ? 'Added to compare' : 'Removed from compare', description: c.name }
                );
              }}
            />
          ))}
        </div>
      </section>

      {/* Localities + AI Concierge Banner */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pb-4">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 bg-surface-card border border-outline-soft rounded-[24px] p-8 flex flex-col justify-between gap-6">
            <div>
              <h2 className="font-headline text-2xl text-deep-espresso">
                Explore Jaipur Localities
              </h2>
              <p className="text-sm text-text-muted mt-1">
                Jump into a neighborhood’s coffee scene or browse the live map.
              </p>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              {localities.length === 0 ? (
                <p className="text-sm text-text-muted col-span-2 sm:col-span-3">
                  No active Jaipur localities configured yet.
                </p>
              ) : (
                localities.map((loc) => (
                  <Link
                    key={loc.id}
                    to={`/explore?locality=${encodeURIComponent(loc.name)}`}
                    className="p-4 rounded-[12px] bg-warm-cream hover:bg-beige transition-colors"
                  >
                    <p className="font-headline text-base text-deep-espresso">{loc.name}</p>
                    <p className="text-xs text-text-muted font-mono tabular-nums mt-0.5">
                      {loc.cafeCount > 0 ? `${loc.cafeCount} cafés` : loc.pinCode}
                    </p>
                  </Link>
                ))
              )}
            </div>
          </div>

          <div className="lg:col-span-5 bg-deep-espresso text-ivory rounded-[24px] p-8 flex flex-col justify-between gap-6">
            <div className="flex flex-col gap-3">
              <p className="text-xs font-semibold text-warm-cream/90">AI Café Finder</p>
              <h2 className="font-headline text-2xl text-ivory">
                Not sure where to work or meet today?
              </h2>
              <p className="text-sm text-warm-cream/85 leading-relaxed">
                Share your mood, budget, and preferred Jaipur neighborhood to discover tailored
                cafés matched to what you need.
              </p>
            </div>
            <div className="flex flex-wrap gap-3">
              <Link
                to="/ai-finder"
                className="px-5 py-2.5 rounded-[10px] bg-warm-cream text-deep-espresso text-sm font-semibold hover:bg-ivory transition-colors"
              >
                Open AI Finder
              </Link>
              <Link
                to="/offers"
                className="px-5 py-2.5 rounded-[10px] border border-warm-cream/40 text-ivory text-sm font-semibold hover:bg-espresso-hover transition-colors"
              >
                View offers
              </Link>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
