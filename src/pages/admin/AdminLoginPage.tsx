import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ShieldCheck } from 'lucide-react';
import { Button, Card, TextField, useToast } from '@/components/ui';
import { useAuth } from '@/context/AuthContext';

export function AdminLoginPage() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const navigate = useNavigate();
  const { signIn, isConfigured } = useAuth();
  const { showToast } = useToast();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.includes('@') || password.length < 8) {
      setError('Enter your administrator email and password (minimum 8 characters).');
      return;
    }
    setError('');
    setSubmitting(true);
    const res = await signIn({ email, password });
    setSubmitting(false);

    if (res.error) {
      setError(res.error);
      return;
    }

    showToast({ title: 'Signed in', description: 'Checking portal permissions…' });
    navigate('/admin', { replace: true });
  };

  return (
    <Card className="w-full max-w-md p-8 flex flex-col gap-6">
      <div>
        <p className="text-xs font-semibold text-sage-deep mb-1">Authorized Personnel Only</p>
        <h1 className="font-headline text-3xl text-deep-espresso">Admin sign in</h1>
        <p className="text-sm text-text-muted mt-1">
          Sign in with your verified CafeScape administrator account. Access is enforced strictly by server-side roles.
        </p>
      </div>

      <div className="p-3.5 rounded-[12px] bg-warm-cream/70 border border-outline-soft flex items-start gap-2.5 text-xs text-text-muted leading-relaxed">
        <ShieldCheck className="h-4 w-4 text-deep-espresso shrink-0 mt-0.5" aria-hidden="true" />
        <span>
          Standard customer and café owner accounts are automatically refused access to administrative routes and APIs.
        </span>
      </div>

      {!isConfigured && (
        <div className="p-3.5 rounded-[12px] bg-warm-cream border border-outline-soft text-xs text-text-muted leading-relaxed">
          Configure <code className="font-mono text-deep-espresso">VITE_SUPABASE_URL</code> and{' '}
          <code className="font-mono text-deep-espresso">VITE_SUPABASE_ANON_KEY</code> in{' '}
          <code className="font-mono text-deep-espresso">.env</code> to authenticate live admins.
        </div>
      )}

      <form onSubmit={(e) => void handleSubmit(e)} className="flex flex-col gap-4" noValidate>
        <TextField
          label="Administrator email"
          type="email"
          autoComplete="email"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="admin@cafescape.in"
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
        <Button type="submit" size="lg" isLoading={submitting} className="w-full">
          Sign in to Admin Console
        </Button>
      </form>

      <div className="text-xs text-text-muted text-center flex justify-center gap-4">
        <Link to="/login" className="hover:underline">Customer sign in</Link>
        <span aria-hidden="true">·</span>
        <Link to="/owner/login" className="hover:underline">Owner sign in</Link>
      </div>
    </Card>
  );
}
