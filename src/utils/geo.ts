import type { Cafe } from '@/types';

/**
 * Jaipur, Rajasthan, India service area bounds covering:
 * Central, North (Amer/Kukas), South (Sanganer/Sitapura/Pratap Nagar),
 * East (Agra Road/Kanota), West (Sirsi/Bhankrota), and Outer Jaipur.
 * Matches the PostgreSQL CHECK constraint in migration 0001 & 0006.
 */
export const JAIPUR_BOUNDS = {
  minLat: 26.5,
  maxLat: 27.3,
  minLng: 75.4,
  maxLng: 76.2,
} as const;

export const JAIPUR_CENTER: [number, number] = [26.9124, 75.7873];

export interface JaipurZoneReference {
  id: string;
  label: string;
  lat: number;
  lng: number;
  description: string;
}

/**
 * Regional anchor coordinates used ONLY as optional quick-focus centers
 * on the interactive map — never as a closed list of allowed localities.
 */
export const JAIPUR_ZONE_ANCHORS: JaipurZoneReference[] = [
  { id: 'central', label: 'Central Jaipur', lat: 26.9124, lng: 75.7873, description: 'MI Road, C-Scheme, Walled City' },
  { id: 'north', label: 'North Jaipur', lat: 26.9855, lng: 75.8513, description: 'Amer, Jal Mahal, Kukas corridor' },
  { id: 'south', label: 'South Jaipur', lat: 26.8124, lng: 75.8056, description: 'Sanganer, Pratap Nagar, Sitapura' },
  { id: 'east', label: 'East Jaipur', lat: 26.8856, lng: 75.9024, description: 'Agra Road, Transport Nagar, Kanota' },
  { id: 'west', label: 'West Jaipur', lat: 26.9052, lng: 75.7104, description: 'Vaishali Nagar, Sirsi Road, Bhankrota' },
  { id: 'outer', label: 'Full Metro Area', lat: 26.9124, lng: 75.7873, description: 'Entire Jaipur service area' },
];

export interface CoordinateValidationResult {
  valid: boolean;
  error?: string;
}

export function validateJaipurCoordinates(lat: number, lng: number): CoordinateValidationResult {
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
    return { valid: false, error: 'Latitude and longitude must be valid numbers.' };
  }
  if (lat < JAIPUR_BOUNDS.minLat || lat > JAIPUR_BOUNDS.maxLat) {
    return {
      valid: false,
      error: `Latitude must fall within the Jaipur service area (${JAIPUR_BOUNDS.minLat}°N to ${JAIPUR_BOUNDS.maxLat}°N).`,
    };
  }
  if (lng < JAIPUR_BOUNDS.minLng || lng > JAIPUR_BOUNDS.maxLng) {
    return {
      valid: false,
      error: `Longitude must fall within the Jaipur service area (${JAIPUR_BOUNDS.minLng}°E to ${JAIPUR_BOUNDS.maxLng}°E).`,
    };
  }
  return { valid: true };
}

export function hasValidJaipurCoordinates(cafe: Pick<Cafe, 'coordinates'>): boolean {
  return validateJaipurCoordinates(cafe.coordinates.lat, cafe.coordinates.lng).valid;
}

/**
 * Great-circle Haversine distance in kilometers between two coordinates.
 */
export function calculateDistanceKm(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const earthRadiusKm = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(earthRadiusKm * c * 100) / 100;
}

export function isVerifiedCafe(cafe: Pick<Cafe, 'verificationStatus'>): boolean {
  return cafe.verificationStatus === 'approved';
}

/**
 * Safe external navigation URLs using strictly validated numeric coordinates.
 */
export function buildDirectionsUrls(
  destLat: number,
  destLng: number,
  origin?: { lat: number; lng: number } | null
): { osmUrl: string; googleMapsUrl: string } {
  const dLat = Number(destLat).toFixed(6);
  const dLng = Number(destLng).toFixed(6);

  const osmParams = new URLSearchParams({
    engine: 'fossgis_osrm_car',
    route: origin
      ? `${Number(origin.lat).toFixed(6)},${Number(origin.lng).toFixed(6)};${dLat},${dLng}`
      : `;${dLat},${dLng}`,
  });

  const googleParams = new URLSearchParams({
    api: '1',
    destination: `${dLat},${dLng}`,
  });
  if (origin) {
    googleParams.set('origin', `${Number(origin.lat).toFixed(6)},${Number(origin.lng).toFixed(6)}`);
  }

  return {
    osmUrl: `https://www.openstreetmap.org/directions?${osmParams.toString()}`,
    googleMapsUrl: `https://www.google.com/maps/dir/?${googleParams.toString()}`,
  };
}

export function formatDistanceKm(km: number): string {
  if (!Number.isFinite(km) || km < 0) return '';
  if (km < 1) return `${Math.round(km * 1000)} m`;
  return `${km.toFixed(1)} km`;
}
