import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const HOST = '0.0.0.0';

/**
 * Maps the original relative navigation slugs used inside the 36 imported
 * HTML files (e.g. `../explore-cafes/ExploreCafes.html`) to their actual
 * repository directories so both page links and relative `images/*` assets
 * resolve without modifying any HTML design file.
 */
const SCREENS = [
  // Customer Portal (14 screens)
  { slug: 'home', html: 'Homepage.html', dir: 'customer/cafescape_homepage', alias: '/home' },
  { slug: 'explore-cafes', html: 'ExploreCafes.html', dir: 'customer/cafescape_explore_caf_s', alias: '/explore' },
  { slug: 'cafe-details', html: 'CafeDetails.html', dir: 'customer/cafescape_caf_details', alias: '/cafes' },
  { slug: 'ai-cafe-finder', html: 'AiCafeFinder.html', dir: 'customer/cafescape_ai_caf_finder', alias: '/ai-finder' },
  { slug: 'map-view', html: 'MapView.html', dir: 'customer/cafescape_interactive_map_view', alias: '/map' },
  { slug: 'compare-cafes', html: 'CompareCafes.html', dir: 'customer/cafescape_compare_caf_s', alias: '/compare' },
  { slug: 'favourites', html: 'Favourites.html', dir: 'customer/cafescape_favourites', alias: '/favourites' },
  { slug: 'offers', html: 'Offers.html', dir: 'customer/cafescape_offers', alias: '/offers' },
  { slug: 'my-reviews', html: 'MyReviews.html', dir: 'customer/cafescape_my_reviews', alias: '/my-reviews' },
  { slug: 'customer-profile', html: 'CustomerProfile.html', dir: 'customer/cafescape_customer_profile', alias: '/profile' },
  { slug: 'notifications', html: 'Notifications.html', dir: 'customer/cafescape_notifications', alias: '/notifications' },
  { slug: 'login', html: 'Login.html', dir: 'customer/cafescape_login', alias: '/login' },
  { slug: 'register', html: 'Register.html', dir: 'customer/cafescape_registration', alias: '/register' },
  { slug: 'forgot-password', html: 'ForgotPassword.html', dir: 'customer/cafescape_password_recovery', alias: '/forgot-password' },

  // Café Owner Portal (9 screens)
  { slug: 'owner-overview', html: 'OwnerOverview.html', dir: 'owner/cafescape_owner_overview', alias: '/owner' },
  { slug: 'owner-profile', html: 'OwnerProfile.html', dir: 'owner/cafescape_owner_caf_profile_hours', alias: '/owner/profile' },
  { slug: 'owner-gallery', html: 'OwnerGallery.html', dir: 'owner/cafescape_owner_photo_gallery', alias: '/owner/gallery' },
  { slug: 'owner-menu', html: 'OwnerMenu.html', dir: 'owner/cafescape_owner_menu_pricing', alias: '/owner/menu' },
  { slug: 'owner-offers', html: 'OwnerOffers.html', dir: 'owner/cafescape_owner_offers_promotions', alias: '/owner/offers' },
  { slug: 'owner-reviews', html: 'OwnerReviews.html', dir: 'owner/cafescape_owner_customer_reviews', alias: '/owner/reviews' },
  { slug: 'owner-analytics', html: 'OwnerAnalytics.html', dir: 'owner/cafescape_owner_customer_analytics', alias: '/owner/analytics' },
  { slug: 'owner-ai-assistant', html: 'OwnerAiAssistant.html', dir: 'owner/cafescape_owner_ai_business_assistant', alias: '/owner/ai-assistant' },
  { slug: 'owner-settings', html: 'OwnerSettings.html', dir: 'owner/cafescape_owner_account_settings', alias: '/owner/settings' },

  // Super-Admin Portal (13 screens)
  { slug: 'admin-overview', html: 'AdminOverview.html', dir: 'admin/cafescape_admin_overview', alias: '/admin' },
  { slug: 'admin-verification', html: 'AdminVerification.html', dir: 'admin/cafescape_admin_caf_verification_requests', alias: '/admin/verification' },
  { slug: 'admin-approved-cafes', html: 'AdminApprovedCafes.html', dir: 'admin/cafescape_admin_approved_caf_listings', alias: '/admin/approved' },
  { slug: 'admin-rejected-cafes', html: 'AdminRejectedCafes.html', dir: 'admin/cafescape_admin_rejected_listings', alias: '/admin/rejected' },
  { slug: 'admin-users', html: 'AdminUsers.html', dir: 'admin/cafescape_admin_user_management', alias: '/admin/users' },
  { slug: 'admin-owners', html: 'AdminOwners.html', dir: 'admin/cafescape_admin_owner_management', alias: '/admin/owners' },
  { slug: 'admin-reviews', html: 'AdminReviews.html', dir: 'admin/cafescape_admin_review_moderation', alias: '/admin/reviews' },
  { slug: 'admin-reports', html: 'AdminReports.html', dir: 'admin/cafescape_admin_report_management', alias: '/admin/reports' },
  { slug: 'admin-offers', html: 'AdminOffers.html', dir: 'admin/cafescape_admin_offers_moderation', alias: '/admin/offers' },
  { slug: 'admin-categories', html: 'AdminCategories.html', dir: 'admin/cafescape_admin_category_management', alias: '/admin/categories' },
  { slug: 'admin-localities', html: 'AdminLocalities.html', dir: 'admin/cafescape_admin_jaipur_locality_management', alias: '/admin/localities' },
  { slug: 'admin-analytics', html: 'AdminAnalytics.html', dir: 'admin/cafescape_admin_platform_analytics', alias: '/admin/analytics' },
  { slug: 'admin-settings', html: 'AdminSettings.html', dir: 'admin/cafescape_admin_settings_audit_log', alias: '/admin/settings' },
];

