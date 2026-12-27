import React from 'react';
import { AlertCircle, Inbox } from 'lucide-react';
import type { AsyncViewStatus } from '@/types';
import { Button } from './Button';

interface ViewStateBoundaryProps {
  status: AsyncViewStatus;
  errorMessage?: string;
  emptyTitle?: string;
  emptyDescription?: string;
  emptyAction?: React.ReactNode;
  onRetry?: () => void;
  children: React.ReactNode;
}

/**
 * Standardized loading, empty, and error state wrapper mirroring the
 * `[data-ui-states]` contract from the CafeScape design handoff.
 */
export function ViewStateBoundary({
  status,
  errorMessage = 'Please check your connection and try again.',
  emptyTitle = 'Nothing to show yet',
  emptyDescription = 'Adjust your filters or check back shortly.',
  emptyAction,
  onRetry,
  children,
}: ViewStateBoundaryProps) {
  if (status === 'loading') {
    return (
      <div
        role="status"
        aria-live="polite"
        aria-label="Loading content"
        className="grid grid-cols-1 md:grid-cols-3 gap-6"
      >
        {[0, 1, 2].map((i) => (
          <div
            key={i}
            className="bg-surface-card border border-outline-soft rounded-[16px] p-5 flex flex-col gap-3 animate-pulse"
          >
            <div className="h-36 w-full rounded-[12px] bg-warm-cream" />
            <div className="h-5 w-2/3 rounded bg-warm-cream" />
            <div className="h-4 w-full rounded bg-warm-cream" />
            <div className="h-4 w-1/2 rounded bg-warm-cream" />
          </div>
        ))}
      </div>
    );
  }

  if (status === 'error') {
    return (
      <div
        role="alert"
        className="bg-surface-card border border-error/40 rounded-[16px] p-6 flex flex-wrap items-center justify-between gap-4"
      >
        <div className="flex items-start gap-3">
          <AlertCircle className="h-5 w-5 text-error shrink-0 mt-0.5" aria-hidden="true" />
          <div>
            <p className="text-sm font-semibold text-deep-espresso">Unable to load this section</p>
            <p className="text-xs text-text-muted mt-0.5">{errorMessage}</p>
          </div>
        </div>
        {onRetry && (
          <Button variant="primary" size="sm" onClick={onRetry}>
            Retry
          </Button>
        )}
      </div>
    );
  }

  if (status === 'empty') {
    return (
      <div className="bg-surface-card border border-outline-soft rounded-[16px] p-12 text-center flex flex-col items-center gap-3">
        <Inbox className="h-7 w-7 text-text-muted" aria-hidden="true" />
        <h3 className="font-headline text-xl text-deep-espresso">{emptyTitle}</h3>
        <p className="text-sm text-text-muted max-w-md">{emptyDescription}</p>
        {emptyAction && <div className="pt-2">{emptyAction}</div>}
      </div>
    );
  }

  return <>{children}</>;
}
