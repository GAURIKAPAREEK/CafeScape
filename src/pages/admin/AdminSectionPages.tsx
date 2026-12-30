import { useEffect, useRef, useState } from 'react';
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
import { Pencil, Plus, Trash2 } from 'lucide-react';
import {
  Button,
  Card,
  ConfirmModal,
  DataTable,
  Modal,
  SampleDataNotice,
  SearchBar,
  StatCard,
  StatusText,
  TextAreaField,
  TextField,
  useToast,
  ViewStateBoundary,
} from '@/components/ui';
import { env } from '@/config/env';
import { useAuth } from '@/context/AuthContext';
import { adminService } from '@/services/adminService';
import type { DataSource } from '@/services/customerDataService';
import type {
  AdminAuditEntry,
  AdminCafeRow,
  AdminCategoryRow,
  AdminLocalityRow,
  AdminOfferRow,
  AdminPlatformAnalytics,
  AdminReviewRow,
  AdminUserRow,
  AsyncViewStatus,
  ModerationReport,
} from '@/types';
import { formatDateShort, formatDateTime, formatINR } from '@/utils/format';

// ---------------------------------------------------------------------------
// 1. Approved Cafés (feature toggle + suspend fraudulent/misleading listings)
// ---------------------------------------------------------------------------
export function AdminApprovedCafesPage() {
  const { user } = useAuth();
  const { showToast } = useToast();
  const [cafes, setCafes] = useState<AdminCafeRow[]>([]);
  const [source, setSource] = useState<DataSource>('sample');
  const [status, setStatus] = useState<AsyncViewStatus>('loading');
  const [search, setSearch] = useState('');
  const [suspending, setSuspending] = useState<AdminCafeRow | null>(null);
  const [reason, setReason] = useState('');
  const [importingOsm, setImportingOsm] = useState(false);
  const [importingCsv, setImportingCsv] = useState(false);
  const csvInputRef = useRef<HTMLInputElement | null>(null);

  const load = async () => {
    setStatus('loading');
    try {
      const res = await adminService.listCafes('approved');
      setSource(res.source);
      setCafes(res.data);
      setStatus('ready');
    } catch {
      setStatus('error');
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const filtered = cafes.filter(
    (c) =>
      c.name.toLowerCase().includes(search.toLowerCase()) ||
      c.locality.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-headline text-3xl text-deep-espresso">Approved Cafés</h1>
          <p className="text-sm text-text-muted mt-1">Manage live Jaipur listings, featured flags, or suspend misleading entries.</p>
        </div>
        {env.isBackendConfigured && (
          <div className="flex flex-wrap items-center gap-2">
            <input
              ref={csvInputRef}
              type="file"
              accept=".csv,text/csv"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = '';
                if (!file) return;
                setImportingCsv(true);
                void adminService
                  .importCsvJaipurCafes(file, true)
                  .then((res) => {
                    showToast({
                      title: 'CSV cafés imported',
                      description: `${res.imported_new} new added · ${res.updated_existing} existing updated · ${res.skipped_non_cafe} non-café rows skipped.`,
                    });
                    return load();
                  })
                  .catch((err) =>
                    showToast({ title: 'CSV import failed', description: (err as Error).message, variant: 'error' })
                  )
                  .finally(() => setImportingCsv(false));
              }}
            />
            <Button
              variant="secondary"
              size="sm"
              isLoading={importingCsv}
              onClick={() => csvInputRef.current?.click()}
            >
              Import Zomato CSV
            </Button>
            <Button
              variant="secondary"
              size="sm"
              isLoading={importingOsm}
              onClick={() => {
                setImportingOsm(true);
                void adminService
                  .importOsmJaipurCafes()
                  .then((res) => {
                    showToast({
                      title: 'Jaipur cafés imported',
                      description: `Found ${res.found_in_osm} in OpenStreetMap · ${res.imported_new} new added.`,
                    });
                    return load();
                  })
                  .catch((err) =>
                    showToast({ title: 'OSM import failed', description: (err as Error).message, variant: 'error' })
                  )
                  .finally(() => setImportingOsm(false));
              }}
            >
              Import All Jaipur Cafés (OSM)
            </Button>
          </div>
        )}
      </div>
      <SampleDataNotice source={source} />
      <SearchBar value={search} onChange={setSearch} placeholder="Search approved cafés..." ariaLabel="Search approved cafés" />

      <ViewStateBoundary status={status} onRetry={() => void load()}>
        <DataTable
          rows={filtered}
          getRowId={(r) => r.id}
          emptyMessage="No approved cafés found."
          columns={[
            {
              key: 'name',
              header: 'Café',
              sortable: true,
              sortValue: (r) => r.name,
              render: (r) => (
                <div>
                  <Link to={`/cafes/${r.slug}`} className="font-semibold text-deep-espresso hover:underline">
                    {r.name}
                  </Link>
                  <p className="text-xs text-text-muted">{r.locality} · {r.ownerName}</p>
                </div>
              ),
            },
            {
              key: 'rating',
              header: 'Rating',
              align: 'right',
              render: (r) => <span className="font-mono tabular-nums">{r.ratingAvg > 0 ? r.ratingAvg.toFixed(1) : '—'}</span>,
            },
            {
              key: 'price',
              header: 'Price for two',
              align: 'right',
              render: (r) => <span className="font-mono tabular-nums">{formatINR(r.priceForTwoINR)}</span>,
            },
            {
              key: 'featured',
              header: 'Featured',
              render: (r) => (
                <button
                  type="button"
                  onClick={() =>
                    void adminService
                      .setCafeFeatured(r.id, r.name, !r.isFeatured, user?.fullName ?? 'Admin')
                      .then(() => load())
                      .then(() => showToast({ title: r.isFeatured ? 'Removed featured badge' : 'Marked as featured' }))
                      .catch((err) =>
                        showToast({ title: 'Could not update featured state', description: (err as Error).message, variant: 'error' })
                      )
                  }
                  className={`text-xs font-semibold cursor-pointer ${r.isFeatured ? 'text-sage-deep' : 'text-text-muted hover:text-deep-espresso'}`}
                >
                  {r.isFeatured ? 'Featured' : 'Set featured'}
                </button>
              ),
            },
            {
              key: 'actions',
              header: 'Actions',
              align: 'right',
              render: (r) => (
                <Button
                  variant="danger"
                  size="sm"
                  onClick={() => {
                    setSuspending(r);
                    setReason('');
                  }}
                >
                  Suspend
                </Button>
              ),
            },
          ]}
        />
      </ViewStateBoundary>

      <Modal
        open={Boolean(suspending)}
        title={`Suspend "${suspending?.name ?? ''}"?`}
        description="Suspended cafés are immediately hidden from public Jaipur discovery and logged in the audit trail."
        onClose={() => setSuspending(null)}
        footer={
          <>
            <Button variant="secondary" onClick={() => setSuspending(null)}>Cancel</Button>
            <Button
              variant="danger"
              disabled={reason.trim().length < 5}
              onClick={() => {
                if (!suspending) return;
                void adminService
                  .reviewCafeListing(suspending.id, suspending.name, 'suspended', reason, user?.fullName ?? 'Admin')
                  .then(() => {
                    setSuspending(null);
                    showToast({ title: 'Listing suspended', description: suspending.name });
                    return load();
                  })
                  .catch((err) =>
                    showToast({ title: 'Could not suspend', description: (err as Error).message, variant: 'error' })
                  );
              }}
            >
              Confirm suspension
            </Button>
          </>
        }
      >
        <TextAreaField
          label="Suspension reason (minimum 5 characters)"
          required
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          placeholder="Describe the misleading claim, spam, or policy violation..."
        />
      </Modal>
    </div>
  );
}

