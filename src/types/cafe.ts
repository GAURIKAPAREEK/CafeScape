export type VerificationStatus = 'pending' | 'approved' | 'rejected' | 'suspended';

export interface CafeLocality {
  id: string;
  name: string;
  slug: string;
  pinCode: string;
  cafeCount: number;
  description: string;
  lat: number;
  lng: number;
}

export interface CafeCategory {
  id: string;
  name: string;
  slug: string;
  description: string;
  cafeCount: number;
  iconName:
    | 'laptop'
    | 'book'
    | 'heart'
    | 'camera'
    | 'wallet'
    | 'sun'
    | 'coffee'
    | 'volume-x';
}

export interface CafeMenuItem {
  id: string;
  cafeId: string;
  name: string;
  category: 'Pour-Over' | 'Espresso' | 'Cold Brew' | 'Bakery' | 'All-Day Plates' | 'Desserts';
  description: string;
  priceINR: number;
  isVeg: boolean;
  isAvailable: boolean;
  isSignature: boolean;
}

export interface CafeOffer {
  id: string;
  cafeId: string;
  cafeName: string;
  locality: string;
  code: string;
  title: string;
  description: string;
  discountLabel: string;
  validUntil: string;
  status: 'active' | 'paused' | 'flagged' | 'expired';
}

export interface CafeReview {
  id: string;
  cafeId: string;
  cafeName: string;
  authorName: string;
  authorInitials: string;
  rating: number;
  comment: string;
  createdAt: string;
  ownerReply?: string;
  flagged?: boolean;
  flagReason?: string;
}

export interface CafePhoto {
  id: string;
  url: string;
  caption: string;
  category: 'Interior' | 'Courtyard' | 'Coffee Bar' | 'Menu';
  isCover: boolean;
  uploadedAt: string;
}

export interface Cafe {
  id: string;
  slug: string;
  name: string;
  locality: string;
  address: string;
  description: string;
  rating: number;
  reviewCount: number;
  distanceKm: number;
  categories: string[];
  facilities: string[];
  priceForTwoINR: number;
  openUntil: string;
  isOpenNow: boolean;
  aiMatchScore?: number;
  coverImage: string;
  gallery: string[];
  coordinates: {
    lat: number;
    lng: number;
  };
  verificationStatus: VerificationStatus;
}

export interface CafeFilters {
  query: string;
  locality: string;
  category: string;
  ambience: string;
  facility: string;
  maxPriceINR: number | null;
  minRating: number | null;
  openNowOnly: boolean;
  sortBy: 'recommended' | 'rating' | 'price_asc' | 'price_desc' | 'distance';
  page: number;
  pageSize: number;
}

export interface SearchHistoryItem {
  id: string;
  queryText: string;
  filters: Partial<CafeFilters>;
  resultCount: number;
  createdAt: string;
}

export interface CafeDetailBundle {
  cafe: Cafe;
  photos: CafePhoto[];
  menus: CafeMenuItem[];
  facilities: string[];
  offers: CafeOffer[];
  reviews: CafeReview[];
}
