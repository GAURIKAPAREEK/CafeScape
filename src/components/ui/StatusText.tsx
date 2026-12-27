import { AlertTriangle, CheckCircle2, Clock, XCircle } from 'lucide-react';
import { cn } from '@/utils/format';

export type SemanticStatus =
  | 'approved'
  | 'active'
  | 'open'
  | 'pending'
  | 'paused'
  | 'rejected'
  | 'suspended'
  | 'flagged'
  | 'closed'
  | 'resolved'
  | 'dismissed'
  | 'expired';

const statusConfig: Record<
  SemanticStatus,
  { label: string; className: string; Icon: typeof CheckCircle2 }
> = {
  approved: { label: 'Approved', className: 'text-sage-deep', Icon: CheckCircle2 },
  active: { label: 'Active', className: 'text-success', Icon: CheckCircle2 },
  open: { label: 'Open now', className: 'text-sage-deep', Icon: CheckCircle2 },
  resolved: { label: 'Resolved', className: 'text-success', Icon: CheckCircle2 },
  pending: { label: 'Pending review', className: 'text-warning', Icon: Clock },
  paused: { label: 'Paused', className: 'text-warning', Icon: Clock },
  flagged: { label: 'Flagged', className: 'text-warning', Icon: AlertTriangle },
  rejected: { label: 'Rejected', className: 'text-error', Icon: XCircle },
  suspended: { label: 'Suspended', className: 'text-error', Icon: XCircle },
  closed: { label: 'Closed', className: 'text-text-muted', Icon: Clock },
  dismissed: { label: 'Dismissed', className: 'text-text-muted', Icon: XCircle },
  expired: { label: 'Expired', className: 'text-text-muted', Icon: Clock },
};

interface StatusTextProps {
  status: SemanticStatus;
  labelOverride?: string;
  className?: string;
}

/** Accessible unboxed status label pairing icon + explicit text (never color alone). */
export function StatusText({ status, labelOverride, className }: StatusTextProps) {
  const cfg = statusConfig[status];
  const Icon = cfg.Icon;
  return (
    <span className={cn('inline-flex items-center gap-1.5 text-xs font-semibold whitespace-nowrap', cfg.className, className)}>
      <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      {labelOverride ?? cfg.label}
    </span>
  );
}
