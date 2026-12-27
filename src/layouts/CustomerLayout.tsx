import { useState } from 'react';
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import { Menu, X } from 'lucide-react';
import { CUSTOMER_NAV_LINKS } from '@/config/navigation';
import { env } from '@/config/env';
import { useAuth } from '@/context/AuthContext';
import { cn } from '@/utils/format';

export function CustomerLayout() {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const { isAuthenticated, user, role, signOut } = useAuth();
  const navigate = useNavigate();

  const handleSignOut = async () => {
    await signOut();
    setMobileMenuOpen(false);
    navigate('/');
  };

  return (
    <div className="min-h-screen flex flex-col bg-ivory text-charcoal">
      {/* Sticky three-zone editorial header */}
      <header className="sticky top-0 z-40 bg-ivory/95 backdrop-blur border-b border-outline-soft">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-8">
          <Link
            to="/"
            className="font-headline text-2xl font-semibold text-deep-espresso whitespace-nowrap shrink-0 tracking-tight"
          >
            CafeScape
          </Link>

          <nav aria-label="Primary navigation" className="hidden md:flex items-center gap-6">
            {CUSTOMER_NAV_LINKS.map((link) => (
              <NavLink
                key={link.to}
                to={link.to}
                className={({ isActive }) =>
                  cn(
                    'text-sm font-medium whitespace-nowrap shrink-0 transition-colors hover:text-deep-espresso hover:underline underline-offset-4',
                    isActive ? 'text-deep-espresso underline' : 'text-text-muted'
                  )
                }
              >
                {link.label}
              </NavLink>
            ))}
          </nav>

          <div className="flex items-center gap-3 shrink-0">
            {isAuthenticated && (role === 'owner' || role === 'admin') && (
              <Link
                to={role === 'admin' ? '/admin' : '/owner'}
                className="hidden sm:inline-flex items-center text-xs font-semibold text-sage-deep hover:underline whitespace-nowrap shrink-0"
              >
                {role === 'admin' ? 'Admin Console' : 'Owner Portal'}
              </Link>
            )}
            {isAuthenticated && user ? (
              <Link
                to="/profile"
                className="hidden sm:inline-flex items-center justify-center min-h-10 px-4 py-2 rounded-[10px] bg-deep-espresso text-ivory text-sm font-semibold hover:bg-espresso-hover transition-colors whitespace-nowrap shrink-0"
              >
                {user.initials}
              </Link>
            ) : (
              <Link
                to="/login"
                className="hidden sm:inline-flex items-center justify-center min-h-10 px-4 py-2 rounded-[10px] bg-deep-espresso text-ivory text-sm font-semibold hover:bg-espresso-hover transition-colors whitespace-nowrap shrink-0"
              >
                Sign in
              </Link>
            )}
            <button
              type="button"
              aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
              aria-expanded={mobileMenuOpen}
              onClick={() => setMobileMenuOpen((v) => !v)}
              className="md:hidden w-10 h-10 rounded-[10px] flex items-center justify-center text-deep-espresso hover:bg-warm-cream cursor-pointer"
            >
              {mobileMenuOpen ? (
                <X className="h-5 w-5" aria-hidden="true" />
              ) : (
                <Menu className="h-5 w-5" aria-hidden="true" />
              )}
            </button>
          </div>
        </div>

        {mobileMenuOpen && (
          <nav
            aria-label="Mobile navigation"
            className="md:hidden border-t border-outline-soft bg-ivory px-4 py-4 flex flex-col gap-1"
          >
            {CUSTOMER_NAV_LINKS.map((link) => (
              <NavLink
                key={link.to}
                to={link.to}
                onClick={() => setMobileMenuOpen(false)}
                className={({ isActive }) =>
                  cn(
                    'px-3 py-2.5 rounded-[10px] text-sm font-medium',
                    isActive
                      ? 'bg-warm-cream text-deep-espresso'
                      : 'text-charcoal hover:bg-warm-cream/60'
                  )
                }
              >
                {link.label}
              </NavLink>
            ))}
            <div className="pt-2 mt-2 border-t border-outline-soft flex flex-col gap-1">
              <Link
                to="/favourites"
                onClick={() => setMobileMenuOpen(false)}
                className="px-3 py-2.5 rounded-[10px] text-sm text-charcoal hover:bg-warm-cream/60"
              >
                Favourites
              </Link>
              <Link
                to="/my-reviews"
                onClick={() => setMobileMenuOpen(false)}
                className="px-3 py-2.5 rounded-[10px] text-sm text-charcoal hover:bg-warm-cream/60"
              >
                My Reviews
              </Link>
              <Link
                to="/profile"
                onClick={() => setMobileMenuOpen(false)}
                className="px-3 py-2.5 rounded-[10px] text-sm text-charcoal hover:bg-warm-cream/60"
              >
                Profile
              </Link>
              {isAuthenticated ? (
                <button
                  type="button"
                  onClick={() => void handleSignOut()}
                  className="mt-2 px-4 py-2.5 rounded-[10px] border border-outline-soft text-deep-espresso text-sm font-semibold text-center cursor-pointer"
                >
                  Sign out
                </button>
              ) : (
                <Link
                  to="/login"
                  onClick={() => setMobileMenuOpen(false)}
                  className="mt-2 px-4 py-2.5 rounded-[10px] bg-deep-espresso text-ivory text-sm font-semibold text-center"
                >
                  Sign in
                </Link>
              )}
            </div>
          </nav>
        )}
      </header>

      <main className="flex-1">
        <Outlet />
      </main>

      <footer className="bg-warm-cream border-t border-outline-soft mt-16">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-8 pb-8 border-b border-outline-soft">
            <div className="md:col-span-4 flex flex-col gap-2">
              <span className="font-headline text-2xl font-semibold text-deep-espresso">
                CafeScape
              </span>
              <p className="text-sm text-text-muted max-w-xs leading-relaxed">
                AI-powered specialty café discovery and business management for Jaipur, Rajasthan.
              </p>
            </div>

            <div className="md:col-span-3 flex flex-col gap-2">
              <span className="text-xs font-semibold text-deep-espresso">Discover</span>
              <Link to="/explore" className="text-sm text-text-muted hover:text-deep-espresso">Explore Cafés</Link>
              <Link to="/map" className="text-sm text-text-muted hover:text-deep-espresso">Interactive Map</Link>
              <Link to="/ai-finder" className="text-sm text-text-muted hover:text-deep-espresso">AI Café Finder</Link>
              <Link to="/offers" className="text-sm text-text-muted hover:text-deep-espresso">Jaipur Offers</Link>
            </div>

            <div className="md:col-span-3 flex flex-col gap-2">
              <span className="text-xs font-semibold text-deep-espresso">Your Account</span>
              <Link to="/favourites" className="text-sm text-text-muted hover:text-deep-espresso">Favourites</Link>
              <Link to="/my-reviews" className="text-sm text-text-muted hover:text-deep-espresso">My Reviews</Link>
              <Link to="/notifications" className="text-sm text-text-muted hover:text-deep-espresso">Notifications</Link>
              <Link to="/profile" className="text-sm text-text-muted hover:text-deep-espresso">Profile</Link>
            </div>

            <div className="md:col-span-2 flex flex-col gap-2">
              <span className="text-xs font-semibold text-deep-espresso">Portals</span>
              <Link to="/owner" className="text-sm text-text-muted hover:text-deep-espresso">Café Owner</Link>
              <Link to="/admin" className="text-sm text-text-muted hover:text-deep-espresso">Admin Console</Link>
            </div>
          </div>

          <div className="pt-6 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-text-muted">
            <span>© 2026 CafeScape India · Jaipur, Rajasthan</span>
            <span>
              {env.isSupabaseConfigured
                ? 'Live Supabase data connected'
                : 'Sample preview mode — configure Supabase & FastAPI in .env for live data'}
            </span>
          </div>
        </div>
      </footer>
    </div>
  );
}
