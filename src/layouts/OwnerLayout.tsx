import { useState } from 'react';
import { Link, Outlet, useNavigate } from 'react-router-dom';
import { Menu } from 'lucide-react';
import { PortalSidebar } from '@/components/layout/PortalSidebar';
import { StatusText } from '@/components/ui';
import { OWNER_NAV_ITEMS } from '@/config/navigation';
import { useAuth } from '@/context/AuthContext';
import { OwnerCafeProvider, useOwnerCafe } from '@/context/OwnerCafeContext';

function OwnerShell() {
  const [mobileOpen, setMobileOpen] = useState(false);
  const { user, signOut } = useAuth();
  const { cafes, activeCafe, selectCafe } = useOwnerCafe();
  const navigate = useNavigate();

  return (
    <div className="min-h-screen flex bg-ivory text-charcoal">
      <PortalSidebar
        portalLabel="Owner Portal"
        items={OWNER_NAV_ITEMS}
        contextTitle={activeCafe?.name ?? 'No listing selected'}
        contextSubtitle={activeCafe ? `${activeCafe.locality} · Jaipur` : 'Submit a café listing'}
        userInitials={user?.initials ?? 'OW'}
        userName={user?.fullName ?? 'Café Owner'}
        userRoleLabel={user?.role === 'admin' ? 'Admin · Owner view' : 'Verified Owner'}
        publicListingTo={
          activeCafe && activeCafe.verificationStatus === 'approved'
            ? `/cafes/${activeCafe.slug}`
            : '/'
        }
        mobileOpen={mobileOpen}
        onCloseMobile={() => setMobileOpen(false)}
        onSignOut={() => void signOut().then(() => navigate('/owner/login'))}
      />

      <div className="flex-1 flex flex-col min-w-0">
        <header className="sticky top-0 z-30 bg-ivory/95 backdrop-blur border-b border-outline-soft px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open owner navigation menu"
              className="lg:hidden w-10 h-10 rounded-[10px] bg-warm-cream text-deep-espresso flex items-center justify-center border border-outline-soft cursor-pointer shrink-0"
            >
              <Menu className="h-5 w-5" aria-hidden="true" />
            </button>

            <div className="flex items-center gap-3 min-w-0">
              {cafes.length > 1 ? (
                <select
                  aria-label="Select café listing"
                  value={activeCafe?.id ?? ''}
                  onChange={(e) => selectCafe(e.target.value)}
                  className="max-w-[220px] sm:max-w-[280px] rounded-[10px] border border-outline-soft bg-surface-card px-3 py-1.5 text-xs sm:text-sm font-semibold text-deep-espresso"
                >
                  {cafes.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({c.verificationStatus})
                    </option>
                  ))}
                </select>
              ) : (
                <p className="text-sm font-medium text-text-muted truncate">
                  Owner Workspace <span aria-hidden="true">/</span>{' '}
                  <span className="text-deep-espresso font-semibold">
                    {activeCafe?.name ?? 'Submit Listing'}
                  </span>
                </p>
              )}
              {activeCafe && (
                <div className="hidden sm:block shrink-0">
                  <StatusText status={activeCafe.verificationStatus} />
                </div>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <Link
              to="/owner/submit"
              className="hidden sm:inline-flex items-center justify-center min-h-9 px-3.5 py-1.5 rounded-[10px] bg-warm-cream text-deep-espresso text-xs font-semibold hover:bg-beige transition-colors whitespace-nowrap"
            >
              + New listing
            </Link>
            <Link
              to="/owner/menu"
              className="inline-flex items-center justify-center min-h-9 px-4 py-1.5 rounded-[10px] bg-deep-espresso text-ivory text-xs font-semibold hover:bg-espresso-hover transition-colors whitespace-nowrap"
            >
              Manage Menu
            </Link>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-6xl w-full mx-auto">
          <Outlet />
        </main>
      </div>
    </div>
  );
}

export function OwnerLayout() {
  return (
    <OwnerCafeProvider>
      <OwnerShell />
    </OwnerCafeProvider>
  );
}
