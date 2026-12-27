import { lazy, Suspense } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { CustomerLayout } from '@/layouts/CustomerLayout';
import { OwnerLayout } from '@/layouts/OwnerLayout';
import { AdminLayout } from '@/layouts/AdminLayout';
import { AuthLayout } from '@/layouts/AuthLayout';
import { RoleGuard } from '@/routes/RoleGuard';
import { HomePage } from '@/pages/customer/HomePage';
import { ExploreCafesPage } from '@/pages/customer/ExploreCafesPage';
import { CafeDetailsPage } from '@/pages/customer/CafeDetailsPage';
import {
  AuthCallbackPage,
  ForgotPasswordPage,
  LoginPage,
  RegisterPage,
  ResetPasswordPage,
} from '@/pages/customer/AuthPages';
import {
  AiFinderPage,
  CompareCafesPage,
  CustomerProfilePage,
  FavouritesPage,
  MapViewPage,
  MyReviewsPage,
  NotificationsPage,
  OffersPage,
} from '@/pages/customer/CustomerPortalPages';

// Lazy-load owner and admin portals so customer bundles stay lean
const OwnerOverviewPage = lazy(() =>
  import('@/pages/owner/OwnerOverviewPage').then((m) => ({ default: m.OwnerOverviewPage }))
);
const OwnerMenuPage = lazy(() =>
  import('@/pages/owner/OwnerMenuPage').then((m) => ({ default: m.OwnerMenuPage }))
);
const OwnerLoginPage = lazy(() =>
  import('@/pages/owner/OwnerAuthPages').then((m) => ({ default: m.OwnerLoginPage }))
);
const OwnerRegisterPage = lazy(() =>
  import('@/pages/owner/OwnerAuthPages').then((m) => ({ default: m.OwnerRegisterPage }))
);
const OwnerSubmitCafePage = lazy(() =>
  import('@/pages/owner/OwnerSubmitCafePage').then((m) => ({ default: m.OwnerSubmitCafePage }))
);
const OwnerAiAssistantPage = lazy(() =>
  import('@/pages/owner/OwnerSectionPages').then((m) => ({ default: m.OwnerAiAssistantPage }))
);
const OwnerAnalyticsPage = lazy(() =>
  import('@/pages/owner/OwnerSectionPages').then((m) => ({ default: m.OwnerAnalyticsPage }))
);
const OwnerGalleryPage = lazy(() =>
  import('@/pages/owner/OwnerSectionPages').then((m) => ({ default: m.OwnerGalleryPage }))
);
const OwnerOffersPage = lazy(() =>
  import('@/pages/owner/OwnerSectionPages').then((m) => ({ default: m.OwnerOffersPage }))
);
const OwnerProfilePage = lazy(() =>
  import('@/pages/owner/OwnerSectionPages').then((m) => ({ default: m.OwnerProfilePage }))
);
const OwnerReviewsPage = lazy(() =>
  import('@/pages/owner/OwnerSectionPages').then((m) => ({ default: m.OwnerReviewsPage }))
);
const OwnerSettingsPage = lazy(() =>
  import('@/pages/owner/OwnerSectionPages').then((m) => ({ default: m.OwnerSettingsPage }))
);

const AdminOverviewPage = lazy(() =>
  import('@/pages/admin/AdminOverviewPage').then((m) => ({ default: m.AdminOverviewPage }))
);
const AdminVerificationPage = lazy(() =>
  import('@/pages/admin/AdminVerificationPage').then((m) => ({ default: m.AdminVerificationPage }))
);
const AdminLoginPage = lazy(() =>
  import('@/pages/admin/AdminLoginPage').then((m) => ({ default: m.AdminLoginPage }))
);
const AdminAnalyticsPage = lazy(() =>
  import('@/pages/admin/AdminSectionPages').then((m) => ({ default: m.AdminAnalyticsPage }))
);
const AdminApprovedCafesPage = lazy(() =>
  import('@/pages/admin/AdminSectionPages').then((m) => ({ default: m.AdminApprovedCafesPage }))
);
const AdminCategoriesPage = lazy(() =>
  import('@/pages/admin/AdminSectionPages').then((m) => ({ default: m.AdminCategoriesPage }))
);
const AdminLocalitiesPage = lazy(() =>
  import('@/pages/admin/AdminSectionPages').then((m) => ({ default: m.AdminLocalitiesPage }))
);
const AdminOffersPage = lazy(() =>
  import('@/pages/admin/AdminSectionPages').then((m) => ({ default: m.AdminOffersPage }))
);
const AdminOwnersPage = lazy(() =>
  import('@/pages/admin/AdminSectionPages').then((m) => ({ default: m.AdminOwnersPage }))
);
const AdminRejectedCafesPage = lazy(() =>
  import('@/pages/admin/AdminSectionPages').then((m) => ({ default: m.AdminRejectedCafesPage }))
);
const AdminReportsPage = lazy(() =>
  import('@/pages/admin/AdminSectionPages').then((m) => ({ default: m.AdminReportsPage }))
);
const AdminReviewsPage = lazy(() =>
  import('@/pages/admin/AdminSectionPages').then((m) => ({ default: m.AdminReviewsPage }))
);
const AdminSettingsPage = lazy(() =>
  import('@/pages/admin/AdminSectionPages').then((m) => ({ default: m.AdminSettingsPage }))
);
const AdminUsersPage = lazy(() =>
  import('@/pages/admin/AdminSectionPages').then((m) => ({ default: m.AdminUsersPage }))
);

