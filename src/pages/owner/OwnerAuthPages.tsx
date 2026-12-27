import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { MailCheck, ShieldCheck } from 'lucide-react';
import { Button, Card, TextField, useToast } from '@/components/ui';
import { useAuth } from '@/context/AuthContext';

export function OwnerLoginPage() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [needsVerify, setNeedsVerify] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const navigate = useNavigate();
  const { signIn, resendVerificationEmail, isConfigured } = useAuth();
  const { showToast } = useToast();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.includes('@') || password.length < 8) {
      setError('Enter a valid email address and password (minimum 8 characters).');
      return;
    }
    setError('');
    setNeedsVerify(false);
    setSubmitting(true);
    const res = await signIn({ email, password });
    setSubmitting(false);
    if (res.error) {
      setError(res.error);
      setNeedsVerify(Boolean(res.needsEmailVerification));
      return;
    }
    showToast({ title: 'Signed in', description: 'Opening your Jaipur owner workspace.' });
    navigate('/owner', { replace: true });
  };

  return (
    <Card className="w-full max-w-md p-8 flex flex-col gap-6">
      <div>
        <p className="text-xs font-semibold text-sage-deep mb-1">Owner Partner Portal</p>
        <h1 className="font-headline text-3xl text-deep-espresso">Owner sign in</h1>
        <p className="text-sm text-text-muted mt-1">
          Manage your verified Jaipur café listing, menus, photos, offers, and guest reviews.
        </p>
      </div>

      {!isConfigured && (
        <div className="p-3.5 rounded-[12px] bg-warm-cream border border-outline-soft text-xs text-text-muted leading-relaxed">
          Configure <code className="font-mono text-deep-espresso">VITE_SUPABASE_URL</code> and{' '}
          <code className="font-mono text-deep-espresso">VITE_SUPABASE_ANON_KEY</code> in{' '}
          <code className="font-mono text-deep-espresso">.env</code> to enable live owner sign-in.
        </div>
      )}

      <form onSubmit={(e) => void handleSubmit(e)} className="flex flex-col gap-4" noValidate>
        <TextField
          label="Business email"
          type="email"
          autoComplete="email"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="owner@yourcafe.in"
        />
        <TextField
          label="Password"
          type="password"
          autoComplete="current-password"
          required
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="••••••••"
          error={error}
        />
        {needsVerify && (
          <Button
            variant="sage"
            size="sm"
            onClick={() =>
              void resendVerificationEmail(email).then((r) =>
                showToast(
                  r.error
                    ? { title: 'Could not resend', description: r.error, variant: 'error' }
                    : { title: 'Verification email sent', description: email }
                )
              )
            }
          >
            Resend verification email
          </Button>
        )}
        <div className="flex justify-end">
          <Link to="/forgot-password" className="text-xs font-semibold text-sage-deep hover:underline">
            Forgot password?
          </Link>
        </div>
        <Button type="submit" size="lg" isLoading={submitting} className="w-full">
          Sign in to Owner Portal
        </Button>
      </form>

      <div className="text-xs text-text-muted text-center flex flex-col gap-1.5">
        <p>
          Listing a Jaipur café for the first time?{' '}
          <Link to="/owner/register" className="font-semibold text-deep-espresso hover:underline">
            Register as café partner
          </Link>
        </p>
        <p>
          Looking for coffee instead?{' '}
          <Link to="/login" className="font-semibold text-deep-espresso hover:underline">
            Customer sign in
          </Link>
        </p>
      </div>
    </Card>
  );
}

export function OwnerRegisterPage() {
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [awaitingVerification, setAwaitingVerification] = useState(false);
  const { signUp, resendVerificationEmail, isConfigured } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (fullName.trim().length < 2) {
      setError('Enter your full name (at least 2 characters).');
      return;
    }
    if (!email.includes('@')) {
      setError('Enter a valid email address.');
      return;
    }
    if (password.length < 8) {
      setError('Password must be at least 8 characters long.');
      return;
    }
    setError('');
    setSubmitting(true);
    const res = await signUp({ fullName, email, password });
    setSubmitting(false);

    if (res.error) {
      setError(res.error);
      return;
    }
    if (res.needsEmailVerification) {
      setAwaitingVerification(true);
      return;
    }
    showToast({
      title: 'Account created',
      description: 'Submit your Jaipur café listing for admin verification.',
    });
    navigate('/owner/apply', { replace: true });
  };

  if (awaitingVerification) {
    return (
      <Card className="w-full max-w-md p-8 flex flex-col gap-4 items-center text-center">
        <MailCheck className="h-8 w-8 text-sage-deep" aria-hidden="true" />
        <h1 className="font-headline text-2xl text-deep-espresso">Verify your business email</h1>
        <p className="text-sm text-text-muted leading-relaxed">
          We sent a verification link to <strong>{email}</strong>. After confirming, sign in to
          submit your café listing for admin review.
        </p>
        <div className="flex flex-wrap gap-2 justify-center pt-2">
          <Button
            variant="secondary"
            size="sm"
            onClick={() =>
              void resendVerificationEmail(email).then((r) =>
                showToast(
                  r.error
                    ? { title: 'Could not resend', description: r.error, variant: 'error' }
                    : { title: 'Verification email resent', description: email }
                )
              )
            }
          >
            Resend email
          </Button>
          <Link to="/owner/login">
            <Button size="sm">Go to owner sign in</Button>
          </Link>
        </div>
      </Card>
    );
  }

  return (
    <Card className="w-full max-w-md p-8 flex flex-col gap-6">
      <div>
        <p className="text-xs font-semibold text-sage-deep mb-1">Owner Partner Onboarding</p>
        <h1 className="font-headline text-3xl text-deep-espresso">Register café partner</h1>
        <p className="text-sm text-text-muted mt-1 leading-relaxed">
          Create your account first, then submit your café details and optional verification
          document.
        </p>
      </div>

      <div className="p-3.5 rounded-[12px] bg-sage-tint/60 border border-sage/30 flex items-start gap-2.5 text-xs text-sage-deep leading-relaxed">
        <ShieldCheck className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
        <span>
          For security, all new accounts start with standard access. Owner dashboard tools unlock
          automatically once an administrator verifies and approves your café listing.
        </span>
      </div>

      {!isConfigured && (
        <div className="p-3.5 rounded-[12px] bg-warm-cream border border-outline-soft text-xs text-text-muted leading-relaxed">
          Configure <code className="font-mono text-deep-espresso">VITE_SUPABASE_URL</code> and{' '}
          <code className="font-mono text-deep-espresso">VITE_SUPABASE_ANON_KEY</code> in{' '}
          <code className="font-mono text-deep-espresso">.env</code> to enable partner registration.
        </div>
      )}

      <form onSubmit={(e) => void handleSubmit(e)} className="flex flex-col gap-4" noValidate>
        <TextField
          label="Owner full name"
          autoComplete="name"
          required
          value={fullName}
          onChange={(e) => setFullName(e.target.value)}
          placeholder="Rohan Mehta"
        />
        <TextField
          label="Business email"
          type="email"
          autoComplete="email"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="owner@yourcafe.in"
        />
        <TextField
          label="Password"
          type="password"
          autoComplete="new-password"
          required
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          helperText="Minimum 8 characters."
          error={error}
        />
        <Button type="submit" size="lg" isLoading={submitting} className="w-full">
          Create partner account
        </Button>
      </form>

      <p className="text-xs text-text-muted text-center">
        Already registered?{' '}
        <Link to="/owner/login" className="font-semibold text-deep-espresso hover:underline">
          Owner sign in
        </Link>
      </p>
    </Card>
  );
}
