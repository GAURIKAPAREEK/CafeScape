import { env } from '@/config/env';
import { DEFAULT_JAIPUR_CATEGORIES, DEFAULT_JAIPUR_LOCALITIES } from '@/data/jaipurTaxonomy';
import { apiRequest } from '@/services/apiClient';
import type { SourcedResult } from '@/services/customerDataService';
import { supabase } from '@/services/supabaseClient';

async function invalidateBackendCatalogCache(): Promise<void> {
  if (!env.isBackendConfigured) return;
  try {
    await apiRequest('/api/v1/admin/cache/invalidate', { method: 'POST' });
  } catch {
    // Non-fatal: cache also expires automatically via 15s TTL
  }
}

async function loadSampleData() {
  return import('@/data/jaipurData');
}
import { validateJaipurCoordinates } from '@/utils/geo';
import type {
  AdminAuditEntry,
  AdminCafeRow,
  AdminCategoryRow,
  AdminListingDecision,
  AdminLocalityRow,
  AdminOfferRow,
  AdminPlatformAnalytics,
  AdminReviewRow,
  AdminUserRow,
  ModerationReport,
  VerificationRequest,
} from '@/types';
import { slugifyCafeName } from '@/utils/fileValidation';

const KEY_CAFES = 'cafescape:admin_sample_cafes';
const KEY_USERS = 'cafescape:admin_sample_users';
const KEY_REVIEWS = 'cafescape:admin_sample_reviews';
const KEY_REPORTS = 'cafescape:admin_sample_reports';
const KEY_OFFERS = 'cafescape:admin_sample_offers';
const KEY_CATS = 'cafescape:admin_sample_categories';
const KEY_LOCS = 'cafescape:admin_sample_localities';
const KEY_AUDIT = 'cafescape:admin_sample_audit';

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    if (raw) return JSON.parse(raw) as T;
  } catch {
    // Ignore storage read errors
  }
  return fallback;
}

function writeJson<T>(key: string, value: T): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage write errors
  }
}

async function appendSampleAudit(adminName: string, action: string, targetEntity: string, note = '') {
  const { INITIAL_AUDIT_LOG } = await loadSampleData();
  const log = readJson<AdminAuditEntry[]>(KEY_AUDIT, INITIAL_AUDIT_LOG);
  const next: AdminAuditEntry = {
    id: `aud-${Date.now()}`,
    timestampIso: new Date().toISOString(),
    adminName: adminName || 'Administrator',
    action,
    targetEntity,
    note,
  };
  writeJson(KEY_AUDIT, [next, ...log]);
}

async function seedSampleCafes(): Promise<AdminCafeRow[]> {
  const { JAIPUR_CAFES, INITIAL_VERIFICATION_REQUESTS } = await loadSampleData();
  const approved: AdminCafeRow[] = JAIPUR_CAFES.map((c) => ({
    id: c.id,
    slug: c.slug,
    name: c.name,
    ownerName: 'Registered Owner',
    ownerEmail: 'owner@example.in',
    locality: c.locality,
    address: c.address,
    priceForTwoINR: c.priceForTwoINR,
    ratingAvg: c.rating,
    reviewCount: c.reviewCount,
    verificationStatus: c.verificationStatus,
    rejectionReason: null,
    isFeatured: false,
    fssaiNumber: '',
    gstNumber: '',
    createdAt: '2026-12-01T10:00:00Z',
  }));
  const pending: AdminCafeRow[] = INITIAL_VERIFICATION_REQUESTS.map((r) => ({
    id: r.id,
    slug: slugifyCafeName(r.cafeName) || r.id,
    name: r.cafeName,
    ownerName: r.ownerName,
    ownerEmail: r.ownerEmail,
    locality: r.locality,
    address: r.address,
    priceForTwoINR: 600,
    ratingAvg: 0,
    reviewCount: 0,
    verificationStatus: r.status,
    rejectionReason: r.notes ?? null,
    isFeatured: false,
    fssaiNumber: r.fssaiNumber,
    gstNumber: r.gstNumber,
    createdAt: r.submittedAt,
  }));
  return [...pending, ...approved];
}

async function seedSampleUsers(): Promise<AdminUserRow[]> {
  const { INITIAL_USERS } = await loadSampleData();
  return INITIAL_USERS.map((u) => ({
    id: u.id,
    fullName: u.fullName,
    email: u.email,
    phone: '',
    role: u.role === 'admin' ? 'admin' : u.role === 'owner' ? 'owner' : 'customer',
    isActive: u.status === 'active',
    createdAt: u.joinedAt,
    cafeCount: u.role === 'owner' ? 1 : 0,
  }));
}

