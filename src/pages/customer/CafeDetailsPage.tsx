import React, { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Clock, Heart, MapPin, Star, Tag } from 'lucide-react';
import {
  Button,
  Card,
  SafeImage,
  SampleDataNotice,
  StatusText,
  TextAreaField,
  useToast,
  ViewStateBoundary,
} from '@/components/ui';
import { JaipurCafeMap } from '@/components/maps/JaipurCafeMap';
import { useAuth } from '@/context/AuthContext';
import { useCompare } from '@/context/CompareContext';
import { useFavourites } from '@/context/FavouritesContext';
import { customerDataService, type DataSource } from '@/services/customerDataService';
import {
  aiService,
  type CrowdEstimationResult,
  type ReviewIntelligenceResult,
} from '@/services/aiService';
import type { AsyncViewStatus, CafeDetailBundle, CafeReview } from '@/types';
import { formatDateShort, formatINR } from '@/utils/format';
import { buildDirectionsUrls, isVerifiedCafe } from '@/utils/geo';

const DAY_LABELS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

export function CafeDetailsPage() {
  const { slug } = useParams<{ slug: string }>();
  const { user, isAuthenticated } = useAuth();
  const { isFavourite, toggleFavourite } = useFavourites();
  const { isCompared, toggleCompare } = useCompare();
  const { showToast } = useToast();

  const [status, setStatus] = useState<AsyncViewStatus>('loading');
  const [source, setSource] = useState<DataSource>('sample');
  const [bundle, setBundle] = useState<CafeDetailBundle | null>(null);
  const [activePhotoIndex, setActivePhotoIndex] = useState(0);

  // Review form state
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState('');
  const [reviewError, setReviewError] = useState('');
  const [submittingReview, setSubmittingReview] = useState(false);

  // AI Intelligence state (review themes + historical crowd estimate)
  const [reviewIntel, setReviewIntel] = useState<ReviewIntelligenceResult | null>(null);
  const [crowdDay, setCrowdDay] = useState<number>(() => (new Date().getDay() + 6) % 7);
  const [crowdHour, setCrowdHour] = useState<number>(17);
  const [crowdEstimate, setCrowdEstimate] = useState<CrowdEstimationResult | null>(null);

  const load = async () => {
    if (!slug) {
      setStatus('empty');
      return;
    }
    setStatus('loading');
    try {
      const res = await customerDataService.getCafeDetails(slug);
      setSource(res.source);
      setBundle(res.data);
      setActivePhotoIndex(0);
      setStatus(res.data ? 'ready' : 'empty');
      if (res.data) {
        const intel = await aiService.getReviewIntelligence(res.data.cafe.id, res.data.reviews);
        setReviewIntel(intel);
      } else {
        setReviewIntel(null);
      }
    } catch {
      setStatus('error');
    }
  };

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slug]);

  useEffect(() => {
    if (!bundle?.cafe.id) return;
    let active = true;
    void aiService.getCrowdEstimate(bundle.cafe.id, crowdDay, crowdHour).then((est) => {
      if (active) setCrowdEstimate(est);
    });
    return () => {
      active = false;
    };
  }, [bundle?.cafe.id, crowdDay, crowdHour]);

  const handleReviewSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bundle) return;
    if (source === 'live' && !isAuthenticated) {
      setReviewError('Please sign in to publish a review.');
      return;
    }
    if (comment.trim().length < 5) {
      setReviewError('Please write at least 5 characters about your visit.');
      return;
    }
    setReviewError('');
    setSubmittingReview(true);
    try {
      const res = await customerDataService.submitReview({
        userId: user?.id ?? '',
        authorName: user?.fullName ?? 'Guest Explorer',
        cafeId: bundle.cafe.id,
        cafeName: bundle.cafe.name,
        rating,
        comment,
      });
      setBundle((prev) => {
        if (!prev) return prev;
        const updatedReviews = [
          res.data as CafeReview,
          ...prev.reviews.filter((r) => r.id !== res.data.id),
        ];
        void aiService
          .getReviewIntelligence(prev.cafe.id, updatedReviews)
          .then((intel) => setReviewIntel(intel))
          .catch(() => {});
        const avg =
          updatedReviews.length > 0
            ? updatedReviews.reduce((sum, r) => sum + r.rating, 0) / updatedReviews.length
            : 0;
        return {
          ...prev,
          cafe: {
            ...prev.cafe,
            rating: Number(avg.toFixed(2)),
            reviewCount: updatedReviews.length,
          },
          reviews: updatedReviews,
        };
      });
      setComment('');
      showToast({
        title: res.source === 'live' ? 'Review published' : 'Saved locally (sample mode)',
        description: bundle.cafe.name,
      });
    } catch (err) {
      const msg = (err as Error).message || '';
      setReviewError(
        msg.toLowerCase().includes('row-level security')
          ? 'Your previous review is under moderation and cannot be edited right now.'
          : msg || 'Could not publish review.'
      );
    } finally {
      setSubmittingReview(false);
    }
  };

  const cafe = bundle?.cafe;
  const photos = bundle?.photos ?? [];
  const activePhoto = photos[activePhotoIndex]?.url ?? cafe?.coverImage ?? '';

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 flex flex-col gap-6">
      <Link
        to="/explore"
        className="inline-flex items-center gap-1.5 text-sm font-medium text-text-muted hover:text-deep-espresso w-fit"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        Back to Explore Cafés
      </Link>

      <SampleDataNotice source={source} />

      <ViewStateBoundary
        status={status}
        onRetry={() => void load()}
        emptyTitle="Café not found"
        emptyDescription="This listing may have moved or is still awaiting verification."
        emptyAction={
          <Link to="/explore">
            <Button>Browse Jaipur cafés</Button>
          </Link>
        }
      >
        {cafe && bundle && (
          <div className="flex flex-col gap-10">
            {/* Hero + Gallery */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
              <div className="lg:col-span-7 flex flex-col gap-3">
                <div className="aspect-[16/10] rounded-[20px] overflow-hidden border border-outline-soft bg-warm-cream">
                  <SafeImage
                    src={activePhoto}
                    alt={`${cafe.name} photo ${activePhotoIndex + 1}`}
                    className="w-full h-full object-cover"
                  />
                </div>
                {photos.length > 1 && (
                  <div className="grid grid-cols-3 sm:grid-cols-4 gap-3">
                    {photos.map((photo, idx) => (
                      <button
                        key={photo.id}
                        type="button"
                        onClick={() => setActivePhotoIndex(idx)}
                        aria-label={`Show photo ${idx + 1}: ${photo.caption}`}
                        className={`aspect-[4/3] rounded-[12px] overflow-hidden border cursor-pointer transition-all ${
                          idx === activePhotoIndex
                            ? 'border-deep-espresso ring-2 ring-deep-espresso/25'
                            : 'border-outline-soft opacity-80 hover:opacity-100'
                        }`}
                      >
                        <SafeImage src={photo.url} alt={photo.caption} className="w-full h-full object-cover" />
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div className="lg:col-span-5 flex flex-col gap-5">
                <div>
                  <div className="flex items-center gap-3 text-xs text-text-muted">
                    <StatusText status={cafe.isOpenNow ? 'open' : 'closed'} />
                    <span aria-hidden="true">·</span>
                    <span>{cafe.locality}</span>
                  </div>
                  <h1 className="font-headline text-3xl sm:text-4xl text-deep-espresso mt-2">
                    {cafe.name}
                  </h1>
                  <p className="text-sm text-text-muted mt-3 leading-relaxed">{cafe.description}</p>
                </div>

                <Card className="p-5 flex flex-col gap-3">
                  <div className="flex items-center justify-between text-sm">
                    <span className="inline-flex items-center gap-1.5 text-deep-espresso font-semibold font-mono tabular-nums">
                      <Star className="h-4 w-4 fill-deep-espresso" aria-hidden="true" />
                      {cafe.rating.toFixed(1)}
                    </span>
                    <span className="text-xs text-text-muted font-mono tabular-nums">
                      {cafe.reviewCount} reviews {source === 'sample' ? '(sample)' : ''}
                    </span>
                  </div>
                  <div className="flex items-start gap-2.5 text-sm text-text-muted">
                    <MapPin className="h-4 w-4 mt-0.5 shrink-0 text-deep-espresso" aria-hidden="true" />
                    <span>{cafe.address}</span>
                  </div>
                  <div className="flex items-center gap-2.5 text-sm text-text-muted">
                    <Clock className="h-4 w-4 shrink-0 text-deep-espresso" aria-hidden="true" />
                    <span>
                      Open until {cafe.openUntil} · {formatINR(cafe.priceForTwoINR)} for two
                    </span>
                  </div>
                </Card>

                <div className="flex flex-wrap gap-3">
                  <Button
                    variant={isFavourite(cafe.id) ? 'primary' : 'secondary'}
                    onClick={() => {
                      toggleFavourite(cafe.id);
                      showToast({
                        title: isFavourite(cafe.id) ? 'Removed from favourites' : 'Saved to favourites',
                        description: cafe.name,
                      });
                    }}
                    leftIcon={
                      <Heart
                        className={`h-4 w-4 ${isFavourite(cafe.id) ? 'fill-current' : ''}`}
                        aria-hidden="true"
                      />
                    }
                  >
                    {isFavourite(cafe.id) ? 'Saved' : 'Save café'}
                  </Button>
                  <Button
                    variant="secondary"
                    onClick={() => {
                      const res = toggleCompare(cafe);
                      showToast(
                        res.limitReached
                          ? { title: 'Compare limit reached', description: 'Max 3 cafés.', variant: 'warning' }
                          : { title: res.added ? 'Added to compare' : 'Removed from compare', description: cafe.name }
                      );
                    }}
                  >
                    {isCompared(cafe.id) ? 'In compare' : 'Add to compare'}
                  </Button>
                </div>

                {bundle.facilities.length > 0 && (
                  <div>
                    <h2 className="text-xs font-semibold text-deep-espresso mb-1.5">Facilities</h2>
                    <p className="text-sm text-text-muted leading-relaxed">
                      {bundle.facilities.join(' · ')}
                    </p>
                  </div>
                )}
              </div>
            </div>

            {/* Menu + Offers */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
              <section className="lg:col-span-8 flex flex-col gap-4">
                <h2 className="font-headline text-2xl text-deep-espresso">Menu</h2>
                <Card className="divide-y divide-outline-soft/70">
                  {bundle.menus.length === 0 ? (
                    <p className="p-6 text-sm text-text-muted">No menu items published yet.</p>
                  ) : (
                    bundle.menus.map((item) => (
                      <div key={item.id} className="p-5 flex items-start justify-between gap-4">
                        <div>
                          <p className="text-xs text-text-muted">
                            {item.category} · {item.isVeg ? 'Veg' : 'Non-veg'}
                          </p>
                          <h3 className="font-headline text-lg text-deep-espresso mt-0.5">
                            {item.name}
                          </h3>
                          <p className="text-sm text-text-muted mt-1">{item.description}</p>
                        </div>
                        <span className="font-mono text-sm font-medium text-deep-espresso tabular-nums shrink-0">
                          {formatINR(item.priceINR)}
                        </span>
                      </div>
                    ))
                  )}
                </Card>
              </section>

              <aside className="lg:col-span-4 flex flex-col gap-6">
                <div>
                  <h2 className="font-headline text-2xl text-deep-espresso mb-3">Location</h2>
                  <JaipurCafeMap
                    cafes={[cafe]}
                    selectedCafeId={cafe.id}
                    showLegend
                    className="h-56 w-full rounded-[16px]"
                  />
                  {(() => {
                    const { osmUrl, googleMapsUrl } = buildDirectionsUrls(
                      cafe.coordinates.lat,
                      cafe.coordinates.lng
                    );
                    const verified = isVerifiedCafe(cafe);
                    return (
                      <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-text-muted">
                        <span className="font-mono tabular-nums">
                          {cafe.coordinates.lat.toFixed(4)}°N, {cafe.coordinates.lng.toFixed(4)}°E ·{' '}
                          <span className={verified ? 'text-sage-deep font-semibold' : 'text-[#9A6324] font-semibold'}>
                            {verified ? 'Verified' : `Unverified (${cafe.verificationStatus})`}
                          </span>
                        </span>
                        <div className="flex items-center gap-3 font-semibold">
                          <a
                            href={osmUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-sage-deep hover:underline"
                          >
                            OSM Directions
                          </a>
                          <a
                            href={googleMapsUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-sage-deep hover:underline"
                          >
                            Google Maps
                          </a>
                        </div>
                      </div>
                    );
                  })()}
                </div>

                <div className="flex flex-col gap-3">
                  <h2 className="font-headline text-2xl text-deep-espresso">Active Offers</h2>
                  {bundle.offers.length === 0 ? (
                    <Card className="p-5 text-sm text-text-muted">No active promotions right now.</Card>
                  ) : (
                    bundle.offers.map((offer) => (
                      <Card key={offer.id} className="p-5 flex flex-col gap-2">
                        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-sage-deep">
                          <Tag className="h-3.5 w-3.5" aria-hidden="true" />
                          {offer.discountLabel}
                        </span>
                        <h3 className="font-headline text-lg text-deep-espresso">{offer.title}</h3>
                        <p className="text-sm text-text-muted">{offer.description}</p>
                        <div className="pt-2 flex items-center justify-between text-xs">
                          <code className="font-mono font-semibold text-deep-espresso bg-warm-cream px-2.5 py-1 rounded-[6px]">
                            {offer.code}
                          </code>
                          <span className="text-text-muted">Until {formatDateShort(offer.validUntil)}</span>
                        </div>
                      </Card>
                    ))
                  )}
                </div>

                {/* Historical Crowd Estimate (strictly labeled as estimate, never live) */}
                <Card className="p-5 flex flex-col gap-3">
                  <div>
                    <h2 className="font-headline text-xl text-deep-espresso">Typical Crowd Estimate</h2>
                    <p className="text-xs text-text-muted mt-0.5">
                      Historical estimate only — not a live crowd reading.
                    </p>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <label className="text-xs text-text-muted flex flex-col gap-1">
                      Day
                      <select
                        value={crowdDay}
                        onChange={(e) => setCrowdDay(Number(e.target.value))}
                        className="rounded-[10px] border border-outline-soft bg-ivory px-2.5 py-1.5 text-xs text-deep-espresso"
                      >
                        {DAY_LABELS.map((label, idx) => (
                          <option key={label} value={idx}>
                            {label}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="text-xs text-text-muted flex flex-col gap-1">
                      Hour
                      <select
                        value={crowdHour}
                        onChange={(e) => setCrowdHour(Number(e.target.value))}
                        className="rounded-[10px] border border-outline-soft bg-ivory px-2.5 py-1.5 text-xs text-deep-espresso"
                      >
                        {[8, 10, 12, 14, 16, 17, 19, 21].map((hr) => (
                          <option key={hr} value={hr}>
                            {hr}:00
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>
                  {crowdEstimate?.status === 'estimated' ? (
                    <div className="text-xs text-deep-espresso flex flex-col gap-1 pt-2 border-t border-outline-soft/70">
                      <p>
                        Estimated crowd:{' '}
                        <strong className="capitalize">{crowdEstimate.estimatedCrowdLevel}</strong>
                        {crowdEstimate.estimatedNoiseLevel ? (
                          <> · Noise: <span className="capitalize">{crowdEstimate.estimatedNoiseLevel}</span></>
                        ) : null}
                      </p>
                      <p className="text-text-muted font-mono tabular-nums">
                        Based on {crowdEstimate.observationsUsed} historical observation(s)
                        {crowdEstimate.confidence != null
                          ? ` · Confidence ${Math.round(crowdEstimate.confidence * 100)}%`
                          : ''}
                      </p>
                    </div>
                  ) : (
                    <p className="text-xs text-text-muted pt-2 border-t border-outline-soft/70 leading-relaxed">
                      {crowdEstimate?.disclaimer ??
                        'Insufficient historical observations to estimate crowd levels yet.'}
                    </p>
                  )}
                </Card>
              </aside>
            </div>

            {/* Reviews + Intelligence Summary + Submit Form */}
            <section className="flex flex-col gap-6">
              <h2 className="font-headline text-2xl text-deep-espresso">Guest Reviews</h2>

              {reviewIntel && (
                <Card className="p-5 flex flex-col gap-3 bg-warm-cream/40">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="font-headline text-lg text-deep-espresso">Review Intelligence Summary</h3>
                    <span className="text-xs text-text-muted font-mono tabular-nums">
                      {reviewIntel.totalReviewsAnalyzed} analyzed · {reviewIntel.mode === 'live' ? 'FastAPI' : 'Local analysis'}
                    </span>
                  </div>
                  <p className="text-sm text-text-muted leading-relaxed">{reviewIntel.summary}</p>
                  {reviewIntel.status === 'ready' && (
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-3 border-t border-outline-soft/70 text-xs">
                      <div>
                        <p className="font-semibold text-deep-espresso mb-1">Sentiment split</p>
                        <p className="text-text-muted font-mono tabular-nums">
                          {reviewIntel.sentimentCounts.positive} pos · {reviewIntel.sentimentCounts.neutral} neu ·{' '}
                          {reviewIntel.sentimentCounts.negative} neg
                        </p>
                      </div>
                      <div>
                        <p className="font-semibold text-deep-espresso mb-1">Positive themes</p>
                        <p className="text-text-muted">
                          {reviewIntel.positiveThemes.length > 0 ? reviewIntel.positiveThemes.join(', ') : 'None yet'}
                        </p>
                      </div>
                      <div>
                        <p className="font-semibold text-deep-espresso mb-1">Recurring watch areas</p>
                        <p className="text-text-muted">
                          {reviewIntel.commonComplaints.length > 0
                            ? reviewIntel.commonComplaints.join(', ')
                            : 'No recurring complaints'}
                        </p>
                      </div>
                    </div>
                  )}
                  {reviewIntel.facilityFeedback.length > 0 && (
                    <p className="text-xs text-text-muted">
                      <span className="font-semibold text-deep-espresso">Facility mentions: </span>
                      {reviewIntel.facilityFeedback
                        .map((f) => `${f.facility} (${f.mentions})`)
                        .join(' · ')}
                    </p>
                  )}
                </Card>
              )}

              <Card className="p-6">
                <form onSubmit={(e) => void handleReviewSubmit(e)} className="flex flex-col gap-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="font-headline text-lg text-deep-espresso">Write a review</h3>
                    <div className="flex items-center gap-1" role="radiogroup" aria-label="Select rating">
                      {[1, 2, 3, 4, 5].map((star) => (
                        <button
                          key={star}
                          type="button"
                          onClick={() => setRating(star)}
                          aria-label={`${star} stars`}
                          aria-pressed={rating === star}
                          className="p-1 cursor-pointer"
                        >
                          <Star
                            className={`h-5 w-5 ${
                              star <= rating ? 'fill-deep-espresso text-deep-espresso' : 'text-outline-soft'
                            }`}
                            aria-hidden="true"
                          />
                        </button>
                      ))}
                    </div>
                  </div>
                  <TextAreaField
                    label="Your experience"
                    placeholder="Share notes on coffee quality, Wi-Fi, noise level, or seating..."
                    value={comment}
                    onChange={(e) => setComment(e.target.value)}
                    error={reviewError}
                    required
                  />
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    {!isAuthenticated && source === 'live' && (
                      <p className="text-xs text-text-muted">
                        <Link to="/login" className="underline text-deep-espresso font-semibold">
                          Sign in
                        </Link>{' '}
                        to publish a verified review.
                      </p>
                    )}
                    <Button
                      type="submit"
                      size="sm"
                      isLoading={submittingReview}
                      className="ml-auto"
                    >
                      Submit review
                    </Button>
                  </div>
                </form>
              </Card>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {bundle.reviews.length === 0 ? (
                  <Card className="p-6 text-sm text-text-muted md:col-span-2">
                    No reviews yet. Share the first note about {cafe.name}.
                  </Card>
                ) : (
                  bundle.reviews.map((rev) => (
                    <Card key={rev.id} className="p-5 flex flex-col gap-3">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2.5">
                          <span className="w-8 h-8 rounded-full bg-warm-cream text-deep-espresso text-xs font-semibold flex items-center justify-center">
                            {rev.authorInitials}
                          </span>
                          <div>
                            <p className="text-sm font-semibold text-deep-espresso">{rev.authorName}</p>
                            <p className="text-xs text-text-muted">{formatDateShort(rev.createdAt)}</p>
                          </div>
                        </div>
                        <span className="font-mono text-xs font-medium text-deep-espresso tabular-nums">
                          {rev.rating.toFixed(1)} / 5
                        </span>
                      </div>
                      <p className="text-sm text-text-muted leading-relaxed">{rev.comment}</p>
                      {rev.ownerReply && (
                        <div className="pt-3 border-t border-outline-soft/70 text-xs text-text-muted">
                          <span className="font-semibold text-deep-espresso">Owner reply: </span>
                          {rev.ownerReply}
                        </div>
                      )}
                    </Card>
                  ))
                )}
              </div>
            </section>
          </div>
        )}
      </ViewStateBoundary>
    </div>
  );
}
