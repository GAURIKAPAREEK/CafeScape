import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { env } from '@/config/env';

/**
 * Browser Supabase client using strictly the public anon key.
 * NEVER supply the `service_role` key to the frontend.
 * Uses PKCE flow with automatic token refresh and persisted sessions.
 */
export const supabase: SupabaseClient | null = env.isSupabaseConfigured
  ? createClient(env.supabaseUrl, env.supabaseAnonKey, {
      auth: {
        flowType: 'pkce',
        autoRefreshToken: true,
        persistSession: true,
        detectSessionInUrl: true,
        storageKey: 'cafescape.supabase.auth',
      },
    })
  : null;

export interface SupabaseAdapterStatus {
  configured: boolean;
  urlPresent: boolean;
  anonKeyPresent: boolean;
}

export function getSupabaseStatus(): SupabaseAdapterStatus {
  return {
    configured: Boolean(supabase),
    urlPresent: Boolean(env.supabaseUrl),
    anonKeyPresent: Boolean(env.supabaseAnonKey),
  };
}