async function seedSampleReviews(): Promise<AdminReviewRow[]> {
  const { INITIAL_REVIEWS } = await loadSampleData();
  return INITIAL_REVIEWS.map((r) => ({
    id: r.id,
    cafeId: r.cafeId,
    cafeName: r.cafeName,
    authorName: r.authorName,
    rating: r.rating,
    comment: r.comment,
    status: r.flagged ? 'flagged' : 'published',
    createdAt: r.createdAt,
  }));
}

async function seedSampleOffers(): Promise<AdminOfferRow[]> {
  const { INITIAL_OFFERS } = await loadSampleData();
  return INITIAL_OFFERS.map((o) => ({
    id: o.id,
    cafeId: o.cafeId,
    cafeName: o.cafeName,
    code: o.code,
    title: o.title,
    discountLabel: o.discountLabel,
    status: o.status,
    endsAt: o.validUntil,
  }));
}

function seedSampleCategories(): AdminCategoryRow[] {
  return DEFAULT_JAIPUR_CATEGORIES.map((c, idx) => ({
    id: c.id,
    name: c.name,
    slug: c.slug,
    description: c.description,
    iconName: c.iconName,
    sortOrder: idx,
    isActive: true,
  }));
}

function seedSampleLocalities(): AdminLocalityRow[] {
  return DEFAULT_JAIPUR_LOCALITIES.map((l) => ({
    id: l.id,
    name: l.name,
    slug: l.slug,
    pinCode: l.pinCode,
    description: l.description,
    latitude: l.lat,
    longitude: l.lng,
    isActive: true,
  }));
}

