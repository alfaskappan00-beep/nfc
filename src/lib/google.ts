import 'server-only';
import { timingSafeEqual } from 'node:crypto';
import { z } from 'zod';
import { service } from './supabase';
import { check } from './http';
import { decrypt, encrypt } from './google-crypto';
import { reviewAggregateSchema } from './google-review';

export const callback = () => {
  const base = process.env.APP_URL;
  if (!base) throw new Error('Set APP_URL to the website origin before enabling Google OAuth.');
  const url = new URL(base);
  if (url.username || url.password || (url.protocol !== 'https:' && !(url.protocol === 'http:' && url.hostname === 'localhost'))) throw new Error('APP_URL must be HTTPS, except for local localhost development.');
  const expected=new URL('/api/google/callback', url.origin).toString();
  const configured=process.env.GOOGLE_REDIRECT_URI;
  if(!configured) return expected;
  const redirect=new URL(configured);
  if(redirect.pathname!=='/api/google/callback'||redirect.search||redirect.hash||redirect.username||redirect.password||
    (redirect.protocol!=='https:'&&!(redirect.protocol==='http:'&&redirect.hostname==='localhost'))||
    (process.env.NODE_ENV==='production'&&redirect.origin!==url.origin)) throw new Error('GOOGLE_REDIRECT_URI must be an HTTPS Google callback URL; in production it must match APP_URL.');
  return redirect.toString();
};
export function googleConfigured() {
  return !!(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET && (process.env.GOOGLE_TOKEN_ENCRYPTION_KEY || process.env.TOKEN_ENCRYPTION_KEY));
}
export class GoogleAuthorizationExpired extends Error { constructor() { super('Google authorization expired. Reconnect the account.'); } }
function tokensEqual(left: string, right: string) {
  const a=Buffer.from(left,'utf8'),b=Buffer.from(right,'utf8');
  return a.length===b.length && timingSafeEqual(a,b);
}
export async function storeRefreshToken(fallbackShop: string, nextToken: string, previousCiphertext?: string) {
  const admin=service();
  const rows=previousCiphertext?check(await admin.from('google_credentials').select('shop_id,encrypted_refresh_token')).data||[]:[];
  const shops=(rows as {shop_id:string;encrypted_refresh_token:string}[]).filter(row=>{
    try { return tokensEqual(decrypt(row.encrypted_refresh_token),decrypt(previousCiphertext!)); } catch { return row.encrypted_refresh_token===previousCiphertext; }
  }).map(row=>row.shop_id);
  const encrypted=encrypt(nextToken);
  if(shops.length) check(await admin.from('google_credentials').update({encrypted_refresh_token:encrypted,updated_at:new Date().toISOString()}).in('shop_id',shops));
  else check(await admin.from('google_credentials').upsert({shop_id:fallbackShop,encrypted_refresh_token:encrypted,updated_at:new Date().toISOString()}));
  return shops.length?shops:[fallbackShop];
}
export async function exchange(parameters: Record<string, string>) {
  const response = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST', body: new URLSearchParams({ ...parameters, client_id: process.env.GOOGLE_CLIENT_ID!, client_secret: process.env.GOOGLE_CLIENT_SECRET! }), signal: AbortSignal.timeout(15000)
  });
  if (!response.ok) {
    const body = await response.json().catch(() => ({})) as { error?: string };
    if (body.error === 'invalid_grant') throw new GoogleAuthorizationExpired();
    throw new Error('Google authorization failed. Check the Google OAuth configuration.');
  }
  return z.object({ access_token: z.string(), refresh_token: z.string().optional() }).parse(await response.json());
}
export async function accessToken(shopId: string) {
  const { data } = check(await service().from('google_credentials').select('encrypted_refresh_token').eq('shop_id', shopId).single());
  if (!data) throw new Error('Connect a Google account first');
  try {
    const tokens = await exchange({ grant_type: 'refresh_token', refresh_token: decrypt(data.encrypted_refresh_token) });
    if (tokens.refresh_token) await storeRefreshToken(shopId,tokens.refresh_token,data.encrypted_refresh_token);
    return tokens.access_token;
  } catch (error) {
    if (error instanceof GoogleAuthorizationExpired) check(await service().from('google_business_profiles').update({ connected: false, connection_status: 'expired' }).eq('shop_id', shopId));
    throw error;
  }
}
async function googleGet(url: string, token: string) {
  const response = await fetch(url, { headers: { Authorization: 'Bearer ' + token }, signal: AbortSignal.timeout(15000), cache: 'no-store' });
  if (response.status === 401) throw new GoogleAuthorizationExpired();
  if (response.status === 403) throw new Error('Google Business Profile API access is unavailable. Check project approval, enabled APIs, and location permissions.');
  if (!response.ok) throw new Error('Google Business Profile could not complete the request. Retry later.');
  return response.json();
}
export async function listLocations(shopId: string) {
  const token = await accessToken(shopId);
  const accounts: { name: string }[] = [];
  let page = '';
  do {
    const query = new URLSearchParams({ pageSize: '20', ...(page ? { pageToken: page } : {}) });
    const result = await googleGet('https://mybusinessaccountmanagement.googleapis.com/v1/accounts?' + query, token);
    accounts.push(...z.array(z.object({ name: z.string().regex(/^accounts\/[0-9]+$/) })).parse(result.accounts || []));
    page = result.nextPageToken || '';
  } while (page);
  const locations: { name: string; title: string; address: string }[] = [];
  for (const account of accounts) {
    page = '';
    do {
      const query = new URLSearchParams({ readMask: 'name,title,storefrontAddress', pageSize: '100', ...(page ? { pageToken: page } : {}) });
      const result = await googleGet(`https://mybusinessbusinessinformation.googleapis.com/v1/${account.name}/locations?${query}`, token);
      const rows = z.array(z.object({ name: z.string().regex(/^locations\/[0-9]+$/), title: z.string(), storefrontAddress: z.object({ addressLines: z.array(z.string()).optional(), locality: z.string().optional() }).optional() })).parse(result.locations || []);
      locations.push(...rows.map(row => ({ name: account.name + '/' + row.name, title: row.title, address: [...(row.storefrontAddress?.addressLines || []), row.storefrontAddress?.locality].filter(Boolean).join(', ') })));
      page = result.nextPageToken || '';
    } while (page);
  }
  return locations;
}
export async function runReviewSync(admin: ReturnType<typeof service>, shopId: string, actor: string | null, id: string) {
  check(await admin.from('google_sync_runs').upsert({ id, shop_id: shopId, initiated_by: actor, status: 'started' }, { onConflict: 'id', ignoreDuplicates: true }));
  const old = check(await admin.from('google_sync_runs').select('shop_id,status,total_reviews,average_rating').eq('id', id).single()).data;
  if(!old) throw new Error('Unable to load sync status.');
  if(old.shop_id!==shopId) throw new Error('Sync request ID is already in use.');
  if (old.status === 'success') return { totalReviewCount: old.total_reviews, averageRating: old.average_rating };
  let locationName:string|null=null;
  try {
    const { data: profile } = check(await admin.from('google_business_profiles').select('location_name,connected').eq('shop_id', shopId).single());
    if (!profile?.connected || !/^accounts\/[0-9]+\/locations\/[0-9]+$/.test(profile.location_name)) throw new Error('location_unavailable');
    locationName=profile.location_name;
    const token = await accessToken(shopId);
    const result = await googleGet('https://mybusiness.googleapis.com/v4/' + profile.location_name + '/reviews?pageSize=1', token);
    const aggregate = reviewAggregateSchema.parse(result);
    const date = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
    check(await admin.rpc('complete_google_sync', { p_id: id, p_shop: shopId, p_actor: actor, p_total: aggregate.totalReviewCount, p_rating: aggregate.averageRating ?? null, p_day: date,p_location:locationName }));
    return aggregate;
  } catch (error) {
    const expired = error instanceof GoogleAuthorizationExpired;
    const code = expired ? 'authorization_expired' : error instanceof Error && error.message === 'location_unavailable' ? 'location_unavailable' : 'google_unavailable';
    check(await admin.rpc('fail_google_sync', { p_id: id, p_shop: shopId, p_code: code, p_expired: expired,p_location:locationName }));
    if (error instanceof GoogleAuthorizationExpired) throw error;
    if (code === 'location_unavailable') throw new Error('Match this branch to an accessible Google location first.');
    throw error;
  }
}

