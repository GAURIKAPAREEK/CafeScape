import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { AlertCircle, CheckCircle2, Clock, Eye, Heart, MessageSquare, Star } from 'lucide-react';
import {
  Button,
  Card,
  SampleDataNotice,
  StatCard,
  StatusText,
  useToast,
  ViewStateBoundary,
} from '@/components/ui';
import { useAuth } from '@/context/AuthContext';
import { useOwnerCafe } from '@/context/OwnerCafeContext';
import { ownerService } from '@/services/ownerService';
import type { OwnerEngagementStats, OwnerReviewRecord } from '@/types';
import { formatDateShort } from '@/utils/format';

export function OwnerOverviewPage() {
  const { user } = useAuth();
  const { activeCafe, source, status, refreshCafes } = useOwnerCafe();
  const { showToast } = useToast();

  const [stats, setStats] = useState<OwnerEngagementStats | null>(null);
  const [recentReviews, setRecentReviews] = useState<OwnerReviewRecord[]>([]);
  const [resubmitting, setResubmitting] = useState(false);

  useEffect(() => {
    void refreshCafes();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!activeCafe) return;
    let active = true;
    void Promise.all([
      ownerService.getEngagementStats(activeCafe.id),
      ownerService.listReviews(activeCafe.id),
    ])
      .then(([sRes, rRes]) => {
        if (!active) return;
        setStats(sRes.data);
        setRecentReviews(rRes.data.slice(0, 4));
      })
      .catch(() => {
        if (!active) return;
        setStats(null);
        setRecentReviews([]);
      });
    return () => {
      active = false;
    };
  }, [activeCafe]);

  const handleResubmit = async () => {
    if (!activeCafe) return;
    setResubmitting(true);
    try {
      await ownerService.resubmitRejectedCafe(activeCafe.id);
      await refreshCafes(activeCafe.id);
      showToast({
        title: 'Resubmitted for verification',
        description: `${activeCafe.name} is back in the admin review queue.`,
      });
    } catch (err) {
      showToast({ title: 'Could not resubmit', description: (err as Error).message, variant: 'error' });
    } finally {
      setResubmitting(false);
    }
  };

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-headline text-3xl text-deep-espresso">
            Welcome{user?.fullName ? `, ${user.fullName.split(' ')[0]}` : ''}
          </h1>
          <p className="text-sm text-text-muted mt-1">
            {activeCafe
              ? `Recorded activity for ${activeCafe.name} in ${activeCafe.locality}, Jaipur.`
              : 'Submit your first Jaipur café listing to begin verification.'}
          </p>
        </div>
        <div className="flex flex-wrap gap-2.5">
          <Link to="/owner/submit">
            <Button variant="secondary" size="sm">Submit new listing</Button>
          </Link>
          <Link to="/owner/menu">
            <Button size="sm">Manage menu</Button>
          </Link>
        </div>
      </div>

      <SampleDataNotice
        source={source}
        message="Showing sample preview state until Supabase is connected. No revenue, footfall, or view counts are fabricated."
      />

      <ViewStateBoundary
        status={status}
        onRetry={() => void refreshCafes()}
        emptyTitle="No café listings yet"
        emptyDescription="Submit your Jaipur café details to enter the admin verification queue."
        emptyAction={
          <Link to="/owner/submit">
            <Button>Submit a café listing</Button>
          </Link>
        }
      >
        {activeCafe && (
          <div className="flex flex-col gap-6">
            {/* Verification Status Banner */}
            {activeCafe.verificationStatus === 'pending' && (
              <Card className="p-5 border-sage/40 bg-sage-tint/40 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-start gap-3">
                  <Clock className="h-5 w-5 text-sage-deep shrink-0 mt-0.5" aria-hidden="true" />
                  <div>
                    <p className="text-sm font-semibold text-deep-espresso">
                      Pending admin verification
                    </p>
                    <p className="text-xs text-text-muted mt-0.5">
                      This listing stays hidden from public Jaipur discovery until approved by an administrator.
                    </p>
                  </div>
                </div>
                <StatusText status="pending" />
              </Card>
            )}

            {activeCafe.verificationStatus === 'rejected' && (
              <Card className="p-5 border-error/40 bg-error-container/30 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-start gap-3">
                  <AlertCircle className="h-5 w-5 text-error shrink-0 mt-0.5" aria-hidden="true" />
                  <div>
                    <p className="text-sm font-semibold text-deep-espresso">
                      Updates requested before approval
                    </p>
                    <p className="text-xs text-charcoal mt-0.5">
                      {activeCafe.rejectionReason || 'Review your café details, address, and opening hours.'}
                    </p>
                  </div>
                </div>
                <div className="flex gap-2">
                  <Link to="/owner/profile">
                    <Button variant="secondary" size="sm">Edit details</Button>
                  </Link>
                  <Button size="sm" isLoading={resubmitting} onClick={() => void handleResubmit()}>
                    Resubmit
                  </Button>
                </div>
              </Card>
            )}

            {activeCafe.verificationStatus === 'approved' && (
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-text-muted">
                <span className="inline-flex items-center gap-1.5 text-sage-deep font-semibold">
                  <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                  Verified & live on CafeScape Jaipur
                </span>
                <Link to={`/cafes/${activeCafe.slug}`} className="font-semibold text-deep-espresso hover:underline">
                  View public listing →
                </Link>
              </div>
            )}

            {/* Real Recorded Metrics Only */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <StatCard
                label="Profile views (30d)"
                value={String(stats?.profileViews30d ?? 0)}
                detail={stats && stats.profileViews30d > 0 ? 'From recorded analytics' : 'No views recorded yet'}
                icon={<Eye className="h-4 w-4" aria-hidden="true" />}
              />
              <StatCard
                label="Favourites saved"
                value={String(stats?.favouritesCount ?? 0)}
                detail="Verified customer saves"
                icon={<Heart className="h-4 w-4" aria-hidden="true" />}
              />
              <StatCard
                label="Average rating"
                value={stats && stats.reviewCount > 0 ? stats.ratingAvg.toFixed(1) : '—'}
                detail={`${stats?.reviewCount ?? 0} published review${stats?.reviewCount === 1 ? '' : 's'}`}
                icon={<Star className="h-4 w-4" aria-hidden="true" />}
              />
              <StatCard
                label="Awaiting reply"
                value={String(stats?.unansweredReviews ?? 0)}
                detail="Published guest reviews"
                icon={<MessageSquare className="h-4 w-4" aria-hidden="true" />}
              />
            </div>

            {/* Daily Views Chart (honest empty state when no recorded rows) */}
            <Card className="p-6 flex flex-col gap-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="font-headline text-xl text-deep-espresso">Profile Views Trend</h2>
                  <p className="text-xs text-text-muted">Daily recorded discovery views (last 30 days).</p>
                </div>
                <Link to="/owner/analytics" className="text-xs font-semibold text-sage-deep hover:underline">
                  Full engagement →
                </Link>
              </div>

              {!stats || stats.dailySeries.length === 0 ? (
                <div className="py-12 text-center rounded-[12px] bg-warm-cream/40 border border-outline-soft/70 text-sm text-text-muted">
                  No daily view records yet. As guests browse your listing, actual counts will appear here automatically.
                </div>
              ) : (
                <div className="h-64 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={stats.dailySeries} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                      <defs>
                        <linearGradient id="sageFillOwner" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor="#6E8268" stopOpacity={0.28} />
                          <stop offset="95%" stopColor="#6E8268" stopOpacity={0.02} />
                        </linearGradient>
                      </defs>
                      <CartesianGrid strokeDasharray="3 3" stroke="#EAE0D2" />
                      <XAxis dataKey="label" tick={{ fill: '#50443F', fontSize: 12 }} axisLine={{ stroke: '#D4C3BB' }} />
                      <YAxis tick={{ fill: '#50443F', fontSize: 12 }} axisLine={{ stroke: '#D4C3BB' }} />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: '#FAF6F0',
                          border: '1px solid #D4C3BB',
                          borderRadius: '10px',
                          fontSize: '12px',
                        }}
                      />
                      <Area
                        type="monotone"
                        dataKey="profileViews"
                        name="Profile views"
                        stroke="#394C35"
                        strokeWidth={2}
                        fillOpacity={1}
                        fill="url(#sageFillOwner)"
                      />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              )}
            </Card>

            {/* Recent Reviews */}
            <section className="flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <h2 className="font-headline text-xl text-deep-espresso">Recent Guest Reviews</h2>
                <Link to="/owner/reviews" className="text-xs font-semibold text-sage-deep hover:underline">
                  Manage replies →
                </Link>
              </div>
              <Card className="divide-y divide-outline-soft/70">
                {recentReviews.length === 0 ? (
                  <p className="p-6 text-sm text-text-muted">No guest reviews recorded for this listing yet.</p>
                ) : (
                  recentReviews.map((rev) => (
                    <div key={rev.id} className="p-5 flex flex-col gap-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-sm font-semibold text-deep-espresso">{rev.authorName}</p>
                        <span className="font-mono text-xs text-text-muted tabular-nums">
                          {rev.rating.toFixed(1)} / 5 · {formatDateShort(rev.createdAt)}
                        </span>
                      </div>
                      <p className="text-sm text-text-muted">{rev.comment}</p>
                      <p className="text-xs font-medium text-sage-deep">
                        {rev.ownerReply ? 'Replied' : 'Awaiting your reply'}
                      </p>
                    </div>
                  ))
                )}
              </Card>
            </section>
          </div>
        )}
      </ViewStateBoundary>
    </div>
  );
}