export const adminService = {
  async importOsmJaipurCafes(): Promise<{ found_in_osm: number; imported_new: number }> {
    if (!env.isBackendConfigured) {
      throw new Error('FastAPI backend URL (VITE_API_BASE_URL) is not configured.');
    }
    try {
      return await apiRequest<{ found_in_osm: number; imported_new: number }>(
        '/api/v1/admin/import-osm-jaipur',
        { method: 'POST', timeoutMs: 45000 }
      );
    } catch (err) {
      const apiErr = err as { status?: number };
      if (apiErr?.status !== 502) throw err;

      // Fallback: fetch Overpass from the admin's browser IP if cloud IP was blocked
      const overpassQuery =
        '[out:json][timeout:20];(node["amenity"="cafe"](26.5,75.4,27.3,76.2);way["amenity"="cafe"](26.5,75.4,27.3,76.2);node["shop"~"^(coffee|tea|bakery)$"](26.5,75.4,27.3,76.2);way["shop"~"^(coffee|tea|bakery)$"](26.5,75.4,27.3,76.2);node["cuisine"~"coffee|cafe|tea",i](26.5,75.4,27.3,76.2);way["cuisine"~"coffee|cafe|tea",i](26.5,75.4,27.3,76.2););out center tags;';
      const osmResp = await fetch('https://overpass-api.de/api/interpreter', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: `data=${encodeURIComponent(overpassQuery)}`,
      });
      if (!osmResp.ok) {
        throw new Error(`OpenStreetMap Overpass failed (${osmResp.status}).`);
      }
      const osmJson = (await osmResp.json()) as { elements?: unknown[] };
      return apiRequest<{ found_in_osm: number; imported_new: number }>(
        '/api/v1/admin/import-osm-jaipur',
        {
          method: 'POST',
          body: { elements: osmJson.elements ?? [] },
          timeoutMs: 45000,
        }
      );
    }
  },

  async importCsvJaipurCafes(
    file: File,
    cafesOnly = true
  ): Promise<{ imported_new: number; updated_existing: number; skipped_non_cafe: number }> {
    if (!env.isBackendConfigured) {
      throw new Error('FastAPI backend URL (VITE_API_BASE_URL) is not configured.');
    }
    const token = supabase
      ? (await supabase.auth.getSession()).data.session?.access_token ?? null
      : null;
    const form = new FormData();
    form.append('file', file);
    form.append('cafes_only', cafesOnly ? 'true' : 'false');

    const resp = await fetch(`${env.apiBaseUrl}/api/v1/admin/import-csv-jaipur`, {
      method: 'POST',
      headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      body: form,
    });
    const json = (await resp.json().catch(() => ({}))) as {
      detail?: string;
      imported_new?: number;
      updated_existing?: number;
      skipped_non_cafe?: number;
    };
    if (!resp.ok) {
      throw new Error(json.detail || `CSV import failed (${resp.status}).`);
    }
    return {
      imported_new: Number(json.imported_new ?? 0),
      updated_existing: Number(json.updated_existing ?? 0),
      skipped_non_cafe: Number(json.skipped_non_cafe ?? 0),
    };
  },

  // -------------------------------------------------------------------------
  // 1. Platform Overview & Real Analytics
  // -------------------------------------------------------------------------
  async getPlatformAnalytics(): Promise<SourcedResult<AdminPlatformAnalytics>> {
    if (supabase) {
      const { data, error } = await supabase.rpc('admin_get_platform_analytics');
      if (error) throw new Error(error.message);
      const d = (data ?? {}) as Partial<AdminPlatformAnalytics>;
      return {
        source: 'live',
        data: {
          pendingCafes: Number(d.pendingCafes ?? 0),
          approvedCafes: Number(d.approvedCafes ?? 0),
          rejectedCafes: Number(d.rejectedCafes ?? 0),
          suspendedCafes: Number(d.suspendedCafes ?? 0),
          totalCustomers: Number(d.totalCustomers ?? 0),
          totalOwners: Number(d.totalOwners ?? 0),
          openReports: Number(d.openReports ?? 0),
          publishedReviews: Number(d.publishedReviews ?? 0),
          flaggedReviews: Number(d.flaggedReviews ?? 0),
          activeOffers: Number(d.activeOffers ?? 0),
          totalRedemptions: Number(d.totalRedemptions ?? 0),
          totalFavourites: Number(d.totalFavourites ?? 0),
          cafesByLocality: Array.isArray(d.cafesByLocality) ? d.cafesByLocality : [],
          cafesByStatus: Array.isArray(d.cafesByStatus) ? d.cafesByStatus : [],
          monthlyVerifications: Array.isArray(d.monthlyVerifications) ? d.monthlyVerifications : [],
        },
      };
    }

    const { INITIAL_REPORTS } = await loadSampleData();
    const cafes = readJson<AdminCafeRow[]>(KEY_CAFES, await seedSampleCafes());
    const users = readJson<AdminUserRow[]>(KEY_USERS, await seedSampleUsers());
    const reviews = readJson<AdminReviewRow[]>(KEY_REVIEWS, await seedSampleReviews());
    const reports = readJson<ModerationReport[]>(KEY_REPORTS, INITIAL_REPORTS);
    const offers = readJson<AdminOfferRow[]>(KEY_OFFERS, await seedSampleOffers());

    const locCounts = new Map<string, number>();
    for (const c of cafes) locCounts.set(c.locality, (locCounts.get(c.locality) ?? 0) + 1);

    const pendingCafes = cafes.filter((c) => c.verificationStatus === 'pending').length;
    const approvedCafes = cafes.filter((c) => c.verificationStatus === 'approved').length;
    const rejectedCafes = cafes.filter((c) => c.verificationStatus === 'rejected').length;
    const suspendedCafes = cafes.filter((c) => c.verificationStatus === 'suspended').length;

    return {
      source: 'sample',
      data: {
        pendingCafes,
        approvedCafes,
        rejectedCafes,
        suspendedCafes,
        totalCustomers: users.filter((u) => u.role === 'customer').length,
        totalOwners: users.filter((u) => u.role === 'owner').length,
        openReports: reports.filter((r) => r.status === 'open' || r.status === 'in_review').length,
        publishedReviews: reviews.filter((r) => r.status === 'published').length,
        flaggedReviews: reviews.filter((r) => r.status === 'flagged').length,
        activeOffers: offers.filter((o) => o.status === 'active').length,
        totalRedemptions: 0,
        totalFavourites: 0,
        cafesByLocality: Array.from(locCounts.entries())
          .map(([locality, count]) => ({ locality, count }))
          .sort((a, b) => b.count - a.count),
        cafesByStatus: [
          { status: 'Pending', count: pendingCafes },
          { status: 'Approved', count: approvedCafes },
          { status: 'Rejected', count: rejectedCafes },
          { status: 'Suspended', count: suspendedCafes },
        ],
        monthlyVerifications: [],
      },
    };
  },

  // -------------------------------------------------------------------------
  // 2. Café Listings & Verification Workflow
  // -------------------------------------------------------------------------
  async listCafes(statusFilter?: AdminCafeRow['verificationStatus']): Promise<SourcedResult<AdminCafeRow[]>> {
    if (supabase) {
      let query = supabase
        .from('cafes')
        .select('id, slug, name, locality, address, price_for_two_inr, rating_avg, review_count, verification_status, rejection_reason, is_featured, fssai_number, gst_number, created_at, profiles!cafes_owner_id_fkey(full_name, email)')
        .order('created_at', { ascending: false });
      if (statusFilter) query = query.eq('verification_status', statusFilter);
      const { data, error } = await query;
      if (error) throw new Error(error.message);
      return {
        source: 'live',
        data: (data ?? []).map((r) => {
          const rawOwner = r.profiles as { full_name?: string; email?: string } | { full_name?: string; email?: string }[] | null;
          const owner = Array.isArray(rawOwner) ? rawOwner[0] : rawOwner;
          return {
            id: String(r.id),
            slug: String(r.slug),
            name: String(r.name),
            ownerName: owner?.full_name || 'Owner',
            ownerEmail: owner?.email || '',
            locality: String(r.locality),
            address: String(r.address),
            priceForTwoINR: Number(r.price_for_two_inr ?? 0),
            ratingAvg: Number(r.rating_avg ?? 0),
            reviewCount: Number(r.review_count ?? 0),
            verificationStatus: r.verification_status as AdminCafeRow['verificationStatus'],
            rejectionReason: r.rejection_reason ? String(r.rejection_reason) : null,
            isFeatured: Boolean(r.is_featured),
            fssaiNumber: String(r.fssai_number ?? ''),
            gstNumber: String(r.gst_number ?? ''),
            createdAt: String(r.created_at),
          };
        }),
      };
    }

    const all = readJson<AdminCafeRow[]>(KEY_CAFES, await seedSampleCafes());
    return {
      source: 'sample',
      data: statusFilter ? all.filter((c) => c.verificationStatus === statusFilter) : all,
    };
  },

  async getVerificationRequests(): Promise<SourcedResult<VerificationRequest[]>> {
    if (supabase) {
      const { data, error } = await supabase
        .from('cafes')
        .select('id, name, locality, address, fssai_number, gst_number, verification_doc_url, verification_status, rejection_reason, description, created_at, profiles!cafes_owner_id_fkey(full_name, email)')
        .order('created_at', { ascending: false });
      if (error) throw new Error(error.message);
      const cafeIds = (data ?? []).map((r) => String(r.id));
      const coverMap = new Map<string, string>();
      if (cafeIds.length > 0) {
        const { data: photos } = await supabase
          .from('cafe_photos')
          .select('cafe_id, public_url, is_cover')
          .in('cafe_id', cafeIds);
        for (const p of photos ?? []) {
          const cid = String(p.cafe_id);
          if (!coverMap.has(cid) || p.is_cover) {
            coverMap.set(cid, String(p.public_url));
          }
        }
      }
      return {
        source: 'live',
        data: (data ?? []).map((r) => {
          const rawOwner = r.profiles as { full_name?: string; email?: string } | { full_name?: string; email?: string }[] | null;
          const owner = Array.isArray(rawOwner) ? rawOwner[0] : rawOwner;
          return {
            id: String(r.id),
            cafeName: String(r.name),
            ownerName: owner?.full_name || 'Owner',
            ownerEmail: owner?.email || '',
            locality: String(r.locality),
            address: String(r.address),
            fssaiNumber: String(r.fssai_number ?? 'Not provided'),
            gstNumber: String(r.gst_number ?? 'Not provided'),
            submittedAt: String(r.created_at),
            status: r.verification_status as VerificationRequest['status'],
            photoUrl: coverMap.get(String(r.id)) ?? '',
            verificationDocPath: r.verification_doc_url ? String(r.verification_doc_url) : undefined,
            notes: String(r.description ?? ''),
            rejectionReason: r.rejection_reason ? String(r.rejection_reason) : null,
          };
        }),
      };
    }

    const cafes = readJson<AdminCafeRow[]>(KEY_CAFES, await seedSampleCafes());
    return {
      source: 'sample',
      data: cafes.map((c) => ({
        id: c.id,
        cafeName: c.name,
        ownerName: c.ownerName,
        ownerEmail: c.ownerEmail,
        locality: c.locality,
        address: c.address,
        fssaiNumber: c.fssaiNumber || 'Not provided',
        gstNumber: c.gstNumber || 'Not provided',
        submittedAt: c.createdAt,
        status: c.verificationStatus,
        photoUrl: '/images/verify-1.png',
        rejectionReason: c.rejectionReason,
      })),
    };
  },

  async getVerificationDocSignedUrl(storagePath: string): Promise<string | null> {
    if (!supabase || !storagePath) return null;
    const { data, error } = await supabase.storage
      .from('verification-docs')
      .createSignedUrl(storagePath, 120);
    if (error) throw new Error(error.message);
    return data?.signedUrl ?? null;
  },

  async reviewCafeListing(
    cafeId: string,
    cafeName: string,
    decision: AdminListingDecision,
    note: string,
    adminName: string
  ): Promise<void> {
    const cleanNote = note.trim();
    if (['rejected', 'correction_requested', 'suspended'].includes(decision) && cleanNote.length < 5) {
      throw new Error('Provide a clear reason or correction note (at least 5 characters).');
    }

    if (supabase) {
      const { error } = await supabase.rpc('admin_review_cafe_listing', {
        p_cafe_id: cafeId,
        p_decision: decision,
        p_note: cleanNote,
      });
      if (error) throw new Error(error.message);
      await invalidateBackendCatalogCache();
      return;
    }

    const statusMap: Record<AdminListingDecision, AdminCafeRow['verificationStatus']> = {
      approved: 'approved',
      restored: 'approved',
      rejected: 'rejected',
      correction_requested: 'rejected',
      suspended: 'suspended',
    };
    const nextStatus = statusMap[decision];
    const all = readJson<AdminCafeRow[]>(KEY_CAFES, await seedSampleCafes());
    writeJson(
      KEY_CAFES,
      all.map((c) =>
        c.id === cafeId
          ? {
              ...c,
              verificationStatus: nextStatus,
              rejectionReason: ['rejected', 'suspended'].includes(nextStatus) ? cleanNote : null,
            }
          : c
      )
    );
    await appendSampleAudit(adminName, decision, cafeName, cleanNote);
  },

  async setCafeFeatured(cafeId: string, cafeName: string, isFeatured: boolean, adminName: string): Promise<void> {
    if (supabase) {
      const { error } = await supabase.rpc('admin_set_cafe_featured', {
        p_cafe_id: cafeId,
        p_is_featured: isFeatured,
      });
      if (error) throw new Error(error.message);
      await invalidateBackendCatalogCache();
      return;
    }
    const all = readJson<AdminCafeRow[]>(KEY_CAFES, await seedSampleCafes());
    writeJson(KEY_CAFES, all.map((c) => (c.id === cafeId ? { ...c, isFeatured } : c)));
    await appendSampleAudit(adminName, isFeatured ? 'feature_cafe' : 'unfeature_cafe', cafeName);
  },

  // -------------------------------------------------------------------------
  // 3. Registered Customers & Café Owners
  // -------------------------------------------------------------------------
  async listUsers(roleFilter?: 'customer' | 'owner'): Promise<SourcedResult<AdminUserRow[]>> {
    if (supabase) {
      let query = supabase
        .from('profiles')
        .select('id, full_name, email, phone, role, is_active, created_at')
        .order('created_at', { ascending: false });
      if (roleFilter) query = query.eq('role', roleFilter);
      const [{ data, error }, { data: cafeRows }] = await Promise.all([
        query,
        supabase.from('cafes').select('owner_id'),
      ]);
      if (error) throw new Error(error.message);
      const cafeCounts = new Map<string, number>();
      for (const c of cafeRows ?? []) {
        const key = String(c.owner_id);
        cafeCounts.set(key, (cafeCounts.get(key) ?? 0) + 1);
      }
      return {
        source: 'live',
        data: (data ?? []).map((u) => ({
          id: String(u.id),
          fullName: String(u.full_name),
          email: String(u.email),
          phone: String(u.phone ?? ''),
          role: u.role as AdminUserRow['role'],
          isActive: Boolean(u.is_active),
          createdAt: String(u.created_at),
          cafeCount: cafeCounts.get(String(u.id)) ?? 0,
        })),
      };
    }

    const all = readJson<AdminUserRow[]>(KEY_USERS, await seedSampleUsers());
    return {
      source: 'sample',
      data: roleFilter ? all.filter((u) => u.role === roleFilter) : all,
    };
  },

  async setUserActive(
    userId: string,
    email: string,
    isActive: boolean,
    reason: string,
    adminName: string
  ): Promise<void> {
    if (supabase) {
      const { error } = await supabase.rpc('admin_set_user_active', {
        p_user_id: userId,
        p_is_active: isActive,
        p_reason: reason.trim(),
      });
      if (error) throw new Error(error.message);
      await invalidateBackendCatalogCache();
      return;
    }
    const all = readJson<AdminUserRow[]>(KEY_USERS, await seedSampleUsers());
    writeJson(KEY_USERS, all.map((u) => (u.id === userId ? { ...u, isActive } : u)));
    await appendSampleAudit(adminName, isActive ? 'reactivate_user' : 'suspend_user', email, reason.trim());
  },

  // -------------------------------------------------------------------------
  // 4. Review Moderation
  // -------------------------------------------------------------------------
  async listReviews(): Promise<SourcedResult<AdminReviewRow[]>> {
    if (supabase) {
      const { data, error } = await supabase
        .from('reviews')
        .select('id, cafe_id, rating, comment, status, created_at, cafes(name), profiles(full_name)')
        .order('created_at', { ascending: false });
      if (error) throw new Error(error.message);
      return {
        source: 'live',
        data: (data ?? []).map((r) => {
          const rawCafe = r.cafes as { name?: string } | { name?: string }[] | null;
          const rawProf = r.profiles as { full_name?: string } | { full_name?: string }[] | null;
          return {
            id: String(r.id),
            cafeId: String(r.cafe_id),
            cafeName: (Array.isArray(rawCafe) ? rawCafe[0]?.name : rawCafe?.name) || 'Jaipur café',
            authorName: (Array.isArray(rawProf) ? rawProf[0]?.full_name : rawProf?.full_name) || 'Guest',
            rating: Number(r.rating),
            comment: String(r.comment),
            status: r.status as AdminReviewRow['status'],
            createdAt: String(r.created_at),
          };
        }),
      };
    }
    return { source: 'sample', data: readJson<AdminReviewRow[]>(KEY_REVIEWS, await seedSampleReviews()) };
  },

  async moderateReview(
    reviewId: string,
    cafeName: string,
    status: AdminReviewRow['status'],
    reason: string,
    adminName: string
  ): Promise<void> {
    if (supabase) {
      const { error } = await supabase.rpc('admin_moderate_review', {
        p_review_id: reviewId,
        p_status: status,
        p_reason: reason.trim(),
      });
      if (error) throw new Error(error.message);
      await invalidateBackendCatalogCache();
      return;
    }
    const all = readJson<AdminReviewRow[]>(KEY_REVIEWS, await seedSampleReviews());
    writeJson(KEY_REVIEWS, all.map((r) => (r.id === reviewId ? { ...r, status } : r)));
    await appendSampleAudit(adminName, `review_${status}`, cafeName, reason.trim());
  },

  // -------------------------------------------------------------------------
  // 5. Reported Content
  // -------------------------------------------------------------------------
  async getReports(): Promise<SourcedResult<ModerationReport[]>> {
    if (supabase) {
      const { data, error } = await supabase
        .from('reports')
        .select('id, target_type, target_id, reason, details, status, resolution_note, created_at, profiles!reports_reporter_id_fkey(full_name)')
        .order('created_at', { ascending: false });
      if (error) throw new Error(error.message);
      return {
        source: 'live',
        data: (data ?? []).map((r) => {
          const rawRep = r.profiles as { full_name?: string } | { full_name?: string }[] | null;
          return {
            id: String(r.id),
            targetType: r.target_type as ModerationReport['targetType'],
            targetId: String(r.target_id),
            targetName: `${String(r.target_type)} #${String(r.target_id).slice(0, 8)}`,
            reason: String(r.reason),
            details: String(r.details ?? ''),
            reportedBy: (Array.isArray(rawRep) ? rawRep[0]?.full_name : rawRep?.full_name) || 'User',
            createdAt: String(r.created_at),
            status: r.status as ModerationReport['status'],
            resolutionNote: r.resolution_note ? String(r.resolution_note) : undefined,
          };
        }),
      };
    }
    const { INITIAL_REPORTS } = await loadSampleData();
    return { source: 'sample', data: readJson<ModerationReport[]>(KEY_REPORTS, INITIAL_REPORTS) };
  },

  async resolveReport(
    reportId: string,
    targetName: string,
    status: ModerationReport['status'],
    note: string,
    adminName: string
  ): Promise<void> {
    if (supabase) {
      const { error } = await supabase.rpc('admin_resolve_report', {
        p_report_id: reportId,
        p_status: status,
        p_note: note.trim(),
      });
      if (error) throw new Error(error.message);
      await invalidateBackendCatalogCache();
      return;
    }
    const { INITIAL_REPORTS } = await loadSampleData();
    const all = readJson<ModerationReport[]>(KEY_REPORTS, INITIAL_REPORTS);
    writeJson(
      KEY_REPORTS,
      all.map((r) => (r.id === reportId ? { ...r, status, resolutionNote: note.trim() } : r))
    );
    await appendSampleAudit(adminName, `report_${status}`, targetName, note.trim());
  },

  // -------------------------------------------------------------------------
  // 6. Offers Moderation
  // -------------------------------------------------------------------------
  async listOffers(): Promise<SourcedResult<AdminOfferRow[]>> {
    if (supabase) {
      const { data, error } = await supabase
        .from('offers')
        .select('id, cafe_id, code, title, discount_type, discount_value, status, ends_at, cafes(name)')
        .order('created_at', { ascending: false });
      if (error) throw new Error(error.message);
      return {
        source: 'live',
        data: (data ?? []).map((o) => {
          const rawCafe = o.cafes as { name?: string } | { name?: string }[] | null;
          return {
            id: String(o.id),
            cafeId: String(o.cafe_id),
            cafeName: (Array.isArray(rawCafe) ? rawCafe[0]?.name : rawCafe?.name) || 'Jaipur café',
            code: String(o.code),
            title: String(o.title),
            discountLabel:
              o.discount_type === 'percentage' ? `${o.discount_value}% off` : `₹${o.discount_value} off`,
            status: o.status as AdminOfferRow['status'],
            endsAt: String(o.ends_at),
          };
        }),
      };
    }
    return { source: 'sample', data: readJson<AdminOfferRow[]>(KEY_OFFERS, await seedSampleOffers()) };
  },

  async moderateOffer(
    offerId: string,
    code: string,
    status: AdminOfferRow['status'],
    reason: string,
    adminName: string
  ): Promise<void> {
    if (supabase) {
      const { error } = await supabase.rpc('admin_moderate_offer', {
        p_offer_id: offerId,
        p_status: status,
        p_reason: reason.trim(),
      });
      if (error) throw new Error(error.message);
      await invalidateBackendCatalogCache();
      return;
    }
    const all = readJson<AdminOfferRow[]>(KEY_OFFERS, await seedSampleOffers());
    writeJson(KEY_OFFERS, all.map((o) => (o.id === offerId ? { ...o, status } : o)));
    await appendSampleAudit(adminName, `offer_${status}`, code, reason.trim());
  },

  // -------------------------------------------------------------------------
  // 7. Categories CRUD
  // -------------------------------------------------------------------------
  async listCategories(): Promise<SourcedResult<AdminCategoryRow[]>> {
    if (supabase) {
      const { data, error } = await supabase
        .from('cafe_categories')
        .select('*')
        .order('sort_order', { ascending: true });
      if (error) throw new Error(error.message);
      return {
        source: 'live',
        data: (data ?? []).map((c) => ({
          id: String(c.id),
          name: String(c.name),
          slug: String(c.slug),
          description: String(c.description ?? ''),
          iconName: String(c.icon_name ?? 'coffee'),
          sortOrder: Number(c.sort_order ?? 0),
          isActive: Boolean(c.is_active),
        })),
      };
    }
    return { source: 'sample', data: readJson<AdminCategoryRow[]>(KEY_CATS, seedSampleCategories()) };
  },

  async saveCategory(
    payload: { id?: string; name: string; description: string; sortOrder: number; isActive: boolean },
    adminName: string
  ): Promise<void> {
    const name = payload.name.trim();
    if (name.length < 2) throw new Error('Category name must be at least 2 characters.');
    const slug = slugifyCafeName(name);

    if (supabase) {
      const db = {
        name,
        slug,
        description: payload.description.trim(),
        sort_order: payload.sortOrder,
        is_active: payload.isActive,
      };
      const res = payload.id
        ? await supabase.from('cafe_categories').update(db).eq('id', payload.id)
        : await supabase.from('cafe_categories').insert(db);
      if (res.error) throw new Error(res.error.message);
      return;
    }

    const all = readJson<AdminCategoryRow[]>(KEY_CATS, seedSampleCategories());
    if (payload.id) {
      writeJson(
        KEY_CATS,
        all.map((c) =>
          c.id === payload.id
            ? { ...c, name, slug, description: payload.description.trim(), sortOrder: payload.sortOrder, isActive: payload.isActive }
            : c
        )
      );
      await appendSampleAudit(adminName, 'update_category', name);
    } else {
      writeJson(KEY_CATS, [
        ...all,
        { id: `cat-${Date.now()}`, name, slug, description: payload.description.trim(), iconName: 'coffee', sortOrder: payload.sortOrder, isActive: payload.isActive },
      ]);
      await appendSampleAudit(adminName, 'create_category', name);
    }
  },

  async deleteCategory(id: string, name: string, adminName: string): Promise<void> {
    if (supabase) {
      const { error } = await supabase.from('cafe_categories').delete().eq('id', id);
      if (error) throw new Error(error.message);
      await invalidateBackendCatalogCache();
      return;
    }
    const all = readJson<AdminCategoryRow[]>(KEY_CATS, seedSampleCategories());
    writeJson(KEY_CATS, all.filter((c) => c.id !== id));
    await appendSampleAudit(adminName, 'delete_category', name);
  },

  // -------------------------------------------------------------------------
  // 8. Jaipur Localities CRUD
  // -------------------------------------------------------------------------
  async listLocalities(): Promise<SourcedResult<AdminLocalityRow[]>> {
    if (supabase) {
      const { data, error } = await supabase.from('jaipur_localities').select('*').order('name');
      if (error) throw new Error(error.message);
      return {
        source: 'live',
        data: (data ?? []).map((l) => ({
          id: String(l.id),
          name: String(l.name),
          slug: String(l.slug),
          pinCode: String(l.pin_code),
          description: String(l.description ?? ''),
          latitude: Number(l.latitude),
          longitude: Number(l.longitude),
          isActive: Boolean(l.is_active),
        })),
      };
    }
    return { source: 'sample', data: readJson<AdminLocalityRow[]>(KEY_LOCS, seedSampleLocalities()) };
  },

  async saveLocality(
    payload: {
      id?: string;
      name: string;
      pinCode: string;
      description: string;
      latitude: number;
      longitude: number;
      isActive: boolean;
    },
    adminName: string
  ): Promise<void> {
    const name = payload.name.trim();
    if (name.length < 2) throw new Error('Locality name must be at least 2 characters.');
    if (!/^302[0-9]{3}$/.test(payload.pinCode.trim())) {
      throw new Error('Jaipur PIN code must match 302xxx.');
    }
    const coordCheck = validateJaipurCoordinates(payload.latitude, payload.longitude);
    if (!coordCheck.valid) {
      throw new Error(coordCheck.error || 'Coordinates must fall within the Jaipur service area.');
    }
    const slug = slugifyCafeName(name);

    if (supabase) {
      const db = {
        name,
        slug,
        pin_code: payload.pinCode.trim(),
        description: payload.description.trim(),
        latitude: payload.latitude,
        longitude: payload.longitude,
        is_active: payload.isActive,
      };
      const res = payload.id
        ? await supabase.from('jaipur_localities').update(db).eq('id', payload.id)
        : await supabase.from('jaipur_localities').insert(db);
      if (res.error) throw new Error(res.error.message);
      return;
    }

    const all = readJson<AdminLocalityRow[]>(KEY_LOCS, seedSampleLocalities());
    if (payload.id) {
      writeJson(
        KEY_LOCS,
        all.map((l) =>
          l.id === payload.id
            ? {
                ...l,
                name,
                slug,
                pinCode: payload.pinCode.trim(),
                description: payload.description.trim(),
                latitude: payload.latitude,
                longitude: payload.longitude,
                isActive: payload.isActive,
              }
            : l
        )
      );
      await appendSampleAudit(adminName, 'update_locality', name);
    } else {
      writeJson(KEY_LOCS, [
        ...all,
        {
          id: `loc-${Date.now()}`,
          name,
          slug,
          pinCode: payload.pinCode.trim(),
          description: payload.description.trim(),
          latitude: payload.latitude,
          longitude: payload.longitude,
          isActive: payload.isActive,
        },
      ]);
      await appendSampleAudit(adminName, 'create_locality', name);
    }
  },

  async deleteLocality(id: string, name: string, adminName: string): Promise<void> {
    if (supabase) {
      const { error } = await supabase.from('jaipur_localities').delete().eq('id', id);
      if (error) throw new Error(error.message);
      await invalidateBackendCatalogCache();
      return;
    }
    const all = readJson<AdminLocalityRow[]>(KEY_LOCS, seedSampleLocalities());
    writeJson(KEY_LOCS, all.filter((l) => l.id !== id));
    await appendSampleAudit(adminName, 'delete_locality', name);
  },

  // -------------------------------------------------------------------------
  // 9. Immutable Admin Activity Audit Log
  // -------------------------------------------------------------------------
  async getAuditLog(): Promise<SourcedResult<AdminAuditEntry[]>> {
    if (supabase) {
      const { data, error } = await supabase
        .from('admin_actions')
        .select('id, admin_id, action_type, target_table, target_id, reason, metadata, created_at, profiles!admin_actions_admin_id_fkey(full_name)')
        .order('created_at', { ascending: false })
        .limit(100);
      if (error) throw new Error(error.message);
      return {
        source: 'live',
        data: (data ?? []).map((a) => {
          const rawAdmin = a.profiles as { full_name?: string } | { full_name?: string }[] | null;
          const meta = (a.metadata ?? {}) as Record<string, unknown>;
          return {
            id: String(a.id),
            timestampIso: String(a.created_at),
            adminId: String(a.admin_id),
            adminName: (Array.isArray(rawAdmin) ? rawAdmin[0]?.full_name : rawAdmin?.full_name) || 'Admin',
            action: String(a.action_type),
            targetTable: String(a.target_table),
            targetEntity: String(
              meta.cafe_name ?? meta.offer_code ?? meta.email ?? `${String(a.target_table)} #${String(a.target_id ?? '').slice(0, 8)}`
            ),
            note: String(a.reason ?? ''),
          };
        }),
      };
    }
    const { INITIAL_AUDIT_LOG } = await loadSampleData();
    return { source: 'sample', data: readJson<AdminAuditEntry[]>(KEY_AUDIT, INITIAL_AUDIT_LOG) };
  },
};