// ---------------------------------------------------------------------------
// 2. Rejected & Suspended Listings (restore option with confirmation)
// ---------------------------------------------------------------------------
export function AdminRejectedCafesPage() {
  const { user } = useAuth();
  const { showToast } = useToast();
  const [cafes, setCafes] = useState<AdminCafeRow[]>([]);
  const [source, setSource] = useState<DataSource>('sample');
  const [status, setStatus] = useState<AsyncViewStatus>('loading');
  const [restoring, setRestoring] = useState<AdminCafeRow | null>(null);

  const load = async () => {
    setStatus('loading');
    try {
      const [rej, sus] = await Promise.all([
        adminService.listCafes('rejected'),
        adminService.listCafes('suspended'),
      ]);
      setSource(rej.source);
      setCafes([...sus.data, ...rej.data]);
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
      <div>
        <h1 className="font-headline text-3xl text-deep-espresso">Rejected & Suspended Listings</h1>
        <p className="text-sm text-text-muted mt-1">Review flagged listings and restore them once corrections are verified.</p>
      </div>
      <SampleDataNotice source={source} />
      <ViewStateBoundary status={status} onRetry={() => void load()}>
        <DataTable
          rows={cafes}
          getRowId={(r) => r.id}
          emptyMessage="No rejected or suspended listings."
          columns={[
            { key: 'name', header: 'Café', render: (r) => <span className="font-semibold text-deep-espresso">{r.name}</span> },
            { key: 'locality', header: 'Locality', render: (r) => r.locality },
            { key: 'status', header: 'Status', render: (r) => <StatusText status={r.verificationStatus} /> },
            { key: 'reason', header: 'Reason', render: (r) => <span className="text-xs text-text-muted">{r.rejectionReason || '—'}</span> },
            {
              key: 'actions',
              header: 'Actions',
              align: 'right',
              render: (r) => (
                <Button variant="sage" size="sm" onClick={() => setRestoring(r)}>
                  Restore
                </Button>
              ),
            },
          ]}
        />
      </ViewStateBoundary>

      <ConfirmModal
        open={Boolean(restoring)}
        title="Restore listing to Approved?"
        description={`"${restoring?.name ?? ''}" will become visible again across CafeScape Jaipur.`}
        confirmLabel="Restore listing"
        onClose={() => setRestoring(null)}
        onConfirm={() => {
          if (!restoring) return;
          void adminService
            .reviewCafeListing(restoring.id, restoring.name, 'restored', 'Restored after admin review', user?.fullName ?? 'Admin')
            .then(() => {
              showToast({ title: 'Listing restored', description: restoring.name });
              return load();
            })
            .catch((err) =>
              showToast({ title: 'Could not restore listing', description: (err as Error).message, variant: 'error' })
            );
        }}
      />
    </div>
  );
}

// ---------------------------------------------------------------------------
// 3. Registered Customers & 4. Registered Café Owners
// ---------------------------------------------------------------------------
function UserDirectory({ role, title, subtitle }: { role: 'customer' | 'owner'; title: string; subtitle: string }) {
  const { user: currentUser } = useAuth();
  const { showToast } = useToast();
  const [rows, setRows] = useState<AdminUserRow[]>([]);
  const [source, setSource] = useState<DataSource>('sample');
  const [status, setStatus] = useState<AsyncViewStatus>('loading');
  const [search, setSearch] = useState('');
  const [toggling, setToggling] = useState<AdminUserRow | null>(null);

  const load = async () => {
    setStatus('loading');
    try {
      const res = await adminService.listUsers(role);
      setSource(res.source);
      setRows(res.data);
      setStatus('ready');
    } catch {
      setStatus('error');
    }
  };

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [role]);

  const filtered = rows.filter(
    (u) =>
      u.fullName.toLowerCase().includes(search.toLowerCase()) ||
      u.email.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="font-headline text-3xl text-deep-espresso">{title}</h1>
        <p className="text-sm text-text-muted mt-1">{subtitle}</p>
      </div>
      <SampleDataNotice source={source} />
      <SearchBar value={search} onChange={setSearch} placeholder="Search by name or email..." ariaLabel={`Search ${title}`} />
      <ViewStateBoundary status={status} onRetry={() => void load()}>
        <DataTable
          rows={filtered}
          getRowId={(r) => r.id}
          emptyMessage="No matching accounts found."
          columns={[
            { key: 'name', header: 'Name', render: (r) => <span className="font-semibold text-deep-espresso">{r.fullName}</span> },
            { key: 'email', header: 'Email', render: (r) => r.email },
            ...(role === 'owner'
              ? [{ key: 'cafes', header: 'Listings', align: 'right' as const, render: (r: AdminUserRow) => <span className="font-mono tabular-nums">{r.cafeCount}</span> }]
              : []),
            { key: 'joined', header: 'Joined', render: (r) => <span className="font-mono text-xs tabular-nums">{formatDateShort(r.createdAt)}</span> },
            { key: 'status', header: 'Status', render: (r) => <StatusText status={r.isActive ? 'active' : 'suspended'} /> },
            {
              key: 'actions',
              header: 'Actions',
              align: 'right',
              render: (r) => (
                <Button variant={r.isActive ? 'danger' : 'sage'} size="sm" onClick={() => setToggling(r)}>
                  {r.isActive ? 'Suspend' : 'Reactivate'}
                </Button>
              ),
            },
          ]}
        />
      </ViewStateBoundary>

      <ConfirmModal
        open={Boolean(toggling)}
        title={toggling?.isActive ? 'Suspend account?' : 'Reactivate account?'}
        description={`Update account status for ${toggling?.email ?? ''}. This operation is recorded in the admin audit trail.`}
        confirmLabel={toggling?.isActive ? 'Suspend account' : 'Reactivate'}
        destructive={Boolean(toggling?.isActive)}
        onClose={() => setToggling(null)}
        onConfirm={() => {
          if (!toggling) return;
          void adminService
            .setUserActive(
              toggling.id,
              toggling.email,
              !toggling.isActive,
              toggling.isActive ? 'Suspended by admin' : 'Reactivated by admin',
              currentUser?.fullName ?? 'Admin'
            )
            .then(() => {
              showToast({ title: toggling.isActive ? 'Account suspended' : 'Account reactivated' });
              return load();
            })
            .catch((err) => showToast({ title: 'Action denied', description: (err as Error).message, variant: 'error' }));
        }}
      />
    </div>
  );
}

