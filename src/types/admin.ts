import type { VerificationStatus } from './cafe';
import type { PortalRole } from './common';

export interface VerificationRequest {
  id: string;
  cafeName: string;
  ownerName: string;
  ownerEmail: string;
  locality: string;
  address: string;
  fssaiNumber: string;
  gstNumber: string;
  submittedAt: string;
  status: VerificationStatus;
  photoUrl: string;
  verificationDocPath?: string;
  notes?: string;
  rejectionReason?: string | null;
}

export type AdminListingDecision =
  | 'approved'
  | 'rejected'
  | 'correction_requested'
  | 'suspended'
  | 'restored';

export interface AdminCafeRow {
  id: string;
  slug: string;
  name: string;
  ownerName: string;
  ownerEmail: string;
  locality: string;
  address: string;
  priceForTwoINR: number;
  ratingAvg: number;
  reviewCount: number;
  verificationStatus: VerificationStatus;
  rejectionReason: string | null;
  isFeatured: boolean;
  fssaiNumber: string;
  gstNumber: string;
  createdAt: string;
}

export interface AdminUserRow {
  id: string;
  fullName: string;
  email: string;
  phone: string;
  role: PortalRole;
  isActive: boolean;
  createdAt: string;
  cafeCount: number;
}

export interface AdminReviewRow {
  id: string;
  cafeId: string;
  cafeName: string;
  authorName: string;
  rating: number;
  comment: string;
  status: 'published' | 'flagged' | 'hidden' | 'removed';
  createdAt: string;
}

export interface ModerationReport {
  id: string;
  targetType: 'cafe' | 'review' | 'offer' | 'user';
  targetId?: string;
  targetName: string;
  reason: string;
  details?: string;
  reportedBy: string;
  createdAt: string;
  status: 'open' | 'in_review' | 'resolved' | 'dismissed';
  resolutionNote?: string;
}

export interface AdminOfferRow {
  id: string;
  cafeId: string;
  cafeName: string;
  code: string;
  title: string;
  discountLabel: string;
  status: 'draft' | 'active' | 'paused' | 'flagged' | 'expired';
  endsAt: string;
}

export interface AdminCategoryRow {
  id: string;
  name: string;
  slug: string;
  description: string;
  iconName: string;
  sortOrder: number;
  isActive: boolean;
}

export interface AdminLocalityRow {
  id: string;
  name: string;
  slug: string;
  pinCode: string;
  description: string;
  latitude: number;
  longitude: number;
  isActive: boolean;
}

export interface AdminAuditEntry {
  id: string;
  timestampIso: string;
  adminId?: string;
  adminName: string;
  action: string;
  targetTable?: string;
  targetEntity: string;
  note?: string;
}

export interface AdminPlatformAnalytics {
  pendingCafes: number;
  approvedCafes: number;
  rejectedCafes: number;
  suspendedCafes: number;
  totalCustomers: number;
  totalOwners: number;
  openReports: number;
  publishedReviews: number;
  flaggedReviews: number;
  activeOffers: number;
  totalRedemptions: number;
  totalFavourites: number;
  cafesByLocality: { locality: string; count: number }[];
  cafesByStatus: { status: string; count: number }[];
  monthlyVerifications: TimeSeriesPoint[];
}

export interface TimeSeriesPoint {
  label: string;
  value: number;
  secondary?: number;
}
