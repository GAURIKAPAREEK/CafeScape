import { env } from '@/config/env';
import { apiRequest } from '@/services/apiClient';
import { supabase } from '@/services/supabaseClient';
import { validateJaipurCoordinates } from '@/utils/geo';
import type { SourcedResult } from '@/services/customerDataService';
import {
  DEFAULT_OPENING_HOURS,
  type OwnerAiInsight,
  type OwnerCafeRecord,
  type OwnerCafeSubmissionInput,
  type OwnerDiscountType,
  type OwnerEngagementStats,
  type OwnerFacilityRecord,
  type OwnerMenuCategoryRecord,
  type OwnerMenuItemRecord,
  type OwnerOfferRecord,
  type OwnerOfferStatus,
  type OwnerPhotoGroup,
  type OwnerPhotoRecord,
  type OwnerReviewRecord,
  type WeeklyOpeningHours,
} from '@/types';
import {
  buildSafeStorageObjectKey,
  isSafeHttpUrl,
  slugifyCafeName,
  validateCafePhotoFile,
  validateVerificationDocFile,
} from '@/utils/fileValidation';

const KEY_CAFES = 'cafescape:owner_sample_cafes';
const KEY_PHOTOS = 'cafescape:owner_sample_photos';
const KEY_CATS = 'cafescape:owner_sample_menu_categories';
const KEY_MENUS = 'cafescape:owner_sample_menu_items';
const KEY_FACS = 'cafescape:owner_sample_facilities';
const KEY_OFFERS = 'cafescape:owner_sample_offers';
const KEY_REVIEWS = 'cafescape:owner_sample_reviews';

const DEFAULT_SAMPLE_CAFE_ID = 'cafe-half-light';

// Session-only object URLs for sample photo uploads (NEVER persisted in localStorage)
const samplePreviewUrls = new Map<string, string>();

async function loadSampleData() {
  return import('@/data/jaipurData');
}

export const PRESET_JAIPUR_FACILITIES = [
  { key: 'wifi', label: 'High-speed Wi-Fi' },
  { key: 'power_outlets', label: 'Power outlets' },
  { key: 'courtyard_seating', label: 'Courtyard seating' },
  { key: 'rooftop_seating', label: 'Rooftop seating' },
  { key: 'parking', label: 'Parking' },
  { key: 'air_conditioned', label: 'Air conditioned' },
  { key: 'vegan_options', label: 'Vegan options' },
  { key: 'silent_zone', label: 'Silent zone' },
  { key: 'pet_friendly', label: 'Pet friendly' },
  { key: 'outdoor_seating', label: 'Outdoor seating' },
] as const;

export const PHOTO_GROUP_OPTIONS: OwnerPhotoGroup[] = [
  'Interior',
  'Courtyard',
  'Coffee Bar',
  'Menu',
  'Rooftop',
  'Exterior',
];

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    if (raw) return JSON.parse(raw) as T;
  } catch {
    // Ignore storage read issues
  }
  return fallback;
}

function writeJson<T>(key: string, value: T): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage write issues
  }
}

function normalizeHours(raw: unknown): WeeklyOpeningHours {
  if (raw && typeof raw === 'object' && 'monday' in raw) {
    return { ...DEFAULT_OPENING_HOURS, ...(raw as Partial<WeeklyOpeningHours>) };
  }
  return { ...DEFAULT_OPENING_HOURS };
}

function getInitialSampleCafes(): OwnerCafeRecord[] {
  return [
    {
      id: DEFAULT_SAMPLE_CAFE_ID,
      ownerId: 'sample-owner',
      slug: 'half-light-coffee-roasters',
      name: 'Half Light Coffee Roasters',
      description:
        'Sunlit heritage courtyard roastery serving single-origin pour-overs, seasonal cold brews, and sourdough tartines.',
      locality: 'C-Scheme',
      address: 'Plot 23, Bhagwan Das Road, C-Scheme, Jaipur',
      pinCode: '302001',
      latitude: 26.9124,
      longitude: 75.7973,
      phone: '+91 98290 00142',
      websiteUrl: 'https://halflightroasters.in',
      openingHours: DEFAULT_OPENING_HOURS,
      priceForTwoINR: 750,
      categories: ['Specialty Coffee', 'Work Friendly', 'Courtyard'],
      fssaiNumber: '',
      gstNumber: '',
      verificationDocPath: '',
      verificationStatus: 'approved',
      rejectionReason: null,
      ratingAvg: 4.9,
      reviewCount: 2,
      updatedAt: new Date().toISOString(),
    },
  ];
}

async function getInitialSampleCategories(): Promise<OwnerMenuCategoryRecord[]> {
  const names = ['Pour-Over', 'Espresso', 'Cold Brew', 'Bakery', 'All-Day Plates', 'Desserts'];
  return names.map((name, idx) => ({
    id: `cat-${idx + 1}`,
    cafeId: DEFAULT_SAMPLE_CAFE_ID,
    name,
    sortOrder: idx,
    isActive: true,
  }));
}

async function getInitialSampleMenus(): Promise<OwnerMenuItemRecord[]> {
  const [{ INITIAL_MENU_ITEMS }, cats] = await Promise.all([
    loadSampleData(),
    getInitialSampleCategories(),
  ]);
  return INITIAL_MENU_ITEMS.map((m) => ({
    id: m.id,
    cafeId: DEFAULT_SAMPLE_CAFE_ID,
    menuCategoryId: cats.find((c) => c.name === m.category)?.id ?? null,
    categoryName: m.category,
    name: m.name,
    description: m.description,
    priceINR: m.priceINR,
    isVeg: m.isVeg,
    isVegan: false,
    isSignature: m.isSignature,
    isAvailable: m.isAvailable,
  }));
}

function getInitialSampleFacilities(): OwnerFacilityRecord[] {
  return [
    { id: 'fac-1', cafeId: DEFAULT_SAMPLE_CAFE_ID, facilityKey: 'wifi', label: 'High-speed Wi-Fi', isAvailable: true, notes: '' },
    { id: 'fac-2', cafeId: DEFAULT_SAMPLE_CAFE_ID, facilityKey: 'power_outlets', label: 'Power outlets', isAvailable: true, notes: 'At wall tables' },
    { id: 'fac-3', cafeId: DEFAULT_SAMPLE_CAFE_ID, facilityKey: 'courtyard_seating', label: 'Courtyard seating', isAvailable: true, notes: '' },
    { id: 'fac-4', cafeId: DEFAULT_SAMPLE_CAFE_ID, facilityKey: 'parking', label: 'Parking', isAvailable: true, notes: '' },
  ];
}

async function getInitialSamplePhotos(): Promise<OwnerPhotoRecord[]> {
  const { INITIAL_PHOTOS } = await loadSampleData();
  return INITIAL_PHOTOS.map((p, idx) => ({
    id: p.id,
    cafeId: DEFAULT_SAMPLE_CAFE_ID,
    storagePath: '',
    publicUrl: p.url,
    caption: p.caption,
    photoGroup: (p.category as OwnerPhotoGroup) || 'Interior',
    isCover: p.isCover,
    sortOrder: idx,
    createdAt: p.uploadedAt,
  }));
}

