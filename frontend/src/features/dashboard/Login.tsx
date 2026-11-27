import { useState, type FormEvent } from 'react';
import { Button, Callout, Card, TextField } from '@/components/ui';
import { api, unwrap, useAuth, ApiError, DEMO_MODE } from '@/lib/api';

/** Demo sign-in. The credentials are fictional and seeded in local dev only. */
export function Login() {
  const setToken = useAuth((s) => s.setToken);
  const [email, setEmail] = useState('amina@example.com');
  const [password, setPassword] = useState('stillhot-demo');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = unwrap(await api.POST('/api/auth/login', { body: { email, password } }));
      setToken(res.access_token);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not sign in. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="container-page grid grid-cols-1 max-w-5xl gap-6 py-10 md:grid-cols-[1fr_1fr]">
      <div>
        <h1>Family app</h1>
        <p className="mt-3 text-[1.1rem] text-muted">
          A calm view of the kitchens you look after: is the stove idle, cooking or needing attention? Plain-language events, and one tap to reply when
          StillHot asks for help.
        </p>
        <Callout tone="simulated" className="mt-5" title="Demo account">
          You&rsquo;ll sign in as <strong>Amina</strong>, a fictional caregiver. Her three households run on simulated devices.
          {DEMO_MODE ? ' This online demo runs entirely in your browser: nothing you type is sent anywhere.' : null}
        </Callout>
      </div>
      <Card>
        <form onSubmit={submit} className="grid grid-cols-1 gap-4" aria-describedby={error ? 'login-error' : undefined}>
          <h2 className="text-[1.25rem]">Sign in</h2>
          <TextField label="Email" type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required />
          <TextField label="Password" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
          {error ? (
            <p id="login-error" role="alert" className="font-bold text-heat-3">
              {error}
            </p>
          ) : null}
          <Button type="submit" size="lg" loading={busy}>
            Sign in
          </Button>
        </form>
      </Card>
    </div>
  );
}