// Serve each screen under its expected slug path and relative images/ folder
for (const screen of SCREENS) {
  const screenDir = path.join(__dirname, screen.dir);
  const canonicalPath = `/${screen.slug}/${screen.html}`;

  // Serve screen HTML directly at /<slug>/<Name>.html
  app.get(canonicalPath, (_req, res) => {
    res.sendFile(path.join(screenDir, 'code.html'));
  });

  // Serve screen-local assets (images/*.png, screen.png, etc.)
  app.use(`/${screen.slug}`, express.static(screenDir, { index: 'code.html' }));

  // Redirect clean shorthand alias routes to the canonical path so relative assets work
  app.get(screen.alias, (_req, res) => {
    res.redirect(302, canonicalPath);
  });
}

// Redirect root to the Customer homepage so relative image paths resolve cleanly
app.get('/', (_req, res) => {
  res.redirect(302, '/home/Homepage.html');
});

// Simple portal directory page for jumping between Customer, Owner, and Admin screens
app.get('/portals', (_req, res) => {
  const renderList = (prefix, title) => {
    const items = SCREENS.filter((s) => s.dir.startsWith(prefix))
      .map(
        (s) =>
          `<li><a href="/${s.slug}/${s.html}" class="text-[#3B2314] hover:underline font-medium">${s.html.replace('.html', '')}</a> <span class="text-[#82746E] text-sm">(${s.alias})</span></li>`
      )
      .join('');
    return `<section class="mb-8"><h2 class="text-xl font-semibold text-[#3B2314] mb-3">${title}</h2><ul class="space-y-1.5 list-disc list-inside">${items}</ul></section>`;
  };
  res.type('html').send(`<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>CafeScape — All Screens</title>
  <script src="https://cdn.tailwindcss.com"></script>
</head>
<body class="bg-[#FAF6F0] text-[#26221F] max-w-3xl mx-auto p-8">
  <h1 class="text-3xl font-bold text-[#3B2314] mb-2">CafeScape Portal Index</h1>
  <p class="text-[#50443F] mb-8">All 36 imported HTML screens across Customer, Café Owner, and Super-Admin portals.</p>
  ${renderList('customer/', 'Customer Portal (14 screens)')}
  ${renderList('owner/', 'Café Owner Portal (9 screens)')}
  ${renderList('admin/', 'Super-Admin Portal (13 screens)')}
</body>
</html>`);
});

// Health check
app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok', screens: SCREENS.length });
});

app.use((_req, res) => {
  res.redirect(302, '/home/Homepage.html');
});

app.listen(PORT, HOST, () => {
  console.log(`CafeScape server running at http://${HOST}:${PORT} (${SCREENS.length} screens mapped)`);
});