async function getInitialSampleOffers(): Promise<OwnerOfferRecord[]> {
  const { INITIAL_OFFERS } = await loadSampleData();
  return INITIAL_OFFERS.filter((o) => o.cafeId === DEFAULT_SAMPLE_CAFE_ID).map((o) => ({
    id: o.id,
    cafeId: o.cafeId,
    code: o.code,
    title: o.title,
    description: o.description,
    discountType: 'percentage',
    discountValue: 15,
    minSpendINR: 300,
    maxRedemptions: 100,
    startsAt: new Date().toISOString().slice(0, 10),
    endsAt: o.validUntil.slice(0, 10),
    status: o.status,
    redemptionCount: 0,
  }));
}

async function getInitialSampleReviews(): Promise<OwnerReviewRecord[]> {
  const { INITIAL_REVIEWS } = await loadSampleData();
  return INITIAL_REVIEWS.filter((r) => r.cafeId === DEFAULT_SAMPLE_CAFE_ID).map((r) => ({
    id: r.id,
    cafeId: r.cafeId,
    authorName: r.authorName,
    authorInitials: r.authorInitials,
    rating: r.rating,
    comment: r.comment,
    status: 'published',
    createdAt: r.createdAt,
    ownerReply: r.ownerReply,
  }));
}

function mapDbCafe(row: Record<string, unknown>): OwnerCafeRecord {
  return {
    id: String(row.id),
    ownerId: String(row.owner_id),
    slug: String(row.slug),
    name: String(row.name),
    description: String(row.description ?? ''),
    locality: String(row.locality),
    address: String(row.address),
    pinCode: String(row.pin_code ?? ''),
    latitude: Number(row.latitude),
    longitude: Number(row.longitude),
    phone: String(row.phone ?? ''),
    websiteUrl: String(row.website_url ?? ''),
    openingHours: normalizeHours(row.opening_hours),
    priceForTwoINR: Number(row.price_for_two_inr ?? 500),
    categories: Array.isArray(row.categories) ? (row.categories as string[]) : [],
    fssaiNumber: String(row.fssai_number ?? ''),
    gstNumber: String(row.gst_number ?? ''),
    verificationDocPath: String(row.verification_doc_url ?? ''),
    verificationStatus: (row.verification_status as OwnerCafeRecord['verificationStatus']) ?? 'pending',
    rejectionReason: row.rejection_reason ? String(row.rejection_reason) : null,
    ratingAvg: Number(row.rating_avg ?? 0),
    reviewCount: Number(row.review_count ?? 0),
    updatedAt: String(row.updated_at ?? new Date().toISOString()),
  };
}

function validateCafeInput(input: OwnerCafeSubmissionInput): void {
  const name = input.name.trim();
  if (name.length < 2 || name.length > 160) {
    throw new Error('Café name must be between 2 and 160 characters.');
  }
  if (!input.locality.trim()) {
    throw new Error('Select a Jaipur locality.');
  }
  if (input.address.trim().length < 8) {
    throw new Error('Provide the complete street address.');
  }
  if (input.pinCode && !/^302[0-9]{3}$/.test(input.pinCode.trim())) {
    throw new Error('Jaipur PIN code must match 302xxx.');
  }
  const coordCheck = validateJaipurCoordinates(input.latitude, input.longitude);
  if (!coordCheck.valid) {
    throw new Error(coordCheck.error || 'Coordinates must fall within the Jaipur service area.');
  }
  if (Number.isNaN(input.priceForTwoINR) || input.priceForTwoINR <= 0 || input.priceForTwoINR > 25000) {
    throw new Error('Price for two must be between ₹1 and ₹25,000.');
  }
  if (!isSafeHttpUrl(input.websiteUrl)) {
    throw new Error('Website URL must start with http:// or https://.');
  }
}

