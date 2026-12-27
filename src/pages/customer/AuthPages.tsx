import React, { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { CheckCircle2, MailCheck } from 'lucide-react';
import { Button, Card, TextField, useToast } from '@/components/ui';
import { useAuth } from '@/context/AuthContext';
import { supabase } from '@/services/supabaseClient';

export function LoginPage() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [needsVerify, setNeedsVerify] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const navigate = useNavigate();
  const location = useLocation();
  const { signIn, resendVerificationEmail, isConfigured } = useAuth();
  const { showToast } = useToast();

  const fromPath = (location.state as { from?: string } | null)?.from || '/';
  const safeFrom = fromPath.startsWith('/') && !fromPath.startsWith('//') ? fromPath : '/';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.includes('@') || password.length < 8) {
      setError('Enter a valid email address and a password of at least 8 characters.');
      return;
    }
    setError('');
    setNeedsVerify(false);
    setSubmitting(true);
    const result = await signIn({ email, password });
    setSubmitting(false);

    if (result.error) {
      setError(result.error);
      setNeedsVerify(Boolean(result.needsEmailVerification));
      return;
    }

    showToast({ title: 'Welcome back', description: 'You are signed in.' });
    navigate(safeFrom, { replace: true });
  };

  const handleResend = async () => {
    const res = await resendVerificationEmail(email);
    showToast(
      res.error
        ? { title: 'Could not resend email', description: res.error, variant: 'error' }
        : { title: 'Verification email sent', description: email }
    );
  };

  return (
    <Card className="w-full max-w-md p-8 flex flex-col gap-6">
      <div>
        <h1 className="font-headline text-3xl text-deep-espresso">Sign in</h1>
        <p className="text-sm text-text-muted mt-1">
          Access saved cafés, reviews, and your CafeScape account.
        </p>
      </div>

      {!isConfigured && (
        <div className="p-3.5 rounded-[12px] bg-warm-cream border border-outline-soft text-xs text-text-muted leading-relaxed">
          Supabase environment variables are not set yet. Configure{' '}
          <code className="font-mono text-deep-espresso">VITE_SUPABASE_URL</code> and{' '}
          <code className="font-mono text-deep-espresso">VITE_SUPABASE_ANON_KEY</code> in{' '}
          <code className="font-mono text-deep-espresso">.env</code> to enable live sign-in.
        </div>
      )}

      <form onSubmit={(e) => void handleSubmit(e)} className="flex flex-col gap-4" noValidate>
        <TextField
          label="Email address"
          type="email"
          autoComplete="email"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="you@example.in"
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
          <Button variant="sage" size="sm" onClick={() => void handleResend()}>
            Resend verification email
          </Button>
        )}
        <div className="flex justify-end">
          <Link to="/forgot-password" className="text-xs font-semibold text-sage-deep hover:underline">
            Forgot password?
          </Link>
        </div>
        <Button type="submit" size="lg" isLoading={submitting} className="w-full">
          Sign in
        </Button>
      </form>

      <p className="text-xs text-text-muted text-center">
        New to CafeScape?{' '}
        <Link to="/register" className="font-semibold text-deep-espresso hover:underline">
          Create an account
        </Link>
      </p>
    </Card>
  );
}

export function RegisterPage() {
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
    setError('');
    setSubmitting(true);
    const result = await signUp({ fullName, email, password });
    setSubmitting(false);

    if (result.error) {
      setError(result.error);
      return;
    }

    if (result.needsEmailVerification) {
      setAwaitingVerification(true);
      return;
    }

    showToast({ title: 'Account created', description: 'Welcome to CafeScape.' });
    navigate('/', { replace: true });
  };

  if (awaitingVerification) {
    return (
      <Card className="w-full max-w-md p-8 flex flex-col gap-4 items-center text-center">
        <MailCheck className="h-8 w-8 text-sage-deep" aria-hidden="true" />
        <h1 className="font-headline text-2xl text-deep-espresso">Check your inbox</h1>
        <p className="text-sm text-text-muted leading-relaxed">
          We sent a verification link to <strong>{email}</strong>. Click it to confirm your account before signing in.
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
          <Link to="/login">
            <Button size="sm">Go to sign in</Button>
          </Link>
        </div>
      </Card>
    );
  }

  return (
    <Card className="w-full max-w-md p-8 flex flex-col gap-6">
      <div>
        <h1 className="font-headline text-3xl text-deep-espresso">Create account</h1>
        <p className="text-sm text-text-muted mt-1">
          Join Jaipur’s specialty coffee community. All new accounts start with the Explorer role.
        </p>
      </div>

      {!isConfigured && (
        <div className="p-3.5 rounded-[12px] bg-warm-cream border border-outline-soft text-xs text-text-muted leading-relaxed">
          Configure <code className="font-mono text-deep-espresso">VITE_SUPABASE_URL</code> and{' '}
          <code className="font-mono text-deep-espresso">VITE_SUPABASE_ANON_KEY</code> to enable account registration.
        </div>
      )}

      <form onSubmit={(e) => void handleSubmit(e)} className="flex flex-col gap-4" noValidate>
        <TextField
          label="Full name"
          autoComplete="name"
          required
          value={fullName}
          onChange={(e) => setFullName(e.target.value)}
          placeholder="Ananya Sharma"
        />
        <TextField
          label="Email address"
          type="email"
          autoComplete="email"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="you@example.in"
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
          Create account
        </Button>
      </form>
      <p className="text-xs text-text-muted text-center">
        Already have an account?{' '}
        <Link to="/login" className="font-semibold text-deep-espresso hover:underline">
          Sign in
        </Link>
      </p>
    </Card>
  );
}

