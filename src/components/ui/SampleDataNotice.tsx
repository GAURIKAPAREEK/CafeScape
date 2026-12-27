import { Info } from 'lucide-react';
import type { DataSource } from '@/services/customerDataService';

export function SampleDataNotice({ source, message }: { source: DataSource; message?: string }) {
  if (source === 'live') return null;

  return (
    <div
      role="note"
      className="flex items-start gap-2.5 px-4 py-3 rounded-[12px] bg-warm-cream border border-outline-soft text-xs text-text-muted leading-relaxed"
    >
      <Info className="h-4 w-4 text-deep-espresso shrink-0 mt-0.5" aria-hidden="true" />
      <p>
        <strong className="text-deep-espresso">Sample data:</strong>{' '}
        {message ??
          'Displaying labelled Jaipur sample listings because Supabase / FastAPI environment variables are not configured yet. Ratings and reviews shown here are demo placeholders, not live guest feedback.'}
      </p>
    </div>
  );
}
