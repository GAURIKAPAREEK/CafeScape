import type { CafeCategory, CafeLocality } from '@/types';

/**
 * Lightweight Jaipur taxonomy defaults used strictly in sample/demo mode
 * (when Supabase is not configured) and for deterministic NL locality extraction.
 * Contains NO mock cafés, users, reviews, offers, or audit logs.
 */
export const DEFAULT_JAIPUR_CATEGORIES: CafeCategory[] = [
  { id: 'cat-work', name: 'Work Friendly', slug: 'work-friendly', description: 'Reliable Wi-Fi, power outlets, and ergonomic seating.', cafeCount: 0, iconName: 'laptop' },
  { id: 'cat-study', name: 'Study Friendly', slug: 'study-friendly', description: 'Low-distraction rooms built for deep reading and focus.', cafeCount: 0, iconName: 'book' },
  { id: 'cat-date', name: 'Date Night', slug: 'date-night', description: 'Warm lighting, courtyards, and unhurried evening menus.', cafeCount: 0, iconName: 'heart' },
  { id: 'cat-aesthetic', name: 'Aesthetic Cafés', slug: 'aesthetic-cafes', description: 'Jaipur sandstone arches, sunlit terraces, and tactile decor.', cafeCount: 0, iconName: 'camera' },
  { id: 'cat-budget', name: 'Budget Friendly', slug: 'budget-friendly', description: 'Quality brews and snacks under ₹400 for two.', cafeCount: 0, iconName: 'wallet' },
  { id: 'cat-rooftop', name: 'Rooftop Cafés', slug: 'rooftop-cafes', description: 'Golden-hour views across the Aravalli hills and Pink City.', cafeCount: 0, iconName: 'sun' },
  { id: 'cat-specialty', name: 'Specialty Coffee', slug: 'specialty-coffee', description: 'Single-estate roasteries, V60 pour-overs, and cold brew bars.', cafeCount: 0, iconName: 'coffee' },
  { id: 'cat-quiet', name: 'Quiet Spaces', slug: 'quiet-spaces', description: 'Acoustic corners and calm mornings away from traffic.', cafeCount: 0, iconName: 'volume-x' },
];

export const DEFAULT_JAIPUR_LOCALITIES: CafeLocality[] = [
  { id: 'loc-cscheme', name: 'C-Scheme', slug: 'c-scheme', pinCode: '302001', cafeCount: 0, description: 'Leafy boulevards anchoring Jaipur specialty roasteries.', lat: 26.9061, lng: 75.8022 },
  { id: 'loc-banipark', name: 'Bani Park', slug: 'bani-park', pinCode: '302016', cafeCount: 0, description: 'Heritage havelis reimagined as serene coffee houses.', lat: 26.9255, lng: 75.7924 },
  { id: 'loc-malviya', name: 'Malviya Nagar', slug: 'malviya-nagar', pinCode: '302017', cafeCount: 0, description: 'Modern terraces and student-friendly study lounges.', lat: 26.8549, lng: 75.8147 },
  { id: 'loc-johari', name: 'Johari Bazaar', slug: 'johari-bazaar', pinCode: '302003', cafeCount: 0, description: 'Walled-city rooftops framing pink sandstone facades.', lat: 26.9195, lng: 75.8268 },
  { id: 'loc-vaishali', name: 'Vaishali Nagar', slug: 'vaishali-nagar', pinCode: '302021', cafeCount: 0, description: 'Neighborhood bakeries and weekend brunch spots.', lat: 26.9114, lng: 75.7445 },
  { id: 'loc-civillines', name: 'Civil Lines', slug: 'civil-lines', pinCode: '302006', cafeCount: 0, description: 'Garden bungalows ideal for unhurried afternoon conversations.', lat: 26.9069, lng: 75.7834 },
];