export function AdminUsersPage() {
  return (
    <UserDirectory
      role="customer"
      title="Registered Customers"
      subtitle="View explorer accounts and suspend abusive profiles."
    />
  );
}

export function AdminOwnersPage() {
  return (
    <UserDirectory
      role="owner"
      title="Registered Café Owners"
      subtitle="Manage verified Jaipur café partner accounts and listing ownership."
    />
  );
}

// ---------------------------------------------------------------------------
// 5. Review Moderation
// ---------------------------------------------------------------------------
export function AdminReviewsPage() {
  const { user } = useAuth();
  const { showToast } = useToast();
  const [reviews, setReviews] = useState<AdminReviewRow[]>([]);
  const [source, setSource] = useState<DataSource>('sample');
  const [status, setStatus] = useState<AsyncViewStatus>('loading');
  const [action, setAction] = useState<{ rev: AdminReviewRow; next: AdminReviewRow['status'] } | null>(null);

  const load = async () => {
    setStatus('loading');
    try {
      const res = await adminService.listReviews();
      setSource(res.source);
      setReviews(res.data);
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
      <div>
        <h1 className="font-headline text-3xl text-deep-espresso">Review Moderation</h1>
        <p className="text-sm text-text-muted mt-1">Hide, remove, or restore customer reviews across all Jaipur cafés.</p>
      </div>
      <SampleDataNotice source={source} />
      <ViewStateBoundary status={status} onRetry={() => void load()}>
        <DataTable
          rows={reviews}
          getRowId={(r) => r.id}
          columns={[
            {
              key: 'cafe',
              header: 'Café & Comment',
              render: (r) => (
                <div>
                  <p className="font-semibold text-deep-espresso">{r.cafeName} · {r.authorName}</p>
                  <p className="text-xs text-text-muted max-w-sm break-words">{r.comment}</p>
                </div>
              ),
            },
            { key: 'rating', header: 'Rating', align: 'right', render: (r) => <span className="font-mono tabular-nums">{r.rating.toFixed(1)}</span> },
            {
              key: 'status',
              header: 'Status',
              render: (r) => (
                <StatusText
                  status={r.status === 'published' ? 'approved' : r.status === 'flagged' ? 'flagged' : 'rejected'}
                  labelOverride={r.status}
                />
              ),
            },
            {
              key: 'actions',
              header: 'Actions',
              align: 'right',
              render: (r) => (
                <div className="inline-flex gap-1.5">
                  {r.status !== 'published' && (
                    <Button variant="sage" size="sm" onClick={() => setAction({ rev: r, next: 'published' })}>
                      Publish
                    </Button>
                  )}
                  {r.status !== 'hidden' && (
                    <Button variant="secondary" size="sm" onClick={() => setAction({ rev: r, next: 'hidden' })}>
                      Hide
                    </Button>
                  )}
                  {r.status !== 'removed' && (
                    <Button variant="danger" size="sm" onClick={() => setAction({ rev: r, next: 'removed' })}>
                      Remove
                    </Button>
                  )}
                </div>
              ),
            },
          ]}
        />
      </ViewStateBoundary>

      <ConfirmModal
        open={Boolean(action)}
        title={`Set review status to "${action?.next ?? ''}"?`}
        description={`Moderation action on ${action?.rev.authorName ?? ''}'s review for ${action?.rev.cafeName ?? ''} will be logged in the audit trail.`}
        confirmLabel="Confirm"
        destructive={action?.next === 'removed' || action?.next === 'hidden'}
        onClose={() => setAction(null)}
        onConfirm={() => {
          if (!action) return;
          void adminService
            .moderateReview(action.rev.id, action.rev.cafeName, action.next, `Moderated to ${action.next}`, user?.fullName ?? 'Admin')
            .then(() => {
              showToast({ title: `Review ${action.next}` });
              return load();
            })
            .catch((err) =>
              showToast({ title: 'Could not moderate review', description: (err as Error).message, variant: 'error' })
            );
        }}
      />
    </div>
  );
}

// ---------------------------------------------------------------------------
// 6. Report Management
// ---------------------------------------------------------------------------
export function AdminReportsPage() {
  const { user } = useAuth();
  const { showToast } = useToast();
  const [reports, setReports] = useState<ModerationReport[]>([]);
  const [source, setSource] = useState<DataSource>('sample');
  const [status, setStatus] = useState<AsyncViewStatus>('loading');
  const [resolving, setResolving] = useState<{ rep: ModerationReport; next: 'resolved' | 'dismissed' } | null>(null);
  const [note, setNote] = useState('');

  const load = async () => {
    setStatus('loading');
    try {
      const res = await adminService.getReports();
      setSource(res.source);
      setReports(res.data);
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
      <div>
        <h1 className="font-headline text-3xl text-deep-espresso">Reported Content</h1>
        <p className="text-sm text-text-muted mt-1">Investigate user reports for fraudulent cafés, reviews, or misleading offers.</p>
      </div>
      <SampleDataNotice source={source} />
      <ViewStateBoundary status={status} onRetry={() => void load()}>
        <DataTable
          rows={reports}
          getRowId={(r) => r.id}
          emptyMessage="No reports found."
          columns={[
            { key: 'target', header: 'Target', render: (r) => <span className="font-semibold text-deep-espresso">{r.targetName}</span> },
            { key: 'type', header: 'Type', render: (r) => r.targetType },
            { key: 'reason', header: 'Reason', render: (r) => r.reason },
            {
              key: 'status',
              header: 'Status',
              render: (r) => (
                <StatusText
                  status={r.status === 'in_review' ? 'pending' : r.status}
                  labelOverride={r.status.replace('_', ' ')}
                />
              ),
            },
            {
              key: 'actions',
              header: 'Actions',
              align: 'right',
              render: (r) =>
                r.status === 'open' || r.status === 'in_review' ? (
                  <div className="inline-flex gap-1.5">
                    <Button variant="secondary" size="sm" onClick={() => { setResolving({ rep: r, next: 'dismissed' }); setNote(''); }}>
                      Dismiss
                    </Button>
                    <Button variant="sage" size="sm" onClick={() => { setResolving({ rep: r, next: 'resolved' }); setNote(''); }}>
                      Resolve
                    </Button>
                  </div>
                ) : (
                  <span className="text-xs text-text-muted">Closed</span>
                ),
            },
          ]}
        />
      </ViewStateBoundary>

      <Modal
        open={Boolean(resolving)}
        title={resolving?.next === 'resolved' ? 'Resolve report' : 'Dismiss report'}
        onClose={() => setResolving(null)}
        footer={
          <>
            <Button variant="secondary" onClick={() => setResolving(null)}>Cancel</Button>
            <Button
              onClick={() => {
                if (!resolving) return;
                void adminService
                  .resolveReport(resolving.rep.id, resolving.rep.targetName, resolving.next, note, user?.fullName ?? 'Admin')
                  .then(() => {
                    setResolving(null);
                    showToast({ title: `Report ${resolving.next}` });
                    return load();
                  })
                  .catch((err) =>
                    showToast({ title: 'Could not update report', description: (err as Error).message, variant: 'error' })
                  );
              }}
            >
              Confirm
            </Button>
          </>
        }
      >
        <TextAreaField
          label="Resolution note"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="Document the outcome for the audit trail..."
        />
      </Modal>
    </div>
  );
}

// ---------------------------------------------------------------------------
// 7. Offers Moderation
// ---------------------------------------------------------------------------
export function AdminOffersPage() {
  const { user } = useAuth();
  const { showToast } = useToast();
  const [offers, setOffers] = useState<AdminOfferRow[]>([]);
  const [source, setSource] = useState<DataSource>('sample');
  const [status, setStatus] = useState<AsyncViewStatus>('loading');
  const [acting, setActing] = useState<{ offer: AdminOfferRow; next: AdminOfferRow['status'] } | null>(null);

  const load = async () => {
    setStatus('loading');
    try {
      const res = await adminService.listOffers();
      setSource(res.source);
      setOffers(res.data);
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
      <div>
        <h1 className="font-headline text-3xl text-deep-espresso">Offers Moderation</h1>
        <p className="text-sm text-text-muted mt-1">Pause, flag, or reactivate promotional campaigns across Jaipur.</p>
      </div>
      <SampleDataNotice source={source} />
      <ViewStateBoundary status={status} onRetry={() => void load()}>
        <DataTable
          rows={offers}
          getRowId={(r) => r.id}
          columns={[
            { key: 'code', header: 'Code', render: (r) => <code className="font-mono text-xs bg-warm-cream px-2 py-1 rounded">{r.code}</code> },
            { key: 'cafe', header: 'Café', render: (r) => r.cafeName },
            { key: 'discount', header: 'Discount', render: (r) => r.discountLabel },
            {
              key: 'status',
              header: 'Status',
              render: (r) => (
                <StatusText
                  status={r.status === 'draft' ? 'pending' : r.status}
                  labelOverride={r.status === 'draft' ? 'Draft' : undefined}
                />
              ),
            },
            {
              key: 'actions',
              header: 'Actions',
              align: 'right',
              render: (r) => (
                <div className="inline-flex gap-1.5">
                  {r.status !== 'active' && (
                    <Button variant="sage" size="sm" onClick={() => setActing({ offer: r, next: 'active' })}>
                      Activate
                    </Button>
                  )}
                  {r.status === 'active' && (
                    <Button variant="secondary" size="sm" onClick={() => setActing({ offer: r, next: 'paused' })}>
                      Pause
                    </Button>
                  )}
                  {r.status !== 'flagged' && (
                    <Button variant="danger" size="sm" onClick={() => setActing({ offer: r, next: 'flagged' })}>
                      Flag
                    </Button>
                  )}
                </div>
              ),
            },
          ]}
        />
      </ViewStateBoundary>

      <ConfirmModal
        open={Boolean(acting)}
        title={`Set offer "${acting?.offer.code ?? ''}" to ${acting?.next ?? ''}?`}
        description="This change is recorded in the admin audit trail."
        confirmLabel="Confirm"
        destructive={acting?.next === 'flagged'}
        onClose={() => setActing(null)}
        onConfirm={() => {
          if (!acting) return;
          void adminService
            .moderateOffer(acting.offer.id, acting.offer.code, acting.next, `Admin set to ${acting.next}`, user?.fullName ?? 'Admin')
            .then(() => {
              showToast({ title: `Offer ${acting.next}` });
              return load();
            })
            .catch((err) =>
              showToast({ title: 'Could not moderate offer', description: (err as Error).message, variant: 'error' })
            );
        }}
      />
    </div>
  );
}

// ---------------------------------------------------------------------------
// 8. Café Categories CRUD
// ---------------------------------------------------------------------------
export function AdminCategoriesPage() {
  const { user } = useAuth();
  const { showToast } = useToast();
  const [rows, setRows] = useState<AdminCategoryRow[]>([]);
  const [source, setSource] = useState<DataSource>('sample');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<AdminCategoryRow | null>(null);
  const [deleting, setDeleting] = useState<AdminCategoryRow | null>(null);
  const [form, setForm] = useState({ name: '', description: '', sortOrder: '0', isActive: true });
  const [error, setError] = useState('');
  const [status, setStatus] = useState<AsyncViewStatus>('loading');

  const load = async () => {
    setStatus('loading');
    try {
      const res = await adminService.listCategories();
      setSource(res.source);
      setRows(res.data);
      setStatus('ready');
    } catch {
      setStatus('error');
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const handleSave = async () => {
    setError('');
    try {
      await adminService.saveCategory(
        { id: editing?.id, name: form.name, description: form.description, sortOrder: Number(form.sortOrder) || 0, isActive: form.isActive },
        user?.fullName ?? 'Admin'
      );
      setModalOpen(false);
      showToast({ title: editing ? 'Category updated' : 'Category created' });
      await load();
    } catch (err) {
      setError((err as Error).message);
    }
  };

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-headline text-3xl text-deep-espresso">Café Categories</h1>
          <p className="text-sm text-text-muted mt-1">Manage discovery categories shown across CafeScape Jaipur.</p>
        </div>
        <Button
          leftIcon={<Plus className="h-4 w-4" aria-hidden="true" />}
          onClick={() => {
            setEditing(null);
            setForm({ name: '', description: '', sortOrder: String(rows.length), isActive: true });
            setError('');
            setModalOpen(true);
          }}
        >
          Add category
        </Button>
      </div>
      <SampleDataNotice source={source} />
      <ViewStateBoundary status={status} onRetry={() => void load()}>
        <DataTable
          rows={rows}
          getRowId={(r) => r.id}
          columns={[
            { key: 'name', header: 'Category', render: (r) => <span className="font-semibold text-deep-espresso">{r.name}</span> },
            { key: 'desc', header: 'Description', render: (r) => r.description },
            { key: 'status', header: 'Active', render: (r) => <StatusText status={r.isActive ? 'active' : 'paused'} /> },
            {
              key: 'actions',
              header: 'Actions',
              align: 'right',
              render: (r) => (
                <div className="inline-flex gap-1">
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      setEditing(r);
                      setForm({ name: r.name, description: r.description, sortOrder: String(r.sortOrder), isActive: r.isActive });
                      setError('');
                      setModalOpen(true);
                    }}
                  >
                    <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                  </Button>
                  <Button variant="ghost" size="sm" className="text-error" onClick={() => setDeleting(r)}>
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  </Button>
                </div>
              ),
            },
          ]}
        />
      </ViewStateBoundary>

      <Modal
        open={modalOpen}
        title={editing ? 'Edit category' : 'Add category'}
        onClose={() => setModalOpen(false)}
        footer={
          <>
            <Button variant="secondary" onClick={() => setModalOpen(false)}>Cancel</Button>
            <Button onClick={() => void handleSave()}>Save</Button>
          </>
        }
      >
        <div className="flex flex-col gap-4">
          <TextField label="Name" required value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} />
          <TextAreaField label="Description" value={form.description} onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))} />
          <TextField label="Sort order" type="number" value={form.sortOrder} onChange={(e) => setForm((f) => ({ ...f, sortOrder: e.target.value }))} />
          <label className="flex items-center gap-2 text-xs cursor-pointer">
            <input type="checkbox" checked={form.isActive} onChange={(e) => setForm((f) => ({ ...f, isActive: e.target.checked }))} className="accent-deep-espresso" />
            Visible to explorers
          </label>
          {error && <p className="text-xs text-error">{error}</p>}
        </div>
      </Modal>

      <ConfirmModal
        open={Boolean(deleting)}
        title="Delete category?"
        description={`Remove "${deleting?.name ?? ''}" from the platform taxonomy?`}
        confirmLabel="Delete"
        destructive
        onClose={() => setDeleting(null)}
        onConfirm={() => {
          if (!deleting) return;
          void adminService
            .deleteCategory(deleting.id, deleting.name, user?.fullName ?? 'Admin')
            .then(() => {
              showToast({ title: 'Category deleted' });
              return load();
            })
            .catch((err) =>
              showToast({ title: 'Could not delete category', description: (err as Error).message, variant: 'error' })
            );
        }}
      />
    </div>
  );
}