export async function purgeGoogleContent(admin: ReturnType<typeof service>) {
  const cutoff = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();
  check(await admin.from('review_snapshots').delete().eq('source','google_api').lt('created_at',cutoff));
  check(await admin.from('google_sync_runs').delete().eq('status','success').lt('finished_at',cutoff));
}

export async function disconnectGoogle(sourceShop: string, actor: string) {
  const admin = service();
  const { data: row } = check(await admin.from('google_credentials').select('encrypted_refresh_token').eq('shop_id', sourceShop).single());
  if (!row) throw new Error('No Google account is connected to this branch.');
  const encrypted = row.encrypted_refresh_token;
  const token = decrypt(encrypted);
  const response = await fetch('https://oauth2.googleapis.com/revoke', {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ token }), signal: AbortSignal.timeout(15000)
  });
  if (!response.ok && response.status !== 400) throw new Error('Google could not revoke access. Local credentials were kept; retry disconnect.');
  const copies=check(await admin.from('google_credentials').select('shop_id,encrypted_refresh_token')).data||[];
  const ids=(copies as {shop_id:string;encrypted_refresh_token:string}[]).filter(item=>{
    try{return tokensEqual(decrypt(item.encrypted_refresh_token),token);}catch{return item.encrypted_refresh_token===encrypted;}
  }).map(item=>item.shop_id);
  if (ids.length) {
    check(await admin.from('google_business_profiles').update({ connected: false, connection_status: 'disconnected' }).in('shop_id', ids));
    check(await admin.from('google_credentials').delete().in('shop_id', ids));
    check(await admin.from('audit_logs').insert({shop_id:sourceShop,actor_id:actor,action:'google_disconnect',entity:'google_business_account',entity_id:sourceShop}));
  }
}
