'use client';
import { useState } from 'react';
import BrandLogo from './brand-logo';

export default function AuthForm({ password = false }: { password?: boolean }) {
  const [reset, setReset] = useState(false);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  return <main className="auth-wrap"><section className="auth-card">
    <BrandLogo className="auth-brand" label="BRANCH REVIEW MANAGEMENT" />
    <div className="eyebrow">BRANCH REVIEW MANAGEMENT</div>
    <h1>{password ? 'Set your password' : reset ? 'Reset your password' : 'Welcome back'}</h1>
    <p className="muted">{password ? 'Choose at least 12 characters.' : reset ? 'Enter your username to request a reset link at your registered email.' : 'Sign in to manage your branches and review activity.'}</p>
    <form onSubmit={async event => {
      event.preventDefault();
      setBusy(true);
      setMessage('');
      const fields = new FormData(event.currentTarget);
      try {
        const response = await fetch('/api/auth', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: password ? 'password' : reset ? 'reset' : 'login',
            username: fields.get('username') || undefined,
            password: fields.get('password') || undefined
          })
        });
        const result = await response.json();
        if (!response.ok) throw new Error(result.error);
        if (reset) setMessage('If the account exists, a reset link has been sent to its registered email.');
        else window.location.href = '/';
      } catch (error) {
        setMessage(error instanceof Error ? error.message : 'Unable to sign in');
      } finally { setBusy(false); }
    }}>
      {!password && <label>Username<input name="username" type="text" autoComplete="username" autoCapitalize="none" spellCheck={false} required maxLength={100} placeholder="Enter your username" /></label>}
      {!reset && <label>{password ? 'New password' : 'Password'}<input name="password" type="password" minLength={password ? 12 : 1} maxLength={128} required autoComplete={password ? 'new-password' : 'current-password'} /></label>}
      <button className="button primary" disabled={busy}>{busy ? 'Please wait…' : password ? 'Save password' : reset ? 'Send reset link' : 'Sign in'}</button>
    </form>
    <p role="status">{message}</p>
    {!password && !reset && <p className="auth-session-note">Stay signed in on this device. Sign out when you’re finished.</p>}
    {!password && <button className="text-button" onClick={() => { setReset(!reset); setMessage(''); }}>{reset ? 'Back to sign in' : 'Forgot password?'}</button>}
  </section></main>;
}
