import { useEffect, useState } from 'react';
import { Eye } from 'lucide-react';
import {
  Button,
  ConfirmModal,
  DataTable,
  Modal,
  SafeImage,
  SampleDataNotice,
  SearchBar,
  StatusText,
  TextAreaField,
  useToast,
  ViewStateBoundary,
} from '@/components/ui';
import { useAuth } from '@/context/AuthContext';
import { adminService } from '@/services/adminService';
import type { DataSource } from '@/services/customerDataService';
import type { AdminListingDecision, AsyncViewStatus, VerificationRequest } from '@/types';
import { formatDateShort } from '@/utils/format';

export function AdminVerificationPage() {
  const { user } = useAuth();
  const { showToast } = useToast();

  const [requests, setRequests] = useState<VerificationRequest[]>([]);
  const [source, setSource] = useState<DataSource>('sample');
  const [status, setStatus] = useState<AsyncViewStatus>('loading');
  const [filterStatus, setFilterStatus] = useState<'all' | 'pending' | 'approved' | 'rejected' | 'suspended'>('pending');
  const [search, setSearch] = useState('');

  const [inspecting, setInspecting] = useState<VerificationRequest | null>(null);
  const [signedDocUrl, setSignedDocUrl] = useState<string | null>(null);
  const [docUrlLoading, setDocUrlLoading] = useState(false);
  const [decisionNote, setDecisionNote] = useState('');
  const [decisionError, setDecisionError] = useState('');
  const [confirmState, setConfirmState] = useState<{
    req: VerificationRequest;
    decision: AdminListingDecision;
  } | null>(null);

  useEffect(() => {
    let active = true;
    const path = inspecting?.verificationDocPath;
    if (!path) {
      setSignedDocUrl(null);
      setDocUrlLoading(false);
      return;
    }
    setDocUrlLoading(true);
    void adminService
      .getVerificationDocSignedUrl(path)
      .then((url) => {
        if (active) setSignedDocUrl(url);
      })
      .catch(() => {
        if (active) setSignedDocUrl(null);
      })
      .finally(() => {
        if (active) setDocUrlLoading(false);
      });
    return () => {
      active = false;
    };
  }, [inspecting?.verificationDocPath]);

  const load = async () => {
    setStatus('loading');
    try {
      const res = await adminService.getVerificationRequests();
      setSource(res.source);
      setRequests(res.data);
      setStatus('ready');
    } catch {
      setStatus('error');
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const promptDecision = (req: VerificationRequest, decision: AdminListingDecision) => {
    if (['rejected', 'correction_requested', 'suspended'].includes(decision) && decisionNote.trim().length < 5) {
      setDecisionError('Enter a clear reason or correction note (at least 5 characters) first.');
      return;
    }
    setDecisionError('');
    setConfirmState({ req, decision });
  };

  const applyDecision = async () => {
    if (!confirmState) return;
    try {
      await adminService.reviewCafeListing(
        confirmState.req.id,
        confirmState.req.cafeName,
        confirmState.decision,
        decisionNote,
        user?.fullName ?? 'Admin'
      );
      showToast({
        title: `Action recorded: ${confirmState.decision.replace(/_/g, ' ')}`,
        description: confirmState.req.cafeName,
      });
      setInspecting(null);
      setDecisionNote('');
      await load();
    } catch (err) {
      showToast({ title: 'Authorization or validation error', description: (err as Error).message, variant: 'error' });
    }
  };

  const filtered = requests.filter((r) => {
    if (filterStatus !== 'all' && r.status !== filterStatus) return false;
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      r.cafeName.toLowerCase().includes(q) ||
      r.ownerName.toLowerCase().includes(q) ||
      r.locality.toLowerCase().includes(q)
    );
  });

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="font-headline text-3xl text-deep-espresso">Café Verification Queue</h1>
        <p className="text-sm text-text-muted mt-1">
          Inspect submissions, approve listings, request corrections, or suspend misleading cafés. Every action is logged in the audit trail.
        </p>
      </div>

      <SampleDataNotice source={source} />

      <div className="flex flex-wrap gap-2">
        {(['pending', 'all', 'approved', 'rejected', 'suspended'] as const).map((s) => (
          <button
            key={s}
            type="button"
            onClick={() => setFilterStatus(s)}
            className={`px-3.5 py-1.5 rounded-[10px] text-xs font-semibold capitalize cursor-pointer ${
              filterStatus === s ? 'bg-deep-espresso text-ivory' : 'bg-warm-cream text-deep-espresso'
            }`}
          >
            {s}
          </button>
        ))}
      </div>

      <SearchBar
        value={search}
        onChange={setSearch}
        placeholder="Search by café name, owner, or Jaipur locality..."
        ariaLabel="Search verification queue"
      />

      <ViewStateBoundary status={status} onRetry={() => void load()}>
        <DataTable
          rows={filtered}
          getRowId={(r) => r.id}
          caption="Café verification queue"
          emptyMessage="No listings match this filter."
          columns={[
            {
              key: 'cafe',
              header: 'Café & Owner',
              sortable: true,
              sortValue: (r) => r.cafeName,
              render: (r) => (
                <div>
                  <p className="font-semibold text-deep-espresso">{r.cafeName}</p>
                  <p className="text-xs text-text-muted">
                    {r.ownerName} · {r.locality}
                  </p>
                </div>
              ),
            },
            {
              key: 'fssai',
              header: 'FSSAI / GST',
              render: (r) => (
                <div className="font-mono text-xs tabular-nums text-text-muted">
                  <p>{r.fssaiNumber}</p>
                  <p>{r.gstNumber}</p>
                </div>
              ),
            },
            {
              key: 'submitted',
              header: 'Submitted',
              sortable: true,
              sortValue: (r) => r.submittedAt,
              render: (r) => <span className="font-mono text-xs tabular-nums">{formatDateShort(r.submittedAt)}</span>,
            },
            {
              key: 'status',
              header: 'Status',
              render: (r) => <StatusText status={r.status} />,
            },
            {
              key: 'actions',
              header: 'Actions',
              align: 'right',
              render: (r) => (
                <Button
                  variant="secondary"
                  size="sm"
                  leftIcon={<Eye className="h-3.5 w-3.5" aria-hidden="true" />}
                  onClick={() => {
                    setInspecting(r);
                    setDecisionNote(r.rejectionReason ?? '');
                    setDecisionError('');
                  }}
                >
                  Inspect
                </Button>
              ),
            },
          ]}
        />
      </ViewStateBoundary>

      <Modal
        open={Boolean(inspecting)}
        title={inspecting ? `${inspecting.cafeName} — Review Dossier` : ''}
        description={inspecting?.address}
        onClose={() => setInspecting(null)}
        maxWidthClass="max-w-2xl"
        footer={
          inspecting && (
            <div className="flex flex-wrap gap-2 justify-end w-full">
              <Button variant="danger" size="sm" onClick={() => promptDecision(inspecting, 'suspended')}>
                Suspend
              </Button>
              <Button variant="danger" size="sm" onClick={() => promptDecision(inspecting, 'rejected')}>
                Reject
              </Button>
              <Button variant="secondary" size="sm" onClick={() => promptDecision(inspecting, 'correction_requested')}>
                Request corrections
              </Button>
              <Button variant="sage" size="sm" onClick={() => promptDecision(inspecting, 'approved')}>
                Approve listing
              </Button>
            </div>
          )
        }
      >
        {inspecting && (
          <div className="flex flex-col gap-4">
            <div className="aspect-[16/9] rounded-[12px] overflow-hidden border border-outline-soft bg-warm-cream">
              <SafeImage src={inspecting.photoUrl} alt={inspecting.cafeName} className="w-full h-full object-cover" />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
              <div>
                <p className="text-xs text-text-muted">Owner</p>
                <p className="font-semibold text-deep-espresso">{inspecting.ownerName}</p>
                {inspecting.ownerEmail && <p className="text-xs text-text-muted">{inspecting.ownerEmail}</p>}
              </div>
              <div>
                <p className="text-xs text-text-muted">Status</p>
                <StatusText status={inspecting.status} />
              </div>
              <div>
                <p className="text-xs text-text-muted">FSSAI Number</p>
                <p className="font-mono text-xs tabular-nums text-charcoal">{inspecting.fssaiNumber}</p>
              </div>
              <div>
                <p className="text-xs text-text-muted">GST Number</p>
                <p className="font-mono text-xs tabular-nums text-charcoal">{inspecting.gstNumber}</p>
              </div>
            </div>
            {inspecting.verificationDocPath && (
              <div className="p-3 rounded-[10px] bg-warm-cream/60 border border-outline-soft flex items-center justify-between gap-3 text-xs">
                <span className="text-deep-espresso font-semibold">Verification document</span>
                {docUrlLoading ? (
                  <span className="text-text-muted">Generating secure link…</span>
                ) : signedDocUrl ? (
                  <a
                    href={signedDocUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-semibold text-sage-deep hover:underline"
                  >
                    Open document (2 min link) ↗
                  </a>
                ) : (
                  <span className="text-error">Could not generate signed link.</span>
                )}
              </div>
            )}
            {inspecting.notes && (
              <p className="text-sm text-text-muted pt-2 border-t border-outline-soft/70">{inspecting.notes}</p>
            )}
            <TextAreaField
              label="Decision note / correction request (required for reject, corrections, or suspend)"
              rows={3}
              value={decisionNote}
              onChange={(e) => setDecisionNote(e.target.value)}
              placeholder="e.g. Please upload a clearer storefront signage photo matching your GST address."
              error={decisionError}
            />
          </div>
        )}
      </Modal>

      <ConfirmModal
        open={Boolean(confirmState)}
        title={`Confirm ${confirmState?.decision.replace(/_/g, ' ') ?? 'action'}?`}
        description={`This records an immutable audit log entry for "${confirmState?.req.cafeName ?? ''}" under your administrator account.`}
        confirmLabel="Confirm action"
        destructive={confirmState ? ['rejected', 'suspended', 'correction_requested'].includes(confirmState.decision) : false}
        onClose={() => setConfirmState(null)}
        onConfirm={() => void applyDecision()}
      />
    </div>
  );
}