function RouteFallback() {
  return (
    <div className="min-h-[40vh] flex items-center justify-center p-6">
      <p className="text-sm text-text-muted animate-pulse">Loading portal…</p>
    </div>
  );
}

export function AppRoutes() {
  return (
    <Suspense fallback={<RouteFallback />}>
    <Routes>
      {/* Customer Portal Route Group (public discovery + authenticated personal routes) */}
      <Route element={<CustomerLayout />}>
        <Route path="/" element={<HomePage />} />
        <Route path="/explore" element={<ExploreCafesPage />} />
        <Route path="/cafes/:slug" element={<CafeDetailsPage />} />
        <Route path="/ai-finder" element={<AiFinderPage />} />
        <Route path="/map" element={<MapViewPage />} />
        <Route path="/compare" element={<CompareCafesPage />} />
        <Route path="/offers" element={<OffersPage />} />

        {/* Authenticated customer routes */}
        <Route
          path="/favourites"
          element={
            <RoleGuard>
              <FavouritesPage />
            </RoleGuard>
          }
        />
        <Route
          path="/my-reviews"
          element={
            <RoleGuard>
              <MyReviewsPage />
            </RoleGuard>
          }
        />
        <Route
          path="/profile"
          element={
            <RoleGuard>
              <CustomerProfilePage />
            </RoleGuard>
          }
        />
        <Route
          path="/notifications"
          element={
            <RoleGuard>
              <NotificationsPage />
            </RoleGuard>
          }
        />
        {/* Prospective café owner listing application (any signed-in user; stays pending until admin approval) */}
        <Route
          path="/owner/apply"
          element={
            <RoleGuard>
              <OwnerSubmitCafePage standalone />
            </RoleGuard>
          }
        />
      </Route>

      {/* Authentication Route Group */}
      <Route element={<AuthLayout />}>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/register" element={<RegisterPage />} />
        <Route path="/owner/login" element={<OwnerLoginPage />} />
        <Route path="/owner/register" element={<OwnerRegisterPage />} />
        <Route path="/admin/login" element={<AdminLoginPage />} />
        <Route path="/forgot-password" element={<ForgotPasswordPage />} />
        <Route path="/reset-password" element={<ResetPasswordPage />} />
        <Route path="/auth/callback" element={<AuthCallbackPage />} />
      </Route>

      {/* Café Owner Portal Route Group (requires verified owner or admin role from DB) */}
      <Route
        path="/owner"
        element={
          <RoleGuard allowedRoles={['owner', 'admin']}>
            <OwnerLayout />
          </RoleGuard>
        }
      >
        <Route index element={<OwnerOverviewPage />} />
        <Route path="submit" element={<OwnerSubmitCafePage />} />
        <Route path="profile" element={<OwnerProfilePage />} />
        <Route path="gallery" element={<OwnerGalleryPage />} />
        <Route path="menu" element={<OwnerMenuPage />} />
        <Route path="offers" element={<OwnerOffersPage />} />
        <Route path="reviews" element={<OwnerReviewsPage />} />
        <Route path="analytics" element={<OwnerAnalyticsPage />} />
        <Route path="ai-assistant" element={<OwnerAiAssistantPage />} />
        <Route path="settings" element={<OwnerSettingsPage />} />
      </Route>

      {/* Super-Admin Portal Route Group (requires verified admin role from DB) */}
      <Route
        path="/admin"
        element={
          <RoleGuard allowedRoles={['admin']}>
            <AdminLayout />
          </RoleGuard>
        }
      >
        <Route index element={<AdminOverviewPage />} />
        <Route path="verification" element={<AdminVerificationPage />} />
        <Route path="approved" element={<AdminApprovedCafesPage />} />
        <Route path="rejected" element={<AdminRejectedCafesPage />} />
        <Route path="users" element={<AdminUsersPage />} />
        <Route path="owners" element={<AdminOwnersPage />} />
        <Route path="reviews" element={<AdminReviewsPage />} />
        <Route path="reports" element={<AdminReportsPage />} />
        <Route path="offers" element={<AdminOffersPage />} />
        <Route path="categories" element={<AdminCategoriesPage />} />
        <Route path="localities" element={<AdminLocalitiesPage />} />
        <Route path="analytics" element={<AdminAnalyticsPage />} />
        <Route path="settings" element={<AdminSettingsPage />} />
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
    </Suspense>
  );
}
