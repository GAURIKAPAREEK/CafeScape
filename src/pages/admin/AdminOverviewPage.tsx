import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { CheckCircle2, ClipboardCheck, Flag, Users } from 'lucide-react';
import {
  Button,
  Card,
  SampleDataNotice,
  StatCard,
  ViewStateBoundary,
} from '@/components/ui';
import { adminService } from '@/services/adminService';
import type { DataSource } from '@/services/customerDataService';
import type { AdminAuditEntry, AdminPlatformAnalytics, AsyncViewStatus } from '@/types';
import { formatDateTime } from '@/utils/format';

export function AdminOverviewPage() {
  const [analytics, setAnalytics] = useState<AdminPlatformAnalytics | null>(null);
  const [audit, setAudit] = useState<AdminAuditEntry[]>([]);
  const [source, setSource] = useState<DataSource>('sample');
  const [status, setStatus] = useState<AsyncViewStatus>('loading');

  const load = async () => {
    setStatus('loading');
    try {
      const [aRes, logRes] = await Promise.all([
        adminService.getPlatformAnalytics(),
        adminService.getAuditLog(),
      ]);
      setSource(aRes.source);
      setAnalytics(aRes.data);
      setAudit(logRes.data.slice(0, 6));
      setStatus('ready');
    } catch {
      setStatus('error');
    }
  };

  useEffect(() => {
    void load();
  }, []);

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-headline text-3xl text-deep-espresso">Platform Command Center</h1>
          <p className="text-sm text-text-muted mt-1">
            Jaipur verification queue, moderation oversight, and immutable audit activity.
          </p>
        </div>
        <Link to="/admin/verification">
          <Button size="sm">Review pending requests</Button>
        </Link>
      </div>

      <SampleDataNotice
        source={source}
        message="Showing sample preview data until Supabase is configured. All admin mutations enforce server-side role checks in live mode."
      />

      <ViewStateBoundary status={status} onRetry={() => void load()}>
        {analytics && (
          <div className="flex flex-col gap-6">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <StatCard
                label="Pending submissions"
                value={String(analytics.pendingCafes)}
                detail={`${analytics.rejectedCafes} rejected · ${analytics.suspendedCafes} suspended`}
                icon={<ClipboardCheck className="h-4 w-4" aria-hidden="true" />}
              />
              <StatCard
                label="Approved Jaipur cafés"
                value={String(analytics.approvedCafes)}
                detail={`${analytics.activeOffers} active offers`}
                icon={<CheckCircle2 className="h-4 w-4" aria-hidden="true" />}
              />
              <StatCard
                label="Open reports"
                value={String(analytics.openReports)}
                detail={`${analytics.flaggedReviews} flagged reviews`}
                icon={<Flag className="h-4 w-4" aria-hidden="true" />}
              />
              <StatCard
                label="Registered accounts"
                value={String(analytics.totalCustomers + analytics.totalOwners)}
                detail={`${analytics.totalCustomers} customers · ${analytics.totalOwners} owners`}
                icon={<Users className="h-4 w-4" aria-hidden="true" />}
              />
            </div>

            <Card className="p-6 flex flex-col gap-4">
              <div>
                <h2 className="font-headline text-xl text-deep-espresso">Monthly Verification Volume</h2>
                <p className="text-xs text-text-muted">Recorded approvals and rejections from the audit trail.</p>
              </div>
              {analytics.monthlyVerifications.length === 0 ? (
                <div className="py-10 text-center rounded-[12px] bg-warm-cream/40 border border-outline-soft/70 text-sm text-text-muted">
                  No verification decisions recorded in the last 6 months yet.
                </div>
              ) : (
                <div className="h-64 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={analytics.monthlyVerifications} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#EAE0D2" />
                      <XAxis dataKey="label" tick={{ fill: '#50443F', fontSize: 12 }} axisLine={{ stroke: '#D4C3BB' }} />
                      <YAxis allowDecimals={false} tick={{ fill: '#50443F', fontSize: 12 }} axisLine={{ stroke: '#D4C3BB' }} />
                      <Tooltip />
                      <Bar dataKey="value" name="Approved" fill="#3B2314" radius={[6, 6, 0, 0]} />
                      <Bar dataKey="secondary" name="Rejected / Corrections" fill="#6E8268" radius={[6, 6, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </Card>

            <section className="flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <h2 className="font-headline text-xl text-deep-espresso">Recent Activity Audit</h2>
                <Link to="/admin/settings" className="text-xs font-semibold text-sage-deep hover:underline">
                  Full audit log →
                </Link>
              </div>
              <Card className="divide-y divide-outline-soft/70">
                {audit.length === 0 ? (
                  <p className="p-6 text-sm text-text-muted">No administrative actions recorded yet.</p>
                ) : (
                  audit.map((entry) => (
                    <div key={entry.id} className="p-4 flex flex-wrap items-center justify-between gap-2 text-sm">
                      <div>
                        <span className="font-semibold text-deep-espresso">{entry.adminName}</span>{' '}
                        <span className="text-text-muted">{entry.action.replace(/_/g, ' ')}</span>{' '}
                        <span className="font-medium text-charcoal">{entry.targetEntity}</span>
                      </div>
                      <span className="font-mono text-xs text-text-muted tabular-nums">
                        {formatDateTime(entry.timestampIso)}
                      </span>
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
