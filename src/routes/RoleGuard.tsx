import React, { useState } from 'react';
import { Link, Navigate, useLocation } from 'react-router-dom';
import { Lock, MailCheck, ShieldAlert } from 'lucide-react';
import { Button, Card, useToast } from '@/components/ui';
import { useAuth } from '@/context/AuthContext';
import type { PortalRole } from '@/types';

interface RoleGuardProps {
  children: React.ReactNode;
  allowedRoles?: PortalRole[];
  requireEmailVerified?: boolean;
}

/**
 * Frontend route protection backed strictly by Supabase session + database
 * `public.profiles.role` (never client-supplied role claims).
 * Authoritative enforcement lives in PostgreSQL RLS policies.
 */
export function RoleGuard({
  children,
  allowedRoles,
  requireEmailVerified = true,
}: RoleGuardProps) {
  const location = useLocation();
  const {
    isConfigured,
    isLoading,
    isAuthenticated,
    isEmailVerified,
    role,
    authUser,
    resendVerificationEmail,
    signOut,
  } = useAuth();
  const { showToast } = useToast();
  const [resending, setResending] = useState(false);

  if (isLoading) {
    return (
      <div className="min-h-[60vh] flex items-center justify-center p-6">
        <p className="text-sm text-text-muted animate-pulse">Verifying your session…</p>
      </div>
    );
  }

  if (!isConfigured) {
    return (
      <div className="min-h-[70vh] flex items-center justify-center p-6 bg-ivory">
        <Card className="max-w-lg w-full p-8 flex flex-col gap-4 text-center items-center">
          <Lock className="h-7 w-7 text-deep-espresso" aria-hidden="true" />
          <h1 className="font-headline text-2xl text-deep-espresso">Authentication Not Configured</h1>
          <p className="text-sm text-text-muted leading-relaxed">
            This protected route requires an active Supabase session. Add{' '}
            <code className="font-mono text-xs bg-warm-cream px-1.5 py-0.5 rounded">VITE_SUPABASE_URL</code>{' '}
            and{' '}
            <code className="font-mono text-xs bg-warm-cream px-1.5 py-0.5 rounded">VITE_SUPABASE_ANON_KEY</code>{' '}
            to your <code className="font-mono text-xs bg-warm-cream px-1.5 py-0.5 rounded">.env</code> file and run the migrations in{' '}
            <code className="font-mono text-xs bg-warm-cream px-1.5 py-0.5 rounded">supabase/SETUP.md</code>.
          </p>
          <Link to="/">
            <Button variant="secondary">Return to discovery</Button>
          </Link>
        </Card>
      </div>
    );
  }

  if (!isAuthenticated) {
    const loginPath = location.pathname.startsWith('/admin')
      ? '/admin/login'
      : location.pathname.startsWith('/owner') && location.pathname !== '/owner/apply'
        ? '/owner/login'
        : '/login';
    return <Navigate to={loginPath} state={{ from: location.pathname + location.search }} replace />;
  }

  if (requireEmailVerified && !isEmailVerified) {
    const handleResend = async () => {
      if (!authUser?.email) return;
      setResending(true);
      const { error } = await resendVerificationEmail(authUser.email);
      setResending(false);
      showToast(
        error
          ? { title: 'Could not resend email', description: error, variant: 'error' }
          : { title: 'Verification email sent', description: authUser.email }
      );
    };

    return (
      <div className="min-h-[70vh] flex items-center justify-center p-6 bg-ivory">
        <Card className="max-w-md w-full p-8 flex flex-col gap-4 text-center items-center">
          <MailCheck className="h-7 w-7 text-sage-deep" aria-hidden="true" />
          <h1 className="font-headline text-2xl text-deep-espresso">Verify your email</h1>
          <p className="text-sm text-text-muted leading-relaxed">
            Please confirm <strong>{authUser?.email}</strong> using the link in your inbox before accessing this area.
          </p>
          <div className="flex flex-wrap gap-2 justify-center pt-2">
            <Button isLoading={resending} onClick={() => void handleResend()}>
              Resend link
            </Button>
            <Button variant="secondary" onClick={() => void signOut()}>
              Sign out
            </Button>
          </div>
        </Card>
      </div>
    );
  }

  if (allowedRoles && (!role || !allowedRoles.includes(role))) {
    return (
      <div className="min-h-[70vh] flex items-center justify-center p-6 bg-ivory">
        <Card className="max-w-md w-full p-8 flex flex-col gap-4 text-center items-center">
          <ShieldAlert className="h-7 w-7 text-error" aria-hidden="true" />
          <h1 className="font-headline text-2xl text-deep-espresso">Access restricted</h1>
          <p className="text-sm text-text-muted leading-relaxed">
            Your account does not have permission to view this portal. Roles are managed strictly on the server.
          </p>
          <Link to="/">
            <Button variant="secondary">Back to CafeScape</Button>
          </Link>
        </Card>
      </div>
    );
  }

  return <>{children}</>;
}
