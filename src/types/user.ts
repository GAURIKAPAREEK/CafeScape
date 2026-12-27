import type { PortalRole } from './common';

export interface UserProfile {
  id: string;
  fullName: string;
  email: string;
  role: PortalRole;
  initials: string;
  city: string;
  preferredLocalities: string[];
  preferredVibes: string[];
  mfaVerified?: boolean;
  status: 'active' | 'suspended';
  joinedAt: string;
  reviewCount: number;
}

export interface NotificationItem {
  id: string;
  title: string;
  message: string;
  category: 'offer' | 'review' | 'system' | 'verification';
  read: boolean;
  createdAt: string;
}

export interface AuthSession {
  user: UserProfile | null;
  accessToken: string | null;
  isAuthenticated: boolean;
}
