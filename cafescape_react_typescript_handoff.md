# CafeScape — React & TypeScript Implementation Handoff

This document prepares the complete 36-screen CafeScape design set (`Customer`, `Café Owner`, and `Super-Admin` portals) for production implementation in **React 18+**, **TypeScript**, and **Tailwind CSS**.

---

## 1. Design System & Styling Contract
- **Tailwind Config**: `/workspace/tailwind.config.js` (extend `theme.extend` directly in your React app's `tailwind.config.ts`).
- **Design Tokens**: `/workspace/DESIGN.md`
  - **Palette**: Ivory (`#FAF6F0`), Warm Cream (`#F5EDE2`), Beige (`#EAE0D2`), Deep Espresso (`#3B2314`), Muted Sage (`#6E8268`), Sage Tint (`#E4EDE1`), Sage Deep (`#394C35`), Charcoal (`#26221F`).
  - **Typography**: `Bodoni Moda` (`font-headline`), `Raleway` (`font-body`), `JetBrains Mono` (`font-mono tabular-nums`).
- **Component Kit (`/workspace/components/*.html`)**:
  - `navigation.html` → `<CustomerNavbar />`
  - `footer.html` → `<CustomerFooter />`
  - `sidebar.html` → `<PortalSidebar role="owner" | "admin" />`
  - `button.html` → `<Button variant="primary" | "secondary" | "ghost" | "danger" />`
  - `card.html` → `<CafeCard />`, `<CategoryCard />`, `<StatCard />`
  - `searchbar.html` & `filter-panel.html` → `<SearchBar />`, `<FilterPanel />`
  - `table.html` & `chart.html` → `<DataTable<T> />`, `<BarChart />`, `<TrendChart />`
  - `input-field.html`, `modal.html`, `toast.html`, `loading.html` → `<TextField />`, `<ConfirmModal />`, `<ToastProvider />`, `<ViewStateBoundary />`

---

## 2. Separated Portal Architecture & Route Map

### A. Customer Portal (`/` — Public + Authenticated Explorer)
| Route | Source Screen | Key Features |
| :--- | :--- | :--- |
| `/` | `screens/home/Homepage.html` | Hero search, 8 Jaipur categories, trending cafés, localities, AI & offers |
| `/explore` | `screens/explore-cafes/ExploreCafes.html` | Multi-facet filters, sorting, pagination |
| `/cafes/:slug` | `screens/cafe-details/CafeDetails.html` | Gallery, address/map, facilities, menu, hours, reviews, offers |
| `/ai-finder` | `screens/ai-cafe-finder/AiCafeFinder.html` | Conversational AI recommendation chat |
| `/map` | `screens/map-view/MapView.html` | Interactive Jaipur map markers & preview drawer |
| `/compare` | `screens/compare-cafes/CompareCafes.html` | Side-by-side café comparison table |
| `/favourites` | `screens/favourites/Favourites.html` | Saved cafés list |
| `/offers` | `screens/offers/Offers.html` | Active Jaipur café promo codes |
| `/my-reviews` | `screens/my-reviews/MyReviews.html` | User review history & edit/delete |
| `/profile` | `screens/customer-profile/CustomerProfile.html` | Explorer preferences & account settings |
| `/notifications` | `screens/notifications/Notifications.html` | Activity & offer alerts |
| `/login` | `screens/login/Login.html` | Customer sign-in |
| `/register` | `screens/register/Register.html` | Account registration |
| `/forgot-password` | `screens/forgot-password/ForgotPassword.html` | Password recovery |

### B. Café Owner Portal (`/owner/*` — Role Guard: `role === 'owner'`)
| Route | Source Screen | Key Features |
| :--- | :--- | :--- |
| `/owner` | `screens/owner-overview/OwnerOverview.html` | KPI cards, charts, quick actions, recent reviews |
| `/owner/profile` | `screens/owner-profile/OwnerProfile.html` | Café details, facilities, opening hours |
| `/owner/gallery` | `screens/owner-gallery/OwnerGallery.html` | Photo gallery upload & cover selection |
| `/owner/menu` | `screens/owner-menu/OwnerMenu.html` | Menu & pricing CRUD table + modal |
| `/owner/offers` | `screens/owner-offers/OwnerOffers.html` | Promotions & coupon management |
| `/owner/reviews` | `screens/owner-reviews/OwnerReviews.html` | Guest reviews & owner reply workflow |
| `/owner/analytics` | `screens/owner-analytics/OwnerAnalytics.html` | Profile views, favourites & engagement charts |
| `/owner/ai-assistant` | `screens/owner-ai-assistant/OwnerAiAssistant.html` | AI business & menu copy assistant |
| `/owner/settings` | `screens/owner-settings/OwnerSettings.html` | Owner account & notification settings |

### C. Super-Admin Portal (`/admin/*` — Role Guard: `role === 'super_admin' && mfaVerified`)
| Route | Source Screen | Key Features |
| :--- | :--- | :--- |
| `/admin` | `screens/admin-overview/AdminOverview.html` | Platform KPIs, verification volume, audit snapshot |
| `/admin/verification` | `screens/admin-verification/AdminVerification.html` | FSSAI/GST & photo review, approve/reject dialogs |
| `/admin/approved` | `screens/admin-approved-cafes/AdminApprovedCafes.html` | Live Jaipur cafés & suspension controls |
| `/admin/rejected` | `screens/admin-rejected-cafes/AdminRejectedCafes.html` | Rejected applications & reopen workflow |
| `/admin/users` | `screens/admin-users/AdminUsers.html` | User directory, dossier modal, suspend/restore |
| `/admin/owners` | `screens/admin-owners/AdminOwners.html` | Owner KYC verification & portal access |
| `/admin/reviews` | `screens/admin-reviews/AdminReviews.html` | Flagged review moderation queue |
| `/admin/reports` | `screens/admin-reports/AdminReports.html` | Listing & pricing report escalations |
| `/admin/offers` | `screens/admin-offers/AdminOffers.html` | Offer compliance moderation |
| `/admin/categories` | `screens/admin-categories/AdminCategories.html` | Discovery category CRUD |
| `/admin/localities` | `screens/admin-localities/AdminLocalities.html` | Jaipur locality & PIN code management |
| `/admin/analytics` | `screens/admin-analytics/AdminAnalytics.html` | Platform-wide search & category demand |
| `/admin/settings` | `screens/admin-settings/AdminSettings.html` | 2FA/dual-sign-off policies & immutable audit log |

---

## 3. Core TypeScript Interfaces & State Contract

```ts
export type AsyncViewStatus = 'loading' | 'empty' | 'error' | 'ready';

export interface AsyncViewState<T> {
  status: AsyncViewStatus;
  data: T | null;
  errorMessage?: string;
  onRetry?: () => void;
}

export type PortalRole = 'customer' | 'owner' | 'super_admin';

export interface Cafe {
  id: string;
  slug: string;
  name: string;
  locality: string;
  address: string;
  rating: number;
  reviewCount: number;
  categories: string[];
  facilities: string[];
  priceForTwoINR: number;
  verificationStatus: 'pending' | 'approved' | 'rejected' | 'suspended';
}

export interface AdminAuditEntry {
  id: string;
  timestampIso: string;
  adminName: string;
  action: 'approved' | 'rejected' | 'suspended' | 'restored' | 'resolved_report';
  targetEntity: string;
}
```

### State Boundary Convention
Every screen includes standardized `[data-ui-states]` markup (`data-ui-state="loading"`, `data-ui-state="empty"`, `data-ui-state="error"` with `[data-retry-btn]`) ready to be extracted into a shared `<ViewStateBoundary status={status} onRetry={refetch}>` component.