export function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [error, setError] = useState('');
  const [sent, setSent] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const { requestPasswordReset } = useAuth();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    const res = await requestPasswordReset(email);
    setSubmitting(false);
    if (res.error) {
      setError(res.error);
      return;
    }
    setSent(true);
  };

  return (
    <Card className="w-full max-w-md p-8 flex flex-col gap-6">
      <div>
        <h1 className="font-headline text-3xl text-deep-espresso">Reset password</h1>
        <p className="text-sm text-text-muted mt-1">
          Enter your email and we will send a recovery link.
        </p>
      </div>
      {sent ? (
        <div className="p-4 rounded-[12px] bg-sage-tint text-sage-deep text-sm">
          If an account exists for <strong>{email}</strong>, a password reset link has been sent.
        </div>
      ) : (
        <form onSubmit={(e) => void handleSubmit(e)} className="flex flex-col gap-4">
          <TextField
            label="Email address"
            type="email"
            autoComplete="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@example.in"
            error={error}
          />
          <Button type="submit" size="lg" isLoading={submitting} className="w-full">
            Send reset link
          </Button>
        </form>
      )}
      <Link to="/login" className="text-xs font-semibold text-deep-espresso text-center hover:underline">
        Return to sign in
      </Link>
    </Card>
  );
}

export function ResetPasswordPage() {
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState(false);
  const { updatePassword } = useAuth();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (password.length < 8) {
      setError('Password must be at least 8 characters long.');
      return;
    }
    if (password !== confirm) {
      setError('Passwords do not match.');
      return;
    }
    setError('');
    setSubmitting(true);
    const res = await updatePassword(password);
    setSubmitting(false);
    if (res.error) {
      setError(res.error);
      return;
    }
    setDone(true);
  };

  if (done) {
    return (
      <Card className="w-full max-w-md p-8 flex flex-col gap-4 items-center text-center">
        <CheckCircle2 className="h-8 w-8 text-sage-deep" aria-hidden="true" />
        <h1 className="font-headline text-2xl text-deep-espresso">Password updated</h1>
        <p className="text-sm text-text-muted">Your new password is active.</p>
        <Link to="/login">
          <Button>Sign in</Button>
        </Link>
      </Card>
    );
  }

  return (
    <Card className="w-full max-w-md p-8 flex flex-col gap-6">
      <div>
        <h1 className="font-headline text-3xl text-deep-espresso">Set new password</h1>
        <p className="text-sm text-text-muted mt-1">Choose a strong password for your account.</p>
      </div>
      <form onSubmit={(e) => void handleSubmit(e)} className="flex flex-col gap-4">
        <TextField
          label="New password"
          type="password"
          autoComplete="new-password"
          required
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
        <TextField
          label="Confirm new password"
          type="password"
          autoComplete="new-password"
          required
          value={confirm}
          onChange={(e) => setConfirm(e.target.value)}
          error={error}
        />
        <Button type="submit" size="lg" isLoading={submitting} className="w-full">
          Update password
        </Button>
      </form>
    </Card>
  );
}

export function AuthCallbackPage() {
  const navigate = useNavigate();
  const [message, setMessage] = useState('Completing verification…');

  useEffect(() => {
    let active = true;
    const finish = async () => {
      if (!supabase) {
        if (active) setMessage('Supabase is not configured.');
        return;
      }
      const { error } = await supabase.auth.getSession();
      if (!active) return;
      if (error) {
        setMessage(`Verification could not be completed: ${error.message}`);
        return;
      }
      navigate('/', { replace: true });
    };
    void finish();
    return () => {
      active = false;
    };
  }, [navigate]);

  return (
    <Card className="w-full max-w-md p-8 text-center flex flex-col gap-3 items-center">
      <h1 className="font-headline text-2xl text-deep-espresso">Verifying account</h1>
      <p className="text-sm text-text-muted">{message}</p>
      <Link to="/login" className="text-xs font-semibold text-deep-espresso hover:underline pt-2">
        Go to sign in
      </Link>
    </Card>
  );
}
