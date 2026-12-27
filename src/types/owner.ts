import type { VerificationStatus } from './cafe';

export type DayOfWeekKey =
  | 'monday'
  | 'tuesday'
  | 'wednesday'
  | 'thursday'
  | 'friday'
  | 'saturday'
  | 'sunday';

export interface DayHours {
  open: string;
  close: string;
  closed: boolean;
}

export type WeeklyOpeningHours = Record<DayOfWeekKey, DayHours>;

export const WEEKDAYS: { key: DayOfWeekKey; label: string }[] = [
  { key: 'monday', label: 'Monday' },
  { key: 'tuesday', label: 'Tuesday' },
  { key: 'wednesday', label: 'Wednesday' },
  { key: 'thursday', label: 'Thursday' },
  { key: 'friday', label: 'Friday' },
  { key: 'saturday', label: 'Saturday' },
  { key: 'sunday', label: 'Sunday' },
];

export const DEFAULT_OPENING_HOURS: WeeklyOpeningHours = {
  monday: { open: '08:00', close: '22:00', closed: false },
  tuesday: { open: '08:00', close: '22:00', closed: false },
  wednesday: { open: '08:00', close: '22:00', closed: false },
  thursday: { open: '08:00', close: '22:00', closed: false },
  friday: { open: '08:00', close: '23:00', closed: false },
  saturday: { open: '08:30', close: '23:00', closed: false },
  sunday: { open: '08:30', close: '22:00', closed: false },
};

export interface OwnerCafeRecord {
  id: string;
  ownerId: string;
  slug: string;
  name: string;
  description: string;
  locality: string;
  address: string;
  pinCode: string;
  latitude: number;
  longitude: number;
  phone: string;
  websiteUrl: string;
  openingHours: WeeklyOpeningHours;
  priceForTwoINR: number;
  categories: string[];
  fssaiNumber: string;
  gstNumber: string;
  verificationDocPath: string;
  verificationStatus: VerificationStatus;
  rejectionReason: string | null;
  ratingAvg: number;
  reviewCount: number;
  updatedAt: string;
}

export interface OwnerCafeSubmissionInput {
  name: string;
  description: string;
  locality: string;
  address: string;
  pinCode: string;
  latitude: number;
  longitude: number;
  phone: string;
  websiteUrl: string;
  priceForTwoINR: number;
  categories: string[];
  fssaiNumber: string;
  gstNumber: string;
  openingHours: WeeklyOpeningHours;
  verificationDocFile?: File | null;
}

export type OwnerPhotoGroup =
  | 'Interior'
  | 'Courtyard'
  | 'Coffee Bar'
  | 'Menu'
  | 'Rooftop'
  | 'Exterior';

export interface OwnerPhotoRecord {
  id: string;
  cafeId: string;
  storagePath: string;
  publicUrl: string;
  caption: string;
  photoGroup: OwnerPhotoGroup;
  isCover: boolean;
  sortOrder: number;
  createdAt: string;
}

export interface OwnerMenuCategoryRecord {
  id: string;
  cafeId: string;
  name: string;
  sortOrder: number;
  isActive: boolean;
}

export interface OwnerMenuItemRecord {
  id: string;
  cafeId: string;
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

export interface OwnerFacilityRecord {
  id: string;
  cafeId: string;
  facilityKey: string;
  label: string;
  isAvailable: boolean;
  notes: string;
}

export type OwnerOfferStatus = 'draft' | 'active' | 'paused' | 'flagged' | 'expired';
export type OwnerDiscountType = 'percentage' | 'flat_inr' | 'combo';

export interface OwnerOfferRecord {
  id: string;
  cafeId: string;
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
  redemptionCount: number;
}

export interface OwnerReviewRecord {
  id: string;
  cafeId: string;
  authorName: string;
  authorInitials: string;
  rating: number;
  comment: string;
  status: 'published' | 'flagged' | 'hidden' | 'removed';
  createdAt: string;
  responseId?: string;
  ownerReply?: string;
  repliedAt?: string;
}

export interface OwnerDailyMetric {
  date: string;
  label: string;
  profileViews: number;
  favouritesAdded: number;
  mapClicks: number;
  offerClicks: number;
  searchHits: number;
}

export interface OwnerEngagementStats {
  favouritesCount: number;
  reviewCount: number;
  unansweredReviews: number;
  ratingAvg: number;
  redemptionsCount: number;
  activeOffersCount: number;
  profileViews30d: number;
  mapClicks30d: number;
  offerClicks30d: number;
  searchHits30d: number;
  ratingBreakdown: { rating: number; count: number }[];
  dailySeries: OwnerDailyMetric[];
  offerStats: {
    offerId: string;
    code: string;
    title: string;
    status: OwnerOfferStatus;
    redemptionCount: number;
  }[];
}

export interface OwnerAiInsight {
  id: string;
  category: 'reviews' | 'menu' | 'listing' | 'offers' | 'engagement';
  title: string;
  summary: string;
  suggestedAction: string;
  source: 'llm' | 'data-check';
}
