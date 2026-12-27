import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type { Session, User } from '@supabase/supabase-js';
import { supabase } from '@/services/supabaseClient';
import { setAuthTokenProvider } from '@/services/apiClient';
import type { PortalRole, UserProfile } from '@/types';

export interface AuthActionResult {
  error: string | null;
  needsEmailVerification?: boolean;
}

interface AuthContextValue {
  user: UserProfile | null;
  authUser: User | null;
  session: Session | null;
  role: PortalRole | null;
  isConfigured: boolean;
  isLoading: boolean;
  isAuthenticated: boolean;
  isEmailVerified: boolean;
  signUp: (params: { fullName: string; email: string; password: string }) => Promise<AuthActionResult>;
  signIn: (params: { email: string; password: string }) => Promise<AuthActionResult>;
  signOut: () => Promise<void>;
  resendVerificationEmail: (email: string) => Promise<AuthActionResult>;
  requestPasswordReset: (email: string) => Promise<AuthActionResult>;
  updatePassword: (newPassword: string) => Promise<AuthActionResult>;
  refreshProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

interface ProfileRow {
  id: string;
  email: string;
  full_name: string;
  city: string;
  role: PortalRole;
  is_active: boolean;
  mfa_enrolled: boolean;
  created_at: string;
}

function toInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'CS';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function mapProfile(row: ProfileRow): UserProfile {
  return {
    id: row.id,
    fullName: row.full_name,
    email: row.email,
    role: row.role,
    initials: toInitials(row.full_name),
    city: row.city || 'Jaipur',
    preferredLocalities: [],
    preferredVibes: [],
    mfaVerified: row.mfa_enrolled,
    status: row.is_active ? 'active' : 'suspended',
    joinedAt: row.created_at,
    reviewCount: 0,
  };
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(Boolean(supabase));

  const fetchServerProfile = useCallback(async (userId: string): Promise<UserProfile | null> => {
    if (!supabase) return null;
    const { data, error } = await supabase
      .from('profiles')
      .select('id, email, full_name, city, role, is_active, mfa_enrolled, created_at')
      .eq('id', userId)
      .maybeSingle<ProfileRow>();

    if (error || !data || !data.is_active) {
      return null;
    }
    return mapProfile(data);
  }, []);

  // Wire fresh Bearer token provider for FastAPI / API client requests
  useEffect(() => {
    setAuthTokenProvider(async () => {
      if (!supabase) return session?.access_token ?? null;
      const { data } = await supabase.auth.getSession();
      return data.session?.access_token ?? session?.access_token ?? null;
    });
    return () => setAuthTokenProvider(() => null);
  }, [session]);

  // Restore persisted Supabase session and subscribe to auth state transitions
  useEffect(() => {
    if (!supabase) {
      setIsLoading(false);
      return;
    }

    let active = true;

    const hydrate = async (nextSession: Session | null) => {
      if (!active) return;
      setSession(nextSession);
      if (nextSession?.user) {
        const serverProfile = await fetchServerProfile(nextSession.user.id);
        if (active) setProfile(serverProfile);
      } else {
        setProfile(null);
      }
      if (active) setIsLoading(false);
    };

    void supabase.auth.getSession().then(({ data }) => hydrate(data.session));

    const { data: subscription } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      void hydrate(nextSession);
    });

    return () => {
      active = false;
      subscription.subscription.unsubscribe();
    };
  }, [fetchServerProfile]);

  const refreshProfile = useCallback(async () => {
    if (!session?.user) {
      setProfile(null);
      return;
    }
    const serverProfile = await fetchServerProfile(session.user.id);
    setProfile(serverProfile);
  }, [session, fetchServerProfile]);

  const signUp = useCallback(
    async ({ fullName, email, password }: { fullName: string; email: string; password: string }): Promise<AuthActionResult> => {
      if (!supabase) {
        return { error: 'Supabase is not configured yet. Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to your .env file.' };
      }
      const trimmedName = fullName.trim();
      if (trimmedName.length < 2) {
        return { error: 'Please enter your full name (at least 2 characters).' };
      }
      if (password.length < 8) {
        return { error: 'Password must be at least 8 characters long.' };
      }

      // Note: Do NOT send any role field here. The DB trigger always assigns 'customer'.
      const { data, error } = await supabase.auth.signUp({
        email: email.trim().toLowerCase(),
        password,
        options: {
          emailRedirectTo: `${window.location.origin}/auth/callback`,
          data: { full_name: trimmedName },
        },
      });

      if (error) {
        return { error: error.message };
      }

      const needsVerification = Boolean(data.user && !data.user.email_confirmed_at);
      return { error: null, needsEmailVerification: needsVerification };
    },
    []
  );

  const signIn = useCallback(
    async ({ email, password }: { email: string; password: string }): Promise<AuthActionResult> => {
      if (!supabase) {
        return { error: 'Supabase is not configured yet. Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to your .env file.' };
      }
      const { data, error } = await supabase.auth.signInWithPassword({
        email: email.trim().toLowerCase(),
        password,
      });

      if (error) {
        if (error.message.toLowerCase().includes('email not confirmed')) {
          return {
            error: 'Please verify your email address before signing in.',
            needsEmailVerification: true,
          };
        }
        return { error: error.message };
      }

      if (data.user) {
        const serverProfile = await fetchServerProfile(data.user.id);
        if (!serverProfile) {
          await supabase.auth.signOut();
          return { error: 'Your account profile is inactive or unavailable. Please contact support.' };
        }
        setProfile(serverProfile);
      }

      return { error: null };
    },
    [fetchServerProfile]
  );

  const signOut = useCallback(async () => {
    if (supabase) {
      await supabase.auth.signOut();
    }
    setSession(null);
    setProfile(null);
  }, []);

  const resendVerificationEmail = useCallback(async (email: string): Promise<AuthActionResult> => {
    if (!supabase) {
      return { error: 'Supabase is not configured yet.' };
    }
    const { error } = await supabase.auth.resend({
      type: 'signup',
      email: email.trim().toLowerCase(),
      options: { emailRedirectTo: `${window.location.origin}/auth/callback` },
    });
    return { error: error ? error.message : null };
  }, []);

  const requestPasswordReset = useCallback(async (email: string): Promise<AuthActionResult> => {
    if (!supabase) {
      return { error: 'Supabase is not configured yet.' };
    }
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim().toLowerCase(), {
      redirectTo: `${window.location.origin}/reset-password`,
    });
    return { error: error ? error.message : null };
  }, []);

  const updatePassword = useCallback(async (newPassword: string): Promise<AuthActionResult> => {
    if (!supabase) {
      return { error: 'Supabase is not configured yet.' };
    }
    if (newPassword.length < 8) {
      return { error: 'New password must be at least 8 characters long.' };
    }
    const { error } = await supabase.auth.updateUser({ password: newPassword });
    return { error: error ? error.message : null };
  }, []);

  const value = useMemo<AuthContextValue>(() => {
    const authUser = session?.user ?? null;
    const isAuthenticated = Boolean(authUser && profile && profile.status === 'active');
    const isEmailVerified = Boolean(authUser?.email_confirmed_at);
    return {
      user: profile,
      authUser,
      session,
      role: profile?.role ?? null,
      isConfigured: Boolean(supabase),
      isLoading,
      isAuthenticated,
      isEmailVerified,
      signUp,
      signIn,
      signOut,
      resendVerificationEmail,
      requestPasswordReset,
      updatePassword,
      refreshProfile,
    };
  }, [
    session,
    profile,
    isLoading,
    signUp,
    signIn,
    signOut,
    resendVerificationEmail,
    requestPasswordReset,
    updatePassword,
    refreshProfile,
  ]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
