import { Link, NavLink } from 'react-router-dom';
import { Coffee, ExternalLink, LogOut, X } from 'lucide-react';
import { NavIcon } from '@/components/ui/PortalIcon';
import type { NavItem } from '@/config/navigation';
import { cn } from '@/utils/format';

interface PortalSidebarProps {
  portalLabel: string;
  items: NavItem[];
  contextTitle: string;
  contextSubtitle: string;
  userInitials: string;
  userName: string;
  userRoleLabel: string;
  publicListingTo?: string;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  onSignOut?: () => void;
}

export function PortalSidebar({
  portalLabel,
  items,
  contextTitle,
  contextSubtitle,
  userInitials,
  userName,
  userRoleLabel,
  publicListingTo = '/',
  mobileOpen,
  onCloseMobile,
  onSignOut,
}: PortalSidebarProps) {
  const navContent = (onNavigate?: () => void) => (
    <div className="flex flex-col justify-between h-full gap-6">
      <div className="flex flex-col gap-5">
        <div className="flex items-center justify-between px-1">
          <Link
            to="/"
            onClick={onNavigate}
            className="inline-flex items-center gap-2.5 text-deep-espresso whitespace-nowrap shrink-0"
          >
            <span className="w-8 h-8 rounded-full bg-deep-espresso text-ivory flex items-center justify-center shrink-0">
              <Coffee className="h-4 w-4" aria-hidden="true" />
            </span>
            <span className="font-headline text-lg font-semibold leading-none">CafeScape</span>
          </Link>
          {onNavigate && (
            <button
              type="button"
              onClick={onNavigate}
              aria-label="Close navigation menu"
              className="w-9 h-9 rounded-full bg-warm-cream text-deep-espresso flex items-center justify-center cursor-pointer"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          )}
        </div>

        <div className="px-3 py-2.5 rounded-[12px] bg-warm-cream border border-outline-soft/80">
          <p className="text-[11px] font-semibold text-text-muted">{portalLabel}</p>
          <p className="text-sm font-semibold text-deep-espresso mt-0.5 truncate">{contextTitle}</p>
          <p className="text-xs text-text-muted truncate">{contextSubtitle}</p>
        </div>

        <nav aria-label={`${portalLabel} navigation`} className="flex flex-col gap-1">
          {items.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              onClick={onNavigate}
              className={({ isActive }) =>
                cn(
                  'flex items-center justify-between gap-2 px-3 py-2 rounded-[10px] text-sm font-medium transition-colors whitespace-nowrap',
                  isActive
                    ? 'bg-deep-espresso text-ivory'
                    : 'text-text-muted hover:bg-warm-cream hover:text-deep-espresso'
                )
              }
            >
              {({ isActive }) => (
                <>
                  <span className="flex items-center gap-2.5 min-w-0">
                    <NavIcon name={item.icon} />
                    <span className="truncate">{item.label}</span>
                  </span>
                  {item.badgeCount !== undefined && (
                    <span
                      className={cn(
                        'font-mono text-xs tabular-nums shrink-0',
                        isActive ? 'text-warm-cream' : 'text-sage-deep'
                      )}
                    >
                      {item.badgeCount}
                    </span>
                  )}
                </>
              )}
            </NavLink>
          ))}
        </nav>
      </div>

      <div className="pt-4 border-t border-outline-soft flex flex-col gap-2">
        <Link
          to={publicListingTo}
          onClick={onNavigate}
          className="inline-flex items-center gap-2 px-2 py-1.5 text-xs font-semibold text-deep-espresso hover:text-sage-deep transition-colors"
        >
          <ExternalLink className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>View Customer Site</span>
        </Link>
        {onSignOut && (
          <button
            type="button"
            onClick={() => {
              onNavigate?.();
              onSignOut();
            }}
            className="inline-flex items-center gap-2 px-2 py-1.5 text-xs font-semibold text-text-muted hover:text-error transition-colors cursor-pointer text-left"
          >
            <LogOut className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>Sign out</span>
          </button>
        )}
        <div className="flex items-center gap-2.5 px-2 pt-1">
          <span className="w-9 h-9 rounded-full bg-warm-cream text-deep-espresso font-headline text-sm font-semibold flex items-center justify-center shrink-0">
            {userInitials}
          </span>
          <div className="min-w-0">
            <p className="text-xs font-semibold text-deep-espresso truncate">{userName}</p>
            <p className="text-xs text-text-muted truncate">{userRoleLabel}</p>
          </div>
        </div>
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden lg:flex w-64 shrink-0 bg-surface-card border-r border-outline-soft p-5 flex-col min-h-screen sticky top-0 h-screen overflow-y-auto">
        {navContent()}
      </aside>

      {mobileOpen && (
        <div
          className="fixed inset-0 z-50 lg:hidden bg-charcoal/45 flex"
          onClick={onCloseMobile}
        >
          <aside
            className="w-72 max-w-[85vw] bg-surface-card h-full p-5 border-r border-outline-soft overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            {navContent(onCloseMobile)}
          </aside>
        </div>
      )}
    </>
  );
}
