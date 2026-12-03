'use client';
import { FormEvent, useState } from 'react';
import { AlertTriangle, Trash2 } from 'lucide-react';

export default function ClearOperationalData({ refresh }: { refresh: () => Promise<void> }) {
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setMessage('');
    try {
      const response = await fetch('/api/admin/clear-data', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password, confirmation }) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Unable to clear activity data');
      setPassword(''); setConfirmation(''); setOpen(false);
      setMessage('Activity and report data cleared. QR codes, branches, and admin accounts were kept.');
      await refresh();
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Unable to clear activity data'); }
    finally { setBusy(false); }
  }

  return <article className="clear-data-panel">
    <div className="clear-data-title"><div><p className="eyebrow">ADMIN ONLY</p><h2>Clear activity data</h2></div><div className="clear-data-icon"><Trash2 size={19} /></div></div>
    <p className="muted">Remove recorded visits, Google review snapshots, private feedback, points, and reports. QR codes and their branch assignments, branches, users, Google connections, settings, performance categories, and audit history stay in place.</p>
    {!open ? <button className="clear-data-button" type="button" onClick={() => { setOpen(true); setMessage(''); }}><Trash2 size={16} />Clear activity data</button> : <form className="clear-data-confirm" onSubmit={submit}>
      <div className="clear-data-warning"><AlertTriangle size={18} /><span>This permanently deletes activity and reporting records. QR codes will remain assigned as they are now. This cannot be undone.</span></div>
      <label>Current administrator password<input type="password" autoComplete="current-password" value={password} onChange={event => setPassword(event.target.value)} required maxLength={128} /></label>
      <label>Type <strong>CLEAR DATA</strong> to confirm<input value={confirmation} onChange={event => setConfirmation(event.target.value)} required autoComplete="off" /></label>
      <div className="clear-data-actions"><button className="clear-data-button" type="submit" disabled={busy || confirmation !== 'CLEAR DATA' || !password}>{busy ? 'Clearing…' : 'Confirm and clear'}</button><button type="button" disabled={busy} onClick={() => { setOpen(false); setPassword(''); setConfirmation(''); }}>Cancel</button></div>
    </form>}
    <p role="status">{message}</p>
  </article>;
}
