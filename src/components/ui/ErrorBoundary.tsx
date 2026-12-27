import React from 'react';
import { AlertTriangle } from 'lucide-react';
import { Button } from './Button';

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  State
> {
  state: State = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, message: error.message || 'An unexpected error occurred.' };
  }

  componentDidCatch(error: Error) {
    console.error('CafeScape UI boundary caught error:', error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-ivory flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-surface-card border border-outline-soft rounded-[20px] p-8 text-center flex flex-col items-center gap-4 shadow-[var(--shadow-card)]">
            <AlertTriangle className="h-8 w-8 text-error" aria-hidden="true" />
            <h1 className="font-headline text-2xl text-deep-espresso">Something went wrong</h1>
            <p className="text-sm text-text-muted">{this.state.message}</p>
            <Button onClick={() => window.location.reload()}>Reload page</Button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