// ---------------------------------------------------------------------------
// 9. Jaipur Localities CRUD
// ---------------------------------------------------------------------------
export function AdminLocalitiesPage() {
  const { user } = useAuth();
  const { showToast } = useToast();
  const [rows, setRows] = useState<AdminLocalityRow[]>([]);
  const [source, setSource] = useState<DataSource>('sample');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<AdminLocalityRow | null>(null);
  const [deleting, setDeleting] = useState<AdminLocalityRow | null>(null);
  const [form, setForm] = useState({ name: '', pinCode: '302001', description: '', latitude: '26.9124', longitude: '75.7973', isActive: true });
  const [error, setError] = useState('');
  const [status, setStatus] = useState<AsyncViewStatus>('loading');

  const load = async () => {
    setStatus('loading');
    try {
      const res = await adminService.listLocalities();
      setSource(res.source);
      setRows(res.data);
      setStatus('ready');
    } catch {
      setStatus('error');
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const handleSave = async () => {
    setError('');
    try {
      await adminService.saveLocality(
        {
          id: editing?.id,
          name: form.name,
          pinCode: form.pinCode,
          description: form.description,
          latitude: Number(form.latitude),
          longitude: Number(form.longitude),
          isActive: form.isActive,
        },
        user?.fullName ?? 'Admin'
      );
      setModalOpen(false);
      showToast({ title: editing ? 'Locality updated' : 'Locality added' });
      await load();
    } catch (err) {
      setError((err as Error).message);
    }
  };

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-headline text-3xl text-deep-espresso">Jaipur Localities</h1>
          <p className="text-sm text-text-muted mt-1">Manage supported Jaipur neighborhoods, PIN codes, and map coordinates.</p>
        </div>
        <Button
          leftIcon={<Plus className="h-4 w-4" aria-hidden="true" />}
          onClick={() => {
            setEditing(null);
            setForm({ name: '', pinCode: '302001', description: '', latitude: '26.9124', longitude: '75.7973', isActive: true });
            setError('');
            setModalOpen(true);
          }}
        >
          Add locality
        </Button>
      </div>
      <SampleDataNotice source={source} />
      <ViewStateBoundary status={status} onRetry={() => void load()}>
        <DataTable
          rows={rows}
          getRowId={(r) => r.id}
          columns={[
            { key: 'name', header: 'Locality', render: (r) => <span className="font-semibold text-deep-espresso">{r.name}</span> },
            { key: 'pin', header: 'PIN Code', render: (r) => <span className="font-mono text-xs tabular-nums">{r.pinCode}</span> },
            { key: 'coords', header: 'Coordinates', render: (r) => <span className="font-mono text-xs tabular-nums">{r.latitude.toFixed(4)}, {r.longitude.toFixed(4)}</span> },
            { key: 'status', header: 'Active', render: (r) => <StatusText status={r.isActive ? 'active' : 'paused'} /> },
            {
              key: 'actions',
              header: 'Actions',
              align: 'right',
              render: (r) => (
                <div className="inline-flex gap-1">
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      setEditing(r);
                      setForm({
                        name: r.name,
                        pinCode: r.pinCode,
                        description: r.description,
                        latitude: String(r.latitude),
                        longitude: String(r.longitude),
                        isActive: r.isActive,
                      });
                      setError('');
                      setModalOpen(true);
                    }}
                  >
                    <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                  </Button>
                  <Button variant="ghost" size="sm" className="text-error" onClick={() => setDeleting(r)}>
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  </Button>
                </div>
              ),
            },
          ]}
        />
      </ViewStateBoundary>

      <Modal
        open={modalOpen}
        title={editing ? 'Edit locality' : 'Add Jaipur locality'}
        onClose={() => setModalOpen(false)}
        footer={
          <>
            <Button variant="secondary" onClick={() => setModalOpen(false)}>Cancel</Button>
            <Button onClick={() => void handleSave()}>Save</Button>
          </>
        }
      >
        <div className="flex flex-col gap-4">
          <div className="grid grid-cols-2 gap-3">
            <TextField label="Locality name" required value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} />
            <TextField label="PIN code (302xxx)" required value={form.pinCode} onChange={(e) => setForm((f) => ({ ...f, pinCode: e.target.value }))} />
          </div>
          <TextAreaField label="Description" value={form.description} onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))} />
          <div className="grid grid-cols-2 gap-3">
            <TextField label="Latitude" type="number" step="0.0001" value={form.latitude} onChange={(e) => setForm((f) => ({ ...f, latitude: e.target.value }))} />
            <TextField label="Longitude" type="number" step="0.0001" value={form.longitude} onChange={(e) => setForm((f) => ({ ...f, longitude: e.target.value }))} />
          </div>
          <label className="flex items-center gap-2 text-xs cursor-pointer">
            <input type="checkbox" checked={form.isActive} onChange={(e) => setForm((f) => ({ ...f, isActive: e.target.checked }))} className="accent-deep-espresso" />
            Active for café discovery
          </label>
          {error && <p className="text-xs text-error">{error}</p>}
        </div>
      </Modal>

      <ConfirmModal
        open={Boolean(deleting)}
        title="Delete locality?"
        description={`Remove "${deleting?.name ?? ''}" from Jaipur localities?`}
        confirmLabel="Delete"
        destructive
        onClose={() => setDeleting(null)}
        onConfirm={() => {
          if (!deleting) return;
          void adminService
            .deleteLocality(deleting.id, deleting.name, user?.fullName ?? 'Admin')
            .then(() => {
              showToast({ title: 'Locality deleted' });
              return load();
            })
            .catch((err) =>
              showToast({ title: 'Could not delete locality', description: (err as Error).message, variant: 'error' })
            );
        }}
      />
    </div>
  );
}

