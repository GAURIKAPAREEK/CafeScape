import { Link, Outlet } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';

export function AuthLayout() {
  return (
    <div className="min-h-screen bg-ivory flex flex-col">
      <header className="max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
        <Link to="/" className="font-headline text-2xl font-semibold text-deep-espresso">
          CafeScape
        </Link>
        <Link
          to="/"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-text-muted hover:text-deep-espresso transition-colors"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Back to discovery
        </Link>
      </header>

      <main className="flex-1 flex items-center justify-center px-4 py-12">
        <Outlet />
      </main>
    </div>
  );
}
