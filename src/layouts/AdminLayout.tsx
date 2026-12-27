import { useState } from 'react';
import { Link, Outlet, useNavigate } from 'react-router-dom';
import { Menu } from 'lucide-react';
import { PortalSidebar } from '@/components/layout/PortalSidebar';
import { ADMIN_NAV_ITEMS } from '@/config/navigation';
import { useAuth } from '@/context/AuthContext';

export function AdminLayout() {
  const [mobileOpen, setMobileOpen] = useState(false);
  const { user, signOut } = useAuth();
  const navigate = useNavigate();

  return (
    <div className="min-h-screen flex bg-ivory text-charcoal">
      <PortalSidebar
        portalLabel="Admin Console"
        items={ADMIN_NAV_ITEMS}
        contextTitle="Platform Oversight"
        contextSubtitle="Jaipur · Authorized Staff"
        userInitials={user?.initials ?? 'AD'}
        userName={user?.fullName ?? 'Administrator'}
        userRoleLabel="Admin · Jaipur"
        publicListingTo="/"
        mobileOpen={mobileOpen}
        onCloseMobile={() => setMobileOpen(false)}
        onSignOut={() => void signOut().then(() => navigate('/admin/login'))}
      />

      <div className="flex-1 flex flex-col min-w-0">
        <header className="sticky top-0 z-30 bg-ivory/95 backdrop-blur border-b border-outline-soft px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open admin navigation menu"
              className="lg:hidden w-10 h-10 rounded-[10px] bg-warm-cream text-deep-espresso flex items-center justify-center border border-outline-soft cursor-pointer shrink-0"
            >
              <Menu className="h-5 w-5" aria-hidden="true" />
            </button>
            <p className="text-sm font-medium text-text-muted truncate">
              Super-Admin <span aria-hidden="true">/</span>{' '}
              <span className="text-deep-espresso font-semibold">Jaipur Platform</span>
            </p>
          </div>
          <Link
            to="/admin/verification"
            className="inline-flex items-center justify-center min-h-9 px-4 py-1.5 rounded-[10px] bg-deep-espresso text-ivory text-xs font-semibold hover:bg-espresso-hover transition-colors whitespace-nowrap shrink-0"
          >
            Verification Queue
          </Link>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-6xl w-full mx-auto">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