// ---------------------------------------------------------------------------
// 10. Real Platform Analytics
// ---------------------------------------------------------------------------
export function AdminAnalyticsPage() {
  const [data, setData] = useState<AdminPlatformAnalytics | null>(null);
  const [source, setSource] = useState<DataSource>('sample');
  const [status, setStatus] = useState<AsyncViewStatus>('loading');

  useEffect(() => {
    void adminService
      .getPlatformAnalytics()
      .then((res) => {
        setSource(res.source);
        setData(res.data);
        setStatus('ready');
      })
      .catch(() => setStatus('error'));
  }, []);

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="font-headline text-3xl text-deep-espresso">Platform Analytics</h1>
        <p className="text-sm text-text-muted mt-1">Actual recorded database totals across Jaipur.</p>
      </div>
      <SampleDataNotice source={source} />
      <ViewStateBoundary status={status}>
        {data && (
          <div className="flex flex-col gap-6">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <StatCard label="Published reviews" value={String(data.publishedReviews)} detail={`${data.flaggedReviews} flagged`} />
              <StatCard label="Customer favourites" value={String(data.totalFavourites)} detail="Saved across Jaipur" />
              <StatCard label="Active offers" value={String(data.activeOffers)} detail="Currently live" />
              <StatCard label="Offer redemptions" value={String(data.totalRedemptions)} detail="Recorded redemptions" />
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <Card className="p-6 flex flex-col gap-4">
                <h2 className="font-headline text-xl text-deep-espresso">Cafés by Status</h2>
                <div className="h-56 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={data.cafesByStatus}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#EAE0D2" />
                      <XAxis dataKey="status" tick={{ fill: '#50443F', fontSize: 12 }} />
                      <YAxis allowDecimals={false} tick={{ fill: '#50443F', fontSize: 12 }} />
                      <Tooltip />
                      <Bar dataKey="count" name="Listings" fill="#3B2314" radius={[6, 6, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </Card>

              <Card className="p-6 flex flex-col gap-4">
                <h2 className="font-headline text-xl text-deep-espresso">Top Jaipur Localities</h2>
                <div className="h-56 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={data.cafesByLocality}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#EAE0D2" />
                      <XAxis dataKey="locality" tick={{ fill: '#50443F', fontSize: 11 }} />
                      <YAxis allowDecimals={false} tick={{ fill: '#50443F', fontSize: 12 }} />
                      <Tooltip />
                      <Bar dataKey="count" name="Cafés" fill="#6E8268" radius={[6, 6, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </Card>
            </div>
          </div>
        )}
      </ViewStateBoundary>
    </div>
  );
}

// ---------------------------------------------------------------------------
// 11. Immutable Admin Activity Audit Log
// ---------------------------------------------------------------------------
export function AdminSettingsPage() {
  const [log, setLog] = useState<AdminAuditEntry[]>([]);
  const [source, setSource] = useState<DataSource>('sample');
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState<AsyncViewStatus>('loading');

  useEffect(() => {
    void adminService
      .getAuditLog()
      .then((res) => {
        setSource(res.source);
        setLog(res.data);
        setStatus('ready');
      })
      .catch(() => setStatus('error'));
  }, []);

  const filtered = log.filter(
    (entry) =>
      entry.adminName.toLowerCase().includes(search.toLowerCase()) ||
      entry.action.toLowerCase().includes(search.toLowerCase()) ||
      entry.targetEntity.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="font-headline text-3xl text-deep-espresso">Activity Audit Log</h1>
        <p className="text-sm text-text-muted mt-1">
          Append-only record of administrative decisions. Database triggers prevent updates or deletions.
        </p>
      </div>
      <SampleDataNotice source={source} />
      <SearchBar value={search} onChange={setSearch} placeholder="Search admin, action, or entity..." ariaLabel="Search audit log" />
      <ViewStateBoundary status={status}>
        <DataTable
          rows={filtered}
          getRowId={(r) => r.id}
          emptyMessage="No audit entries match your search."
          columns={[
            { key: 'time', header: 'Timestamp', render: (r) => <span className="font-mono text-xs tabular-nums">{formatDateTime(r.timestampIso)}</span> },
            { key: 'admin', header: 'Admin', render: (r) => <span className="font-semibold text-deep-espresso">{r.adminName}</span> },
            { key: 'action', header: 'Action', render: (r) => r.action.replace(/_/g, ' ') },
            { key: 'target', header: 'Entity', render: (r) => r.targetEntity },
            { key: 'note', header: 'Reason / Note', render: (r) => <span className="text-xs text-text-muted">{r.note || '—'}</span> },
          ]}
        />
      </ViewStateBoundary>
    </div>
  );
}
