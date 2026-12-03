'use client';
import { useEffect, useState } from 'react';
import type { Shop } from '@/lib/types';
type Connection = { configured: boolean; callback: string; sources: { shop_id: string }[]; profiles: { shop_id: string; location_name: string; connected: boolean; connection_status: string; last_synced_at: string | null }[]; syncs: { id:string; shop_id:string; status:string; started_at:string; finished_at:string|null; error_code:string|null }[] };
export default function GoogleConnection({ shops, refresh }: { shops: Shop[]; refresh: () => Promise<void> }) {
  const [connection, setConnection] = useState<Connection | null>(null);
  const [source, setSource] = useState('');
  const [locations, setLocations] = useState<{ name: string; title: string; address: string }[]>([]);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  async function status() {
    const response = await fetch('/api/google');
    const result = await response.json();
    if (!response.ok) throw new Error(result.error);
    setConnection(result);
    setSource(current => current || result.sources[0]?.shop_id || shops[0]?.id || '');
  }
  useEffect(() => {
    const result=new URLSearchParams(location.search).get('google');
    if(result==='connected') setMessage('Google account connected. Load locations and confirm each branch match.');
    else if(result==='failed') setMessage('Google connection was not completed. Check OAuth setup, consent, and try again.');
    status().catch(error => setMessage(error.message));
  }, []);
  async function action(value: object) {
    if ((value as { action?: string }).action === 'map' && !window.confirm('Confirm this Google Business location belongs to the selected Chick Buck branch?')) return;
    setBusy(true); setMessage('');
    try {
      const response = await fetch('/api/google', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(value) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error);
      if (result.url) { window.location.assign(result.url); return; }
      if (result.locations) { setLocations(result.locations); setMessage(result.locations.length ? 'Choose the matching Google location for each branch.' : 'No Google locations were returned for this account.'); }
      else { await status(); await refresh(); setMessage((value as {action?:string}).action === 'sync' ? 'Review totals synced.' : 'Saved successfully.'); }
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Connection failed'); }
    finally { setBusy(false); }
  }
  return <article><div className="panel-heading"><div><h2>Google Business connection</h2><p>Connect your account once, then match its locations to your branches.</p></div><img src="/google-logo.png" width={25} height={25} alt="Google" /></div>
    {connection && !connection.configured && <div className="notice" style={{ marginTop: 20 }}><p>Google OAuth setup is required. Add these server-only variables in Vercel and redeploy.</p><ul><li>GOOGLE_CLIENT_ID</li><li>GOOGLE_CLIENT_SECRET</li><li>GOOGLE_TOKEN_ENCRYPTION_KEY — base64 encoded 32 random bytes</li></ul><p>Register this exact redirect URI in your Google OAuth web client.</p><code>{connection.callback}</code><p>Enable the Business Profile APIs and obtain API access approval. Use your branch management account as an OAuth test user while the consent app is in testing.</p></div>}
    <label>Account connection branch<select value={source} onChange={event => { setSource(event.target.value); setLocations([]); }}>{shops.map(shop => <option key={shop.id} value={shop.id}>{shop.name}</option>)}</select></label>
    <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', margin: '16px 0' }}><button className="primary" disabled={busy || !source || !connection?.configured} onClick={() => action({ action: 'connect', shop_id: source })}>Connect Google account</button><button disabled={busy || !connection?.sources.some(item => item.shop_id === source)} onClick={() => action({ action: 'locations', source_shop: source })}>Load Google locations</button><button disabled={busy || !connection?.sources.some(item => item.shop_id === source)} onClick={() => { if(window.confirm('Disconnect this Google account? All Chick Buck branches using this account will be disconnected.')) void action({action:'disconnect',source_shop:source}); }}>Disconnect Google account</button></div>
    {shops.map(shop => {
      const profile = connection?.profiles.find(item => item.shop_id === shop.id);
      const recentSync=connection?.syncs.find(item=>item.shop_id===shop.id);
      return <section key={shop.id} style={{ borderTop: '1px solid #30313b', padding: '20px 0' }}><h2>{shop.name}</h2><p className="muted small">{profile?.connected ? `Connected · ${profile.location_name}` : profile?.connection_status==='expired' ? 'Authorization expired · reconnect required' : profile?.connection_status==='unmapped' ? 'Google location match removed' : profile?.connection_status==='disconnected' && profile.location_name ? `Google account disconnected · last location ${profile.location_name}` : 'No Google location matched'}</p>
        {locations.length > 0 && <form onSubmit={event => { event.preventDefault(); const fields = new FormData(event.currentTarget); void action({ action: 'map', shop_id: shop.id, source_shop: source, location_name: fields.get('location') }); }}><label>Google location<select name="location" required defaultValue=""><option value="" disabled>Select this branch’s location</option>{locations.map(location => { const assigned=connection?.profiles.find(profile=>profile.location_name===location.name&&profile.shop_id!==shop.id&&profile.connected); return <option key={location.name} value={location.name} disabled={!!assigned}>{location.title} — {location.address || location.name}{assigned?' (assigned to another branch)':''}</option>; })}</select></label><button disabled={busy}>Save branch match</button></form>}
        {profile?.location_name && <button style={{marginTop:12}} disabled={busy} onClick={() => { if(window.confirm(`Remove the Google location match for ${shop.name}?`)) void action({action:'unmap',shop_id:shop.id}); }}>Remove branch match</button>}
        {profile?.connected && <div style={{ display: 'flex', gap: 12, marginTop: 12 }}><button disabled={busy} onClick={() => action({ action: 'sync', shop_id: shop.id, request_id: crypto.randomUUID() })}>Sync review totals</button></div>}
        {profile?.last_synced_at && <small>Last synced {new Date(profile.last_synced_at).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })} IST</small>}
        {recentSync?.status==='failed' && <p className="notice" role="status">Last sync failed ({recentSync.error_code?.replaceAll('_',' ')}). The last saved review total remains unchanged.</p>}
      </section>;
    })}
    <p role="status">{busy ? 'Working…' : message}</p><p className="muted small">Sync stores only Google’s review total and average rating. It does not store customer review text. Scheduled sync remains disabled until configured.</p>
  </article>;
}
