export interface NavItem {
  label: string;
  to: string;
  icon:
    | 'dashboard'
    | 'storefront'
    | 'image'
    | 'book'
    | 'tag'
    | 'message'
    | 'chart'
    | 'sparkles'
    | 'settings'
    | 'check-circle'
    | 'x-circle'
    | 'users'
    | 'flag'
    | 'layers'
    | 'map-pin'
    | 'shield'
    | 'clipboard';
  badgeCount?: number;
  end?: boolean;
}

export const CUSTOMER_NAV_LINKS = [
  { label: 'Explore', to: '/explore' },
  { label: 'AI Finder', to: '/ai-finder' },
  { label: 'Map', to: '/map' },
  { label: 'Compare', to: '/compare' },
  { label: 'Offers', to: '/offers' },
] as const;

export const OWNER_NAV_ITEMS: NavItem[] = [
  { label: 'Overview', to: '/owner', icon: 'dashboard', end: true },
  { label: 'Submit Listing', to: '/owner/submit', icon: 'clipboard' },
  { label: 'Café Profile', to: '/owner/profile', icon: 'storefront' },
  { label: 'Photo Gallery', to: '/owner/gallery', icon: 'image' },
  { label: 'Menu & Pricing', to: '/owner/menu', icon: 'book' },
  { label: 'Offers & Promos', to: '/owner/offers', icon: 'tag' },
  { label: 'Customer Reviews', to: '/owner/reviews', icon: 'message' },
  { label: 'Analytics', to: '/owner/analytics', icon: 'chart' },
  { label: 'AI Assistant', to: '/owner/ai-assistant', icon: 'sparkles' },
  { label: 'Account Settings', to: '/owner/settings', icon: 'settings' },
];

export const ADMIN_NAV_ITEMS: NavItem[] = [
  { label: 'Overview', to: '/admin', icon: 'dashboard', end: true },
  { label: 'Verification Queue', to: '/admin/verification', icon: 'clipboard' },
  { label: 'Approved Cafés', to: '/admin/approved', icon: 'check-circle' },
  { label: 'Rejected & Suspended', to: '/admin/rejected', icon: 'x-circle' },
  { label: 'Customers', to: '/admin/users', icon: 'users' },
  { label: 'Café Owners', to: '/admin/owners', icon: 'storefront' },
  { label: 'Review Moderation', to: '/admin/reviews', icon: 'message' },
  { label: 'Report Management', to: '/admin/reports', icon: 'flag' },
  { label: 'Offers Moderation', to: '/admin/offers', icon: 'tag' },
  { label: 'Café Categories', to: '/admin/categories', icon: 'layers' },
  { label: 'Jaipur Localities', to: '/admin/localities', icon: 'map-pin' },
  { label: 'Platform Analytics', to: '/admin/analytics', icon: 'chart' },
  { label: 'Activity Audit Log', to: '/admin/settings', icon: 'shield' },
];