export const ownerService = {
  // -------------------------------------------------------------------------
  // 1. Owned Cafés & Verification Workflow
  // -------------------------------------------------------------------------
  async listMyCafes(userId?: string): Promise<SourcedResult<OwnerCafeRecord[]>> {
    if (supabase && userId) {
      const { data, error } = await supabase
        .from('cafes')
        .select('*')
        .eq('owner_id', userId)
        .order('created_at', { ascending: false });
      if (error) throw new Error(error.message);
      return {
        source: 'live',
        data: (data ?? []).map((row) => mapDbCafe(row as Record<string, unknown>)),
      };
    }
    return {
      source: 'sample',
      data: readJson<OwnerCafeRecord[]>(KEY_CAFES, getInitialSampleCafes()),
    };
  },

  async submitNewCafe(
    userId: string | undefined,
    input: OwnerCafeSubmissionInput
  ): Promise<SourcedResult<OwnerCafeRecord>> {
    validateCafeInput(input);

    let verificationDocPath = '';
    if (input.verificationDocFile) {
      const check = await validateVerificationDocFile(input.verificationDocFile);
      if (!check.valid) throw new Error(check.error || 'Invalid verification document.');
      if (supabase && userId) {
        const key = buildSafeStorageObjectKey(userId, check.safeExtension ?? 'pdf');
        const { error: uploadErr } = await supabase.storage
          .from('verification-docs')
          .upload(key, input.verificationDocFile, {
            contentType: input.verificationDocFile.type,
            upsert: false,
          });
        if (uploadErr) throw new Error(`Document upload failed: ${uploadErr.message}`);
        verificationDocPath = key;
      } else {
        verificationDocPath = `pending-doc.${check.safeExtension ?? 'pdf'}`;
      }
    }

    const baseSlug = slugifyCafeName(input.name) || 'jaipur-cafe';
    const uniqueSlug = `${baseSlug}-${Math.random().toString(36).slice(2, 6)}`;

    if (supabase && userId) {
      const { data, error } = await supabase
        .from('cafes')
        .insert({
          owner_id: userId,
          slug: uniqueSlug,
          name: input.name.trim(),
          description: input.description.trim(),
          locality: input.locality.trim(),
          address: input.address.trim(),
          pin_code: input.pinCode.trim() || null,
          latitude: input.latitude,
          longitude: input.longitude,
          phone: input.phone.trim() || null,
          website_url: input.websiteUrl.trim() || null,
          opening_hours: input.openingHours,
          price_for_two_inr: Math.round(input.priceForTwoINR),
          categories: input.categories,
          fssai_number: input.fssaiNumber.trim() || null,
          gst_number: input.gstNumber.trim() || null,
          verification_doc_url: verificationDocPath || null,
          // Always strictly pending until admin approval (also enforced by DB trigger + RLS)
          verification_status: 'pending',
        })
        .select('*')
        .single();
      if (error) {
        if (verificationDocPath) {
          await supabase.storage.from('verification-docs').remove([verificationDocPath]);
        }
        throw new Error(error.message);
      }
      return { source: 'live', data: mapDbCafe(data as Record<string, unknown>) };
    }

    const next: OwnerCafeRecord = {
      id: `cafe-${Date.now()}`,
      ownerId: userId ?? 'sample-owner',
      slug: uniqueSlug,
      name: input.name.trim(),
      description: input.description.trim(),
      locality: input.locality.trim(),
      address: input.address.trim(),
      pinCode: input.pinCode.trim(),
      latitude: input.latitude,
      longitude: input.longitude,
      phone: input.phone.trim(),
      websiteUrl: input.websiteUrl.trim(),
      openingHours: input.openingHours,
      priceForTwoINR: Math.round(input.priceForTwoINR),
      categories: input.categories,
      fssaiNumber: input.fssaiNumber.trim(),
      gstNumber: input.gstNumber.trim(),
      verificationDocPath,
      verificationStatus: 'pending',
      rejectionReason: null,
      ratingAvg: 0,
      reviewCount: 0,
      updatedAt: new Date().toISOString(),
    };
    const all = readJson<OwnerCafeRecord[]>(KEY_CAFES, getInitialSampleCafes());
    writeJson(KEY_CAFES, [next, ...all]);
    return { source: 'sample', data: next };
  },

  async updateCafeDetails(
    cafeId: string,
    input: OwnerCafeSubmissionInput
  ): Promise<SourcedResult<OwnerCafeRecord>> {
    validateCafeInput(input);

    if (supabase) {
      const { data, error } = await supabase
        .from('cafes')
        .update({
          name: input.name.trim(),
          description: input.description.trim(),
          locality: input.locality.trim(),
          address: input.address.trim(),
          pin_code: input.pinCode.trim() || null,
          latitude: input.latitude,
          longitude: input.longitude,
          phone: input.phone.trim() || null,
          website_url: input.websiteUrl.trim() || null,
          opening_hours: input.openingHours,
          price_for_two_inr: Math.round(input.priceForTwoINR),
          categories: input.categories,
          fssai_number: input.fssaiNumber.trim() || null,
          gst_number: input.gstNumber.trim() || null,
        })
        .eq('id', cafeId)
        .select('*')
        .single();
      if (error) throw new Error(error.message);
      return { source: 'live', data: mapDbCafe(data as Record<string, unknown>) };
    }

    const all = readJson<OwnerCafeRecord[]>(KEY_CAFES, getInitialSampleCafes());
    let updated: OwnerCafeRecord | null = null;
    const nextList = all.map((c) => {
      if (c.id !== cafeId) return c;
      updated = {
        ...c,
        name: input.name.trim(),
        description: input.description.trim(),
        locality: input.locality.trim(),
        address: input.address.trim(),
        pinCode: input.pinCode.trim(),
        latitude: input.latitude,
        longitude: input.longitude,
        phone: input.phone.trim(),
        websiteUrl: input.websiteUrl.trim(),
        openingHours: input.openingHours,
        priceForTwoINR: Math.round(input.priceForTwoINR),
        categories: input.categories,
        fssaiNumber: input.fssaiNumber.trim(),
        gstNumber: input.gstNumber.trim(),
        updatedAt: new Date().toISOString(),
      };
      return updated;
    });
    if (!updated) throw new Error('Café listing not found.');
    writeJson(KEY_CAFES, nextList);
    return { source: 'sample', data: updated };
  },

  async resubmitRejectedCafe(cafeId: string): Promise<SourcedResult<OwnerCafeRecord>> {
    if (supabase) {
      const { data, error } = await supabase.rpc('resubmit_cafe_for_verification', {
        p_cafe_id: cafeId,
      });
      if (error) throw new Error(error.message);
      return { source: 'live', data: mapDbCafe(data as Record<string, unknown>) };
    }
    const all = readJson<OwnerCafeRecord[]>(KEY_CAFES, getInitialSampleCafes());
    let updated: OwnerCafeRecord | null = null;
    const next = all.map((c) => {
      if (c.id !== cafeId) return c;
      updated = { ...c, verificationStatus: 'pending', rejectionReason: null, updatedAt: new Date().toISOString() };
      return updated;
    });
    if (!updated) throw new Error('Café listing not found.');
    writeJson(KEY_CAFES, next);
    return { source: 'sample', data: updated };
  },

  // -------------------------------------------------------------------------
  // 2. Facilities
  // -------------------------------------------------------------------------
  async listFacilities(cafeId: string): Promise<SourcedResult<OwnerFacilityRecord[]>> {
    if (supabase) {
      const { data, error } = await supabase
        .from('cafe_facilities')
        .select('*')
        .eq('cafe_id', cafeId)
        .order('label');
      if (error) throw new Error(error.message);
      return {
        source: 'live',
        data: (data ?? []).map((f) => ({
          id: String(f.id),
          cafeId: String(f.cafe_id),
          facilityKey: String(f.facility_key),
          label: String(f.label),
          isAvailable: Boolean(f.is_available),
          notes: String(f.notes ?? ''),
        })),
      };
    }
    const all = readJson<OwnerFacilityRecord[]>(KEY_FACS, getInitialSampleFacilities());
    return { source: 'sample', data: all.filter((f) => f.cafeId === cafeId) };
  },

  async saveFacility(
    cafeId: string,
    facilityKey: string,
    label: string,
    isAvailable: boolean,
    notes: string
  ): Promise<OwnerFacilityRecord> {
    const cleanKey = facilityKey.trim().toLowerCase().replace(/[^a-z0-9_]/g, '_').slice(0, 64);
    const cleanLabel = label.trim();
    if (cleanKey.length < 2 || cleanLabel.length < 2) {
      throw new Error('Facility label must be at least 2 characters.');
    }
    if (supabase) {
      const { data, error } = await supabase
        .from('cafe_facilities')
        .upsert(
          {
            cafe_id: cafeId,
            facility_key: cleanKey,
            label: cleanLabel,
            is_available: isAvailable,
            notes: notes.trim() || null,
          },
          { onConflict: 'cafe_id,facility_key' }
        )
        .select('*')
        .single();
      if (error) throw new Error(error.message);
      return {
        id: String(data.id),
        cafeId: String(data.cafe_id),
        facilityKey: String(data.facility_key),
        label: String(data.label),
        isAvailable: Boolean(data.is_available),
        notes: String(data.notes ?? ''),
      };
    }
    const all = readJson<OwnerFacilityRecord[]>(KEY_FACS, getInitialSampleFacilities());
    const idx = all.findIndex((f) => f.cafeId === cafeId && f.facilityKey === cleanKey);
    const record: OwnerFacilityRecord = {
      id: idx >= 0 ? all[idx].id : `fac-${Date.now()}`,
      cafeId,
      facilityKey: cleanKey,
      label: cleanLabel,
      isAvailable,
      notes: notes.trim(),
    };
    if (idx >= 0) all[idx] = record;
    else all.push(record);
    writeJson(KEY_FACS, all);
    return record;
  },

  async deleteFacility(facilityId: string): Promise<void> {
    if (supabase) {
      const { error } = await supabase.from('cafe_facilities').delete().eq('id', facilityId);
      if (error) throw new Error(error.message);
      return;
    }
    const all = readJson<OwnerFacilityRecord[]>(KEY_FACS, getInitialSampleFacilities());
    writeJson(KEY_FACS, all.filter((f) => f.id !== facilityId));
  },

  // -------------------------------------------------------------------------
  // 3. Photos (strict MIME, size, magic-byte & UUID path checks)
  // -------------------------------------------------------------------------
  async listPhotos(cafeId: string): Promise<SourcedResult<OwnerPhotoRecord[]>> {
    if (supabase) {
      const { data, error } = await supabase
        .from('cafe_photos')
        .select('*')
        .eq('cafe_id', cafeId)
        .order('sort_order', { ascending: true });
      if (error) throw new Error(error.message);
      return {
        source: 'live',
        data: (data ?? []).map((p) => ({
          id: String(p.id),
          cafeId: String(p.cafe_id),
          storagePath: String(p.storage_path),
          publicUrl: String(p.public_url),
          caption: String(p.caption ?? ''),
          photoGroup: (p.photo_group as OwnerPhotoGroup) || 'Interior',
          isCover: Boolean(p.is_cover),
          sortOrder: Number(p.sort_order ?? 0),
          createdAt: String(p.created_at),
        })),
      };
    }
    const all = readJson<OwnerPhotoRecord[]>(KEY_PHOTOS, await getInitialSamplePhotos());
    return {
      source: 'sample',
      data: all
        .filter((p) => p.cafeId === cafeId)
        .map((p) => ({
          ...p,
          publicUrl: samplePreviewUrls.get(p.id) ?? p.publicUrl,
        })),
    };
  },

  async uploadPhoto(params: {
    cafeId: string;
    userId?: string;
    file: File;
    caption: string;
    photoGroup: OwnerPhotoGroup;
    isCover: boolean;
  }): Promise<OwnerPhotoRecord> {
    const check = await validateCafePhotoFile(params.file);
    if (!check.valid) throw new Error(check.error || 'Invalid image file.');

    // Prefer FastAPI server-side Pillow sanitization & EXIF/GPS stripping when backend is configured
    if (env.isBackendConfigured && supabase) {
      const { data: sessionData } = await supabase.auth.getSession();
      const token = sessionData.session?.access_token;
      if (!token) {
        throw new Error('Authentication required to upload photos.');
      }
      const formData = new FormData();
      formData.append('cafe_id', params.cafeId);
      formData.append('caption', params.caption.trim().slice(0, 140));
      formData.append('photo_group', params.photoGroup);
      formData.append('is_cover', String(params.isCover));
      formData.append('file', params.file);

      const base = env.apiBaseUrl.replace(/\/$/, '');
      const resp = await fetch(`${base}/api/v1/owner/photos/upload`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: formData,
      });
      if (!resp.ok) {
        let msg = `Upload failed (${resp.status})`;
        try {
          const errJson = (await resp.json()) as { detail?: string };
          if (errJson.detail) msg = errJson.detail;
        } catch {
          // ignore non-JSON error
        }
        throw new Error(msg);
      }
      const data = (await resp.json()) as Record<string, unknown>;
      return {
        id: String(data.id),
        cafeId: String(data.cafe_id),
        storagePath: String(data.storage_path),
        publicUrl: String(data.public_url),
        caption: String(data.caption ?? ''),
        photoGroup: (data.photo_group as OwnerPhotoGroup) || 'Interior',
        isCover: Boolean(data.is_cover),
        sortOrder: Number(data.sort_order ?? 0),
        createdAt: String(data.created_at),
      };
    }

    if (supabase) {
      const storagePath = buildSafeStorageObjectKey(params.cafeId, check.safeExtension ?? 'jpg');
      const { error: upErr } = await supabase.storage
        .from('cafe-photos')
        .upload(storagePath, params.file, { contentType: params.file.type, upsert: false });
      if (upErr) throw new Error(`Upload failed: ${upErr.message}`);

      const { data: urlData } = supabase.storage.from('cafe-photos').getPublicUrl(storagePath);

      // Insert as non-cover first, then swap atomically via RPC so a failed insert never leaves zero covers
      const { data, error } = await supabase
        .from('cafe_photos')
        .insert({
          cafe_id: params.cafeId,
          storage_path: storagePath,
          public_url: urlData.publicUrl,
          caption: params.caption.trim().slice(0, 140),
          photo_group: params.photoGroup,
          is_cover: false,
          uploaded_by: params.userId ?? null,
        })
        .select('*')
        .single();
      if (error) {
        // Roll back storage object if DB insert fails
        await supabase.storage.from('cafe-photos').remove([storagePath]);
        throw new Error(error.message);
      }

      let isCoverSaved = false;
      if (params.isCover) {
        const { error: coverErr } = await supabase.rpc('set_cafe_cover_photo', {
          p_cafe_id: params.cafeId,
          p_photo_id: String(data.id),
        });
        if (coverErr) throw new Error(coverErr.message);
        isCoverSaved = true;
      }

      return {
        id: String(data.id),
        cafeId: String(data.cafe_id),
        storagePath: String(data.storage_path),
        publicUrl: String(data.public_url),
        caption: String(data.caption ?? ''),
        photoGroup: (data.photo_group as OwnerPhotoGroup) || 'Interior',
        isCover: isCoverSaved,
        sortOrder: Number(data.sort_order ?? 0),
        createdAt: String(data.created_at),
      };
    }

    // Sample preview keeps blob URLs strictly in-memory (never persisted to localStorage)
    const id = `photo-${Date.now()}`;
    const objectUrl = URL.createObjectURL(params.file);
    samplePreviewUrls.set(id, objectUrl);

    const all = readJson<OwnerPhotoRecord[]>(KEY_PHOTOS, await getInitialSamplePhotos());
    const normalized = params.isCover
      ? all.map((p) => (p.cafeId === params.cafeId ? { ...p, isCover: false } : p))
      : all;
    const persistedRecord: OwnerPhotoRecord = {
      id,
      cafeId: params.cafeId,
      storagePath: '',
      publicUrl: '',
      caption: params.caption.trim().slice(0, 140) || params.file.name,
      photoGroup: params.photoGroup,
      isCover: params.isCover,
      sortOrder: normalized.length,
      createdAt: new Date().toISOString(),
    };
    writeJson(KEY_PHOTOS, [persistedRecord, ...normalized]);
    return { ...persistedRecord, publicUrl: objectUrl };
  },

  async setCoverPhoto(cafeId: string, photoId: string): Promise<void> {
    if (supabase) {
      const { error } = await supabase.rpc('set_cafe_cover_photo', {
        p_cafe_id: cafeId,
        p_photo_id: photoId,
      });
      if (error) throw new Error(error.message);
      return;
    }
    const all = readJson<OwnerPhotoRecord[]>(KEY_PHOTOS, await getInitialSamplePhotos());
    writeJson(
      KEY_PHOTOS,
      all.map((p) => (p.cafeId === cafeId ? { ...p, isCover: p.id === photoId } : p))
    );
  },

  async deletePhoto(photo: OwnerPhotoRecord): Promise<void> {
    if (supabase) {
      const { error } = await supabase.from('cafe_photos').delete().eq('id', photo.id);
      if (error) throw new Error(error.message);
      if (photo.storagePath) {
        await supabase.storage.from('cafe-photos').remove([photo.storagePath]);
      }
      return;
    }
    const cachedUrl = samplePreviewUrls.get(photo.id);
    if (cachedUrl) {
      URL.revokeObjectURL(cachedUrl);
      samplePreviewUrls.delete(photo.id);
    } else if (photo.publicUrl.startsWith('blob:')) {
      URL.revokeObjectURL(photo.publicUrl);
    }
    const all = readJson<OwnerPhotoRecord[]>(KEY_PHOTOS, await getInitialSamplePhotos());
    writeJson(KEY_PHOTOS, all.filter((p) => p.id !== photo.id));
  },

  // -------------------------------------------------------------------------
  // 4. Menu Categories & Items (including inline price management)
  // -------------------------------------------------------------------------
  async listMenuCategories(cafeId: string): Promise<SourcedResult<OwnerMenuCategoryRecord[]>> {
    if (supabase) {
      const { data, error } = await supabase
        .from('menu_categories')
        .select('*')
        .eq('cafe_id', cafeId)
        .order('sort_order', { ascending: true });
      if (error) throw new Error(error.message);
      return {
        source: 'live',
        data: (data ?? []).map((c) => ({
          id: String(c.id),
          cafeId: String(c.cafe_id),
          name: String(c.name),
          sortOrder: Number(c.sort_order ?? 0),
          isActive: Boolean(c.is_active),
        })),
      };
    }
    const all = readJson<OwnerMenuCategoryRecord[]>(KEY_CATS, await getInitialSampleCategories());
    return { source: 'sample', data: all.filter((c) => c.cafeId === cafeId) };
  },

  async saveMenuCategory(
    cafeId: string,
    payload: { id?: string; name: string; sortOrder: number; isActive: boolean }
  ): Promise<OwnerMenuCategoryRecord> {
    const cleanName = payload.name.trim();
    if (cleanName.length < 2 || cleanName.length > 80) {
      throw new Error('Category name must be between 2 and 80 characters.');
    }
    if (supabase) {
      if (payload.id) {
        const { data, error } = await supabase
          .from('menu_categories')
          .update({ name: cleanName, sort_order: payload.sortOrder, is_active: payload.isActive })
          .eq('id', payload.id)
          .select('*')
          .single();
        if (error) throw new Error(error.message);
        return {
          id: String(data.id),
          cafeId: String(data.cafe_id),
          name: String(data.name),
          sortOrder: Number(data.sort_order),
          isActive: Boolean(data.is_active),
        };
      }
      const { data, error } = await supabase
        .from('menu_categories')
        .insert({ cafe_id: cafeId, name: cleanName, sort_order: payload.sortOrder, is_active: payload.isActive })
        .select('*')
        .single();
      if (error) throw new Error(error.message);
      return {
        id: String(data.id),
        cafeId: String(data.cafe_id),
        name: String(data.name),
        sortOrder: Number(data.sort_order),
        isActive: Boolean(data.is_active),
      };
    }
    const all = readJson<OwnerMenuCategoryRecord[]>(KEY_CATS, await getInitialSampleCategories());
    if (payload.id) {
      const next = all.map((c) =>
        c.id === payload.id
          ? { ...c, name: cleanName, sortOrder: payload.sortOrder, isActive: payload.isActive }
          : c
      );
      writeJson(KEY_CATS, next);
      return next.find((c) => c.id === payload.id)!;
    }
    const created: OwnerMenuCategoryRecord = {
      id: `cat-${Date.now()}`,
      cafeId,
      name: cleanName,
      sortOrder: payload.sortOrder,
      isActive: payload.isActive,
    };
    writeJson(KEY_CATS, [...all, created]);
    return created;
  },

  async deleteMenuCategory(categoryId: string): Promise<void> {
    if (supabase) {
      const { error } = await supabase.from('menu_categories').delete().eq('id', categoryId);
      if (error) throw new Error(error.message);
      return;
    }
    const all = readJson<OwnerMenuCategoryRecord[]>(KEY_CATS, await getInitialSampleCategories());
    writeJson(KEY_CATS, all.filter((c) => c.id !== categoryId));
  },

  async listMenuItems(cafeId: string): Promise<SourcedResult<OwnerMenuItemRecord[]>> {
    if (supabase) {
      const [{ data: items, error }, { data: cats }] = await Promise.all([
        supabase.from('cafe_menus').select('*').eq('cafe_id', cafeId).order('created_at', { ascending: false }),
        supabase.from('menu_categories').select('id, name').eq('cafe_id', cafeId),
      ]);
      if (error) throw new Error(error.message);
      const catMap = new Map((cats ?? []).map((c) => [String(c.id), String(c.name)]));
      return {
        source: 'live',
        data: (items ?? []).map((m) => ({
          id: String(m.id),
          cafeId: String(m.cafe_id),
          menuCategoryId: m.menu_category_id ? String(m.menu_category_id) : null,
          categoryName: m.menu_category_id ? catMap.get(String(m.menu_category_id)) ?? 'Uncategorized' : 'Uncategorized',
          name: String(m.name),
          description: String(m.description ?? ''),
          priceINR: Number(m.price_inr),
          isVeg: Boolean(m.is_veg),
          isVegan: Boolean(m.is_vegan),
          isSignature: Boolean(m.is_signature),
          isAvailable: Boolean(m.is_available),
        })),
      };
    }
    const all = readJson<OwnerMenuItemRecord[]>(KEY_MENUS, await getInitialSampleMenus());
    return { source: 'sample', data: all.filter((m) => m.cafeId === cafeId) };
  },

  async saveMenuItem(
    cafeId: string,
    payload: {
      id?: string;
      menuCategoryId: string | null;
      categoryName: string;
      name: string;
      description: string;
      priceINR: number;
      isVeg: boolean;
      isVegan: boolean;
      isSignature: boolean;
      isAvailable: boolean;
    }
  ): Promise<OwnerMenuItemRecord> {
    const cleanName = payload.name.trim();
    if (cleanName.length < 2 || cleanName.length > 120) {
      throw new Error('Item name must be between 2 and 120 characters.');
    }
    if (Number.isNaN(payload.priceINR) || payload.priceINR <= 0 || payload.priceINR > 20000) {
      throw new Error('Price must be between ₹1 and ₹20,000.');
    }

    if (supabase) {
      const dbPayload = {
        cafe_id: cafeId,
        menu_category_id: payload.menuCategoryId,
        name: cleanName,
        description: payload.description.trim(),
        price_inr: Math.round(payload.priceINR),
        is_veg: payload.isVeg,
        is_vegan: payload.isVegan,
        is_signature: payload.isSignature,
        is_available: payload.isAvailable,
      };
      const res = payload.id
        ? await supabase.from('cafe_menus').update(dbPayload).eq('id', payload.id).select('*').single()
        : await supabase.from('cafe_menus').insert(dbPayload).select('*').single();
      if (res.error) throw new Error(res.error.message);
      const d = res.data;
      return {
        id: String(d.id),
        cafeId: String(d.cafe_id),
        menuCategoryId: d.menu_category_id ? String(d.menu_category_id) : null,
        categoryName: payload.categoryName,
        name: String(d.name),
        description: String(d.description ?? ''),
        priceINR: Number(d.price_inr),
        isVeg: Boolean(d.is_veg),
        isVegan: Boolean(d.is_vegan),
        isSignature: Boolean(d.is_signature),
        isAvailable: Boolean(d.is_available),
      };
    }

    const all = readJson<OwnerMenuItemRecord[]>(KEY_MENUS, await getInitialSampleMenus());
    const record: OwnerMenuItemRecord = {
      id: payload.id ?? `menu-${Date.now()}`,
      cafeId,
      menuCategoryId: payload.menuCategoryId,
      categoryName: payload.categoryName || 'Uncategorized',
      name: cleanName,
      description: payload.description.trim(),
      priceINR: Math.round(payload.priceINR),
      isVeg: payload.isVeg,
      isVegan: payload.isVegan,
      isSignature: payload.isSignature,
      isAvailable: payload.isAvailable,
    };
    const next = payload.id ? all.map((m) => (m.id === payload.id ? record : m)) : [record, ...all];
    writeJson(KEY_MENUS, next);
    return record;
  },

  async updateMenuItemPrice(itemId: string, priceINR: number): Promise<void> {
    if (Number.isNaN(priceINR) || priceINR <= 0 || priceINR > 20000) {
      throw new Error('Price must be between ₹1 and ₹20,000.');
    }
    if (supabase) {
      const { error } = await supabase
        .from('cafe_menus')
        .update({ price_inr: Math.round(priceINR) })
        .eq('id', itemId);
      if (error) throw new Error(error.message);
      return;
    }
    const all = readJson<OwnerMenuItemRecord[]>(KEY_MENUS, await getInitialSampleMenus());
    writeJson(
      KEY_MENUS,
      all.map((m) => (m.id === itemId ? { ...m, priceINR: Math.round(priceINR) } : m))
    );
  },

  async deleteMenuItem(itemId: string): Promise<void> {
    if (supabase) {
      const { error } = await supabase.from('cafe_menus').delete().eq('id', itemId);
      if (error) throw new Error(error.message);
      return;
    }
    const all = readJson<OwnerMenuItemRecord[]>(KEY_MENUS, await getInitialSampleMenus());
    writeJson(KEY_MENUS, all.filter((m) => m.id !== itemId));
  },

  // -------------------------------------------------------------------------
  // 5. Offers & Promotions
  // -------------------------------------------------------------------------
  async listOffers(cafeId: string): Promise<SourcedResult<OwnerOfferRecord[]>> {
    if (supabase) {
      const [{ data: offers, error }, { data: redemptions }] = await Promise.all([
        supabase.from('offers').select('*').eq('cafe_id', cafeId).order('created_at', { ascending: false }),
        supabase.from('offer_redemptions').select('offer_id').eq('cafe_id', cafeId).eq('status', 'redeemed'),
      ]);
      if (error) throw new Error(error.message);
      const counts = new Map<string, number>();
      for (const r of redemptions ?? []) {
        const key = String(r.offer_id);
        counts.set(key, (counts.get(key) ?? 0) + 1);
      }
      return {
        source: 'live',
        data: (offers ?? []).map((o) => ({
          id: String(o.id),
          cafeId: String(o.cafe_id),
          code: String(o.code),
          title: String(o.title),
          description: String(o.description ?? ''),
          discountType: (o.discount_type as OwnerDiscountType) || 'percentage',
          discountValue: Number(o.discount_value),
          minSpendINR: Number(o.min_spend_inr ?? 0),
          maxRedemptions: o.max_redemptions ? Number(o.max_redemptions) : null,
          startsAt: String(o.starts_at).slice(0, 10),
          endsAt: String(o.ends_at).slice(0, 10),
          status: (o.status as OwnerOfferStatus) || 'draft',
          redemptionCount: counts.get(String(o.id)) ?? 0,
        })),
      };
    }
    const all = readJson<OwnerOfferRecord[]>(KEY_OFFERS, await getInitialSampleOffers());
    return { source: 'sample', data: all.filter((o) => o.cafeId === cafeId) };
  },

  async saveOffer(
    cafeId: string,
    payload: {
      id?: string;
      code: string;
      title: string;
      description: string;
      discountType: OwnerDiscountType;
      discountValue: number;
      minSpendINR: number;
      maxRedemptions: number | null;
      startsAt: string;
      endsAt: string;
      status: OwnerOfferStatus;
    }
  ): Promise<OwnerOfferRecord> {
    const cleanCode = payload.code.trim().toUpperCase();
    if (!/^[A-Z0-9_-]{3,32}$/.test(cleanCode)) {
      throw new Error('Code must be 3–32 uppercase letters, numbers, hyphens, or underscores.');
    }
    if (payload.title.trim().length < 3) {
      throw new Error('Offer title must be at least 3 characters.');
    }
    if (Number.isNaN(payload.discountValue) || payload.discountValue <= 0) {
      throw new Error('Discount value must be greater than 0.');
    }
    if (payload.discountType === 'percentage' && payload.discountValue > 90) {
      throw new Error('Percentage discount cannot exceed 90%.');
    }
    const startDate = new Date(payload.startsAt);
    const endDate = new Date(payload.endsAt);
    if (Number.isNaN(startDate.getTime()) || Number.isNaN(endDate.getTime()) || endDate <= startDate) {
      throw new Error('End date must be after the start date.');
    }

    if (supabase) {
      const dbPayload = {
        cafe_id: cafeId,
        code: cleanCode,
        title: payload.title.trim(),
        description: payload.description.trim(),
        discount_type: payload.discountType,
        discount_value: payload.discountValue,
        min_spend_inr: Math.max(0, Math.round(payload.minSpendINR)),
        max_redemptions: payload.maxRedemptions && payload.maxRedemptions > 0 ? payload.maxRedemptions : null,
        starts_at: startDate.toISOString(),
        ends_at: endDate.toISOString(),
        status: payload.status,
      };
      const res = payload.id
        ? await supabase.from('offers').update(dbPayload).eq('id', payload.id).select('*').single()
        : await supabase.from('offers').insert(dbPayload).select('*').single();
      if (res.error) throw new Error(res.error.message);
      const o = res.data;
      return {
        id: String(o.id),
        cafeId: String(o.cafe_id),
        code: String(o.code),
        title: String(o.title),
        description: String(o.description ?? ''),
        discountType: o.discount_type as OwnerDiscountType,
        discountValue: Number(o.discount_value),
        minSpendINR: Number(o.min_spend_inr ?? 0),
        maxRedemptions: o.max_redemptions ? Number(o.max_redemptions) : null,
        startsAt: String(o.starts_at).slice(0, 10),
        endsAt: String(o.ends_at).slice(0, 10),
        status: o.status as OwnerOfferStatus,
        redemptionCount: 0,
      };
    }

    const all = readJson<OwnerOfferRecord[]>(KEY_OFFERS, await getInitialSampleOffers());
    const existing = payload.id ? all.find((o) => o.id === payload.id) : undefined;
    const record: OwnerOfferRecord = {
      id: payload.id ?? `offer-${Date.now()}`,
      cafeId,
      code: cleanCode,
      title: payload.title.trim(),
      description: payload.description.trim(),
      discountType: payload.discountType,
      discountValue: payload.discountValue,
      minSpendINR: Math.max(0, Math.round(payload.minSpendINR)),
      maxRedemptions: payload.maxRedemptions,
      startsAt: payload.startsAt,
      endsAt: payload.endsAt,
      status: payload.status,
      redemptionCount: existing?.redemptionCount ?? 0,
    };
    const next = payload.id ? all.map((o) => (o.id === payload.id ? record : o)) : [record, ...all];
    writeJson(KEY_OFFERS, next);
    return record;
  },

  async updateOfferStatus(offerId: string, status: OwnerOfferStatus): Promise<void> {
    if (supabase) {
      const { error } = await supabase.from('offers').update({ status }).eq('id', offerId);
      if (error) throw new Error(error.message);
      return;
    }
    const all = readJson<OwnerOfferRecord[]>(KEY_OFFERS, await getInitialSampleOffers());
    writeJson(KEY_OFFERS, all.map((o) => (o.id === offerId ? { ...o, status } : o)));
  },

  async deleteOffer(offerId: string): Promise<void> {
    if (supabase) {
      const { error } = await supabase.from('offers').delete().eq('id', offerId);
      if (error) throw new Error(error.message);
      return;
    }
    const all = readJson<OwnerOfferRecord[]>(KEY_OFFERS, await getInitialSampleOffers());
    writeJson(KEY_OFFERS, all.filter((o) => o.id !== offerId));
  },

  // -------------------------------------------------------------------------
  // 6. Customer Reviews & Owner Replies
  // -------------------------------------------------------------------------
  async listReviews(cafeId: string): Promise<SourcedResult<OwnerReviewRecord[]>> {
    if (supabase) {
      const [{ data: reviews, error }, { data: responses }] = await Promise.all([
        supabase
          .from('reviews')
          .select('id, cafe_id, user_id, rating, comment, status, created_at')
          .eq('cafe_id', cafeId)
          .order('created_at', { ascending: false }),
        supabase
          .from('review_responses')
          .select('id, review_id, response_text, updated_at')
          .eq('cafe_id', cafeId),
      ]);
      if (error) throw new Error(error.message);
      const authorIds = Array.from(
        new Set((reviews ?? []).map((r) => String(r.user_id)).filter(Boolean))
      );
      const authorNameMap = new Map<string, string>();
      if (authorIds.length > 0) {
        const { data: authorRows } = await supabase.rpc('get_public_author_names', {
          p_user_ids: authorIds,
        });
        for (const a of (authorRows ?? []) as { user_id: string; full_name: string }[]) {
          authorNameMap.set(String(a.user_id), String(a.full_name));
        }
      }
      const replyMap = new Map(
        (responses ?? []).map((r) => [String(r.review_id), r])
      );
      return {
        source: 'live',
        data: (reviews ?? []).map((r) => {
          const fullName = authorNameMap.get(String(r.user_id)) || 'CafeScape guest';
          const reply = replyMap.get(String(r.id));
          return {
            id: String(r.id),
            cafeId: String(r.cafe_id),
            authorName: fullName,
            authorInitials: fullName
              .split(' ')
              .map((p) => p[0])
              .join('')
              .slice(0, 2)
              .toUpperCase(),
            rating: Number(r.rating),
            comment: String(r.comment),
            status: (r.status as OwnerReviewRecord['status']) || 'published',
            createdAt: String(r.created_at),
            responseId: reply ? String(reply.id) : undefined,
            ownerReply: reply ? String(reply.response_text) : undefined,
            repliedAt: reply ? String(reply.updated_at) : undefined,
          };
        }),
      };
    }
    const all = readJson<OwnerReviewRecord[]>(KEY_REVIEWS, await getInitialSampleReviews());
    return { source: 'sample', data: all.filter((r) => r.cafeId === cafeId) };
  },

  async replyToReview(params: {
    cafeId: string;
    reviewId: string;
    responderId?: string;
    responseText: string;
  }): Promise<string> {
    const clean = params.responseText.trim();
    if (clean.length < 3 || clean.length > 1500) {
      throw new Error('Reply must be between 3 and 1,500 characters.');
    }
    if (supabase && params.responderId) {
      const { error } = await supabase.from('review_responses').upsert(
        {
          review_id: params.reviewId,
          cafe_id: params.cafeId,
          responder_id: params.responderId,
          response_text: clean,
        },
        { onConflict: 'review_id' }
      );
      if (error) throw new Error(error.message);
      return clean;
    }
    const all = readJson<OwnerReviewRecord[]>(KEY_REVIEWS, await getInitialSampleReviews());
    writeJson(
      KEY_REVIEWS,
      all.map((r) =>
        r.id === params.reviewId ? { ...r, ownerReply: clean, repliedAt: new Date().toISOString() } : r
      )
    );
    return clean;
  },

  // -------------------------------------------------------------------------
  // 7. Engagement Analytics (actual recorded data ONLY — never invented!)
  // -------------------------------------------------------------------------
  async getEngagementStats(cafeId: string): Promise<SourcedResult<OwnerEngagementStats>> {
    if (supabase) {
      const { data, error } = await supabase.rpc('get_owner_cafe_engagement', {
        p_cafe_id: cafeId,
      });
      if (error) throw new Error(error.message);
      const d = (data ?? {}) as Partial<OwnerEngagementStats>;
      return {
        source: 'live',
        data: {
          favouritesCount: Number(d.favouritesCount ?? 0),
          reviewCount: Number(d.reviewCount ?? 0),
          unansweredReviews: Number(d.unansweredReviews ?? 0),
          ratingAvg: Number(d.ratingAvg ?? 0),
          redemptionsCount: Number(d.redemptionsCount ?? 0),
          activeOffersCount: Number(d.activeOffersCount ?? 0),
          profileViews30d: Number(d.profileViews30d ?? 0),
          mapClicks30d: Number(d.mapClicks30d ?? 0),
          offerClicks30d: Number(d.offerClicks30d ?? 0),
          searchHits30d: Number(d.searchHits30d ?? 0),
          ratingBreakdown: Array.isArray(d.ratingBreakdown)
            ? d.ratingBreakdown
            : [5, 4, 3, 2, 1].map((rating) => ({ rating, count: 0 })),
          dailySeries: Array.isArray(d.dailySeries) ? d.dailySeries : [],
          offerStats: Array.isArray(d.offerStats) ? d.offerStats : [],
        },
      };
    }

    // In sample mode, compute strictly from actual stored sample records (no invented revenue/footfall)
    const reviews = readJson<OwnerReviewRecord[]>(KEY_REVIEWS, await getInitialSampleReviews()).filter(
      (r) => r.cafeId === cafeId
    );
    const offers = readJson<OwnerOfferRecord[]>(KEY_OFFERS, await getInitialSampleOffers()).filter(
      (o) => o.cafeId === cafeId
    );
    const reviewCount = reviews.length;
    const ratingAvg = reviewCount > 0 ? reviews.reduce((acc, r) => acc + r.rating, 0) / reviewCount : 0;
    const unansweredReviews = reviews.filter((r) => !r.ownerReply).length;
    const ratingBreakdown = [5, 4, 3, 2, 1].map((star) => ({
      rating: star,
      count: reviews.filter((r) => Math.round(r.rating) === star).length,
    }));

    return {
      source: 'sample',
      data: {
        favouritesCount: 0,
        reviewCount,
        unansweredReviews,
        ratingAvg: Number(ratingAvg.toFixed(2)),
        redemptionsCount: offers.reduce((sum, o) => sum + o.redemptionCount, 0),
        activeOffersCount: offers.filter((o) => o.status === 'active').length,
        profileViews30d: 0,
        mapClicks30d: 0,
        offerClicks30d: 0,
        searchHits30d: 0,
        ratingBreakdown,
        dailySeries: [],
        offerStats: offers.map((o) => ({
          offerId: o.id,
          code: o.code,
          title: o.title,
          status: o.status,
          redemptionCount: o.redemptionCount,
        })),
      },
    };
  },

  // -------------------------------------------------------------------------
  // 8. AI Business Insights (FastAPI LLM when configured; deterministic data audit otherwise)
  // -------------------------------------------------------------------------
  async getAiBusinessInsights(params: {
    cafe: OwnerCafeRecord;
    stats: OwnerEngagementStats;
    menuCount: number;
    categoryCount: number;
    photoCount: number;
    hasCoverPhoto: boolean;
    facilityCount: number;
    customPrompt?: string;
  }): Promise<SourcedResult<{ answer: string; insights: OwnerAiInsight[]; mode: 'llm' | 'deterministic_fallback' }>> {
    if (env.isBackendConfigured) {
      const res = await apiRequest<{
        cafe_id: string;
        cafe_name: string;
        answer: string;
        insights: {
          id: string;
          category: OwnerAiInsight['category'];
          title: string;
          summary: string;
          suggested_action: string;
          source: 'llm' | 'data-check';
        }[];
        mode: 'llm' | 'deterministic_fallback';
      }>('/api/v1/owner/ai-insights', {
        method: 'POST',
        body: {
          cafe_id: params.cafe.id,
          prompt: params.customPrompt?.trim() || undefined,
        },
      });
      return {
        source: 'live',
        data: {
          answer: res.answer,
          insights: res.insights.map((ins) => ({
            id: ins.id,
            category: ins.category,
            title: ins.title,
            summary: ins.summary,
            suggestedAction: ins.suggested_action,
            source: ins.source,
          })),
          mode: res.mode,
        },
      };
    }

    const insights: OwnerAiInsight[] = [];

    if (params.cafe.verificationStatus === 'pending') {
      insights.push({
        id: 'ins-verify',
        category: 'listing',
        title: 'Listing awaiting admin verification',
        summary: `"${params.cafe.name}" is currently pending review and is not yet visible in public Jaipur search.`,
        suggestedAction: 'Add at least 3 clear photos, opening hours, and menu prices to speed up approval.',
        source: 'data-check',
      });
    } else if (params.cafe.verificationStatus === 'rejected') {
      insights.push({
        id: 'ins-rejected',
        category: 'listing',
        title: 'Listing needs updates before resubmission',
        summary: params.cafe.rejectionReason || 'An administrator requested corrections before approval.',
        suggestedAction: 'Update the requested details under Café Profile and click Resubmit for Verification.',
        source: 'data-check',
      });
    }

    if (params.stats.unansweredReviews > 0) {
      insights.push({
        id: 'ins-reviews',
        category: 'reviews',
        title: `${params.stats.unansweredReviews} review${params.stats.unansweredReviews === 1 ? '' : 's'} awaiting your reply`,
        summary: 'Responding directly to guest feedback strengthens trust on your public listing.',
        suggestedAction: 'Open Customer Reviews and reply to unanswered comments.',
        source: 'data-check',
      });
    }

    if (params.photoCount < 3 || !params.hasCoverPhoto) {
      insights.push({
        id: 'ins-photos',
        category: 'listing',
        title: 'Strengthen your photo gallery',
        summary: `You currently have ${params.photoCount} photo${params.photoCount === 1 ? '' : 's'}${params.hasCoverPhoto ? '' : ' and no cover photo set'}.`,
        suggestedAction: 'Upload at least 3 images covering seating, coffee bar, and exterior, and choose a cover photo.',
        source: 'data-check',
      });
    }

    if (params.menuCount === 0 || params.categoryCount === 0) {
      insights.push({
        id: 'ins-menu',
        category: 'menu',
        title: 'Publish your menu and prices',
        summary: `Your listing has ${params.categoryCount} menu categories and ${params.menuCount} items.`,
        suggestedAction: 'Add categories and core beverages with INR pricing so guests can compare options.',
        source: 'data-check',
      });
    }

    if (params.stats.activeOffersCount === 0) {
      insights.push({
        id: 'ins-offers',
        category: 'offers',
        title: 'No active promotional offers',
        summary: 'Your café currently has 0 active offers running.',
        suggestedAction: 'Consider creating a time-limited morning or weekday code under Offers & Promos.',
        source: 'data-check',
      });
    }

    if (params.facilityCount < 3) {
      insights.push({
        id: 'ins-facilities',
        category: 'engagement',
        title: 'Complete your facility tags',
        summary: `Only ${params.facilityCount} facilit${params.facilityCount === 1 ? 'y is' : 'ies are'} marked on your listing.`,
        suggestedAction: 'Tag Wi-Fi, power outlets, seating style, and parking so filter searches find your café.',
        source: 'data-check',
      });
    }

    if (insights.length === 0) {
      insights.push({
        id: 'ins-healthy',
        category: 'listing',
        title: 'Core listing checklist complete',
        summary: 'Your profile has photos, menu items, facilities, and no unanswered reviews.',
        suggestedAction: 'Keep hours and seasonal menu pricing updated. Connect the FastAPI LLM endpoint for tailored copywriting.',
        source: 'data-check',
      });
    }

    const q = (params.customPrompt ?? '').trim();
    const answer = q
      ? `${params.cafe.name} currently has ${params.stats.profileViews30d} recorded profile views (30d), ${params.stats.favouritesCount} saved favourites, ${params.stats.reviewCount} published review(s), and ${params.stats.redemptionsCount} offer redemptions. Connect the FastAPI AI backend for full natural-language Q&A over anonymized review themes.`
      : `${params.cafe.name} currently records ${params.stats.profileViews30d} profile views (30d), ${params.stats.favouritesCount} favourites, and ${params.stats.unansweredReviews} unanswered review(s).`;

    return { source: 'sample', data: { answer, insights, mode: 'deterministic_fallback' } };
  },
};
