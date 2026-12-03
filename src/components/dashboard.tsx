'use client';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Area, AreaChart, Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { LayoutDashboard, Store, ChartNoAxesCombined, Award, Trophy, MessageSquare, FileChartColumn, Settings, RefreshCw, LogOut, QrCode, MousePointer2, Star, Search, Plus, CalendarDays } from 'lucide-react';
import BranchManager from './branch-manager';
import GoogleConnection from './google-connection';
import ClearOperationalData from './clear-operational-data';
import BrandLogo from './brand-logo';
import DailyBranchReport from './daily-branch-report';
import GoogleDailyReviews from './google-daily-reviews';
import type { Dashboard as Data, Profile } from '@/lib/types';

const navigation = [
  { name: 'Overview', icon: LayoutDashboard }, { name: 'Branches', icon: Store },
  { name: 'Analytics', icon: ChartNoAxesCombined }, { name: 'Performance Points', icon: Award },
  { name: 'Leaderboard', icon: Trophy }, { name: 'Customer Feedback', icon: MessageSquare },
  { name: 'Reports', icon: FileChartColumn }, { name: 'Settings', icon: Settings }
];
const localDate = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
const chartTooltip = { background: '#1b1c22', border: '1px solid #3b3c45', borderRadius: 12, color: '#fff' };

export default function Dashboard({ profile, setup = false }: { profile: Profile | null; setup?: boolean }) {
  const [view, setView] = useState('Overview');
  useEffect(() => { if (new URLSearchParams(location.search).has('google')) setView('Settings'); }, []);
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [updated, setUpdated] = useState<Date | null>(null);
  const [branch, setBranch] = useState('all');
  const [reviewPeriod, setReviewPeriod] = useState<'daily' | 'monthly'>('daily');
  const [search, setSearch] = useState('');
  const [from, setFrom] = useState(localDate());
  const [to, setTo] = useState(localDate());
  const requestNumber = useRef(0);

  const load = useCallback(async () => {
    if (setup) return;
    const request = ++requestNumber.current;
    setLoading(true);
    try {
      const response = await fetch('/api/dashboard?' + new URLSearchParams({ from, to }), { cache: 'no-store' });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Unable to load dashboard');
      if (request === requestNumber.current) { setData(result); setError(''); setUpdated(new Date()); }
    } catch (failure) {
      if (request === requestNumber.current) setError(failure instanceof Error ? failure.message : 'Unable to load dashboard');
    } finally { if (request === requestNumber.current) setLoading(false); }
  }, [from, to, setup]);
  useEffect(() => { void load(); const timer = setInterval(() => void load(), 30000); return () => { clearInterval(timer); requestNumber.current++; }; }, [load]);

  const allShops = data?.shops || [];
  const shops = allShops.filter(shop => branch === 'all' || shop.id === branch);
  const visibleShops = shops.filter(shop => shop.name.toLowerCase().includes(search.toLowerCase()));
  const sum = (key: 'taps' | 'clicks' | 'points') => shops.reduce((total, shop) => total + Number(shop[key]), 0);
  const knownReviews = shops.filter(shop => shop.review);
  const googleCount = knownReviews.reduce((total, shop) => total + Number(shop.review!.total_reviews), 0);
  const feedback = (data?.feedback || []).filter(item => branch === 'all' || item.shop_id === branch);
  const googleReviewsByDay = useMemo(() => {
    const byDay = new Map<string, number>();
    for (const shop of shops) {
      const history = (data?.snapshots || []).filter(item => item.shop_id === shop.id).sort((a, b) => a.created_at.localeCompare(b.created_at));
      let previous = shop.review_baseline === null ? null : Number(shop.review_baseline);
      for (const snapshot of history) {
        if (snapshot.source === 'google_api') {
          const total = Number(snapshot.total_reviews);
          if (previous !== null) {
            const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date(snapshot.created_at));
            byDay.set(day, (byDay.get(day) || 0) + Math.max(0, total - previous));
          }
          previous = total;
        } else {
          previous = Number(snapshot.total_reviews);
        }
      }
    }
    return [...byDay.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([day, reviews]) => ({ day, reviews }));
  }, [data?.snapshots, shops]);
  const googleReviewIncreaseTotal = googleReviewsByDay.reduce((total, item) => total + item.reviews, 0);
  const metrics = [
    { name: 'Branch visits', value: sum('taps').toLocaleString(), icon: QrCode, note: 'QR & NFC landing visits', color: 'red' },
    { name: 'Google-link clicks', value: sum('clicks').toLocaleString(), icon: MousePointer2, note: 'Customers continuing to Google', color: 'purple' },
    { name: 'Google reviews', value: knownReviews.length ? googleCount.toLocaleString() : '—', icon: Star, note: knownReviews.length ? `Latest totals · ${knownReviews.length}/${shops.length} branches` : 'Awaiting recorded review totals', color: 'amber' },
    { name: 'Active branches', value: shops.filter(shop => shop.active).length.toLocaleString(), icon: Store, note: `${shops.length} branches in this view`, color: 'green' }
  ];
  function preset(value: string) {
    const today = localDate();
    const end = new Date(today + 'T00:00:00Z');
    if (value === 'month') { setFrom(today.slice(0, 8) + '01'); setTo(today); return; }
    if (value === 'yesterday') end.setUTCDate(end.getUTCDate() - 1);
    const start = new Date(end);
    if (value === 'week') start.setUTCDate(start.getUTCDate() - 6);
    if (value === '30days') start.setUTCDate(start.getUTCDate() - 29);
    setFrom(start.toISOString().slice(0, 10)); setTo(end.toISOString().slice(0, 10));
  }

  return <div className="shell premium-dashboard">
    <aside>
      <BrandLogo className="dashboard-logo" label="BRANCH REVIEWS" />
      <p className="sidebar-caption">BRANCH WORKSPACE</p>
      <nav aria-label="Dashboard navigation">{navigation.map(item => <button key={item.name} className={view === item.name ? 'selected' : ''} onClick={() => setView(item.name)} aria-current={view === item.name ? 'page' : undefined}><item.icon size={18} /><span>{item.name}</span></button>)}</nav>
      <div className="sidebar-summary"><span className="live-dot" />Auto-refresh every 30 seconds<small>{allShops.length} branches connected</small></div>
      <footer><div className="admin-avatar">{(profile?.full_name || 'Admin').slice(0, 1)}</div><div>{profile?.full_name || 'Workspace setup'}<small>{profile?.role === 'super_admin' ? 'Administrator' : 'Branch account'}</small></div></footer>
    </aside>
    <main>
      <header><div className="breadcrumb">Workspace <span>/</span> <strong>{view}</strong></div><div className="header-actions"><span className="updated-label">{updated ? `Updated ${updated.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Kolkata' })} IST` : 'Connecting…'}</span><button className="icon-button" onClick={() => void load()} disabled={loading} aria-label="Refresh dashboard"><RefreshCw size={17} className={loading ? 'spin' : ''} /></button><button className="sign-out-button" onClick={async () => { const response = await fetch('/api/auth', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'logout' }) }); if (response.ok) location.href = '/login'; else setError('Unable to sign out. Please try again.'); }}><LogOut size={16} /><span>Sign out</span></button></div></header>
      <section className="dashboard-title"><div><p className="eyebrow">CHICK BUCK INSIGHTS</p><h1>{view === 'Overview' ? 'Every branch. One clear view.' : view}</h1><p className="muted">{view === 'Overview' ? 'Follow customer activity and see how your branches are doing.' : 'Explore your branch data for the selected period.'}</p></div>{profile?.role === 'super_admin' && <button className="primary add-branch-button" onClick={() => setView('Branches')}><Plus size={17} />Manage branches</button>}</section>
      <section className="dashboard-filters" aria-label="Review reporting period"><div className="filter-group"><CalendarDays size={17} /><button type="button" className={reviewPeriod === 'daily' ? 'selected' : ''} onClick={() => { setReviewPeriod('daily'); const today = localDate(); setFrom(today); setTo(today); }}>Daily</button><button type="button" className={reviewPeriod === 'monthly' ? 'selected' : ''} onClick={() => { setReviewPeriod('monthly'); const today = localDate(); setFrom(today.slice(0, 8) + '01'); setTo(today); }}>Monthly</button></div><label className="date-filter">From<input type="date" value={from} max={to} onChange={event => setFrom(event.target.value)} /></label><label className="date-filter">To<input type="date" value={to} min={from} onChange={event => setTo(event.target.value)} /></label><select className="branch-filter" aria-label="Filter branch" value={branch} onChange={event => setBranch(event.target.value)}><option value="all">All branches</option>{allShops.map(shop => <option key={shop.id} value={shop.id}>{shop.name}</option>)}</select></section>
      {setup && <div className="notice">Configure Supabase to load branch records.</div>}{error && <div className="notice" role="alert">{error}<button onClick={() => void load()}>Try again</button></div>}
      {view === 'Branches' && <DailyBranchReport shops={allShops} from={from} to={to} canEdit={profile?.role === 'super_admin'} refresh={load} />}
      {view !== 'Branches' && <div className="stats premium-stats" aria-busy={loading}>{metrics.map(metric => <article key={metric.name}><div className="metric-top"><span>{metric.name}</span><div className={`metric-icon ${metric.color}`}><metric.icon size={20} /></div></div><strong>{!data && loading ? '…' : metric.value}</strong><small>{metric.note}</small></article>)}</div>}
      {view === 'Overview' && <GoogleDailyReviews shops={shops} canSync={profile?.role === 'super_admin'} refresh={load} />}
      {view === 'Overview' && <article className="chart-panel review-daily-chart"><div className="panel-heading"><div><h2>Daily Google reviews gained</h2><p>Daily change in Google’s saved review total · Asia/Kolkata</p></div><span className="chart-key"><i className="review-chart-key" />Reviews gained</span></div><div className="dashboard-chart">{googleReviewsByDay.length ? <ResponsiveContainer width="100%" height="100%"><BarChart data={googleReviewsByDay} margin={{ left: -20, right: 12, top: 15, bottom: 0 }}><CartesianGrid vertical={false} stroke="#282a32" strokeDasharray="3 5" /><XAxis dataKey="day" tickFormatter={day => day.slice(5)} stroke="#858995" fontSize={12} tickLine={false} axisLine={false} /><YAxis allowDecimals={false} stroke="#858995" fontSize={12} tickLine={false} axisLine={false} /><Tooltip contentStyle={chartTooltip} /><Bar dataKey="reviews" name="Google reviews gained" fill="#f2b84b" radius={[5, 5, 0, 0]} /></BarChart></ResponsiveContainer> : <div className="chart-empty">Sync Google review totals on more than one day to calculate daily growth.</div>}</div><div className="journey-row"><span>Total Google reviews gained in selected period</span><strong>{googleReviewIncreaseTotal.toLocaleString()}</strong></div></article>}
      {['Overview', 'Analytics'].includes(view) && <div className="dashboard-chart-grid">
        <article className="chart-panel"><div className="panel-heading"><div><h2>{branch === 'all' ? 'Customer visits over time' : 'Branch activity'}</h2><p>{branch === 'all' ? 'Daily visits across all branches · IST' : 'Visits and Google-link clicks in the selected period'}</p></div><span className="chart-key"><i />Visits</span></div><div className="dashboard-chart">{!shops.length ? <div className="chart-empty">Your activity chart will appear when branches are added.</div> : <ResponsiveContainer width="100%" height="100%">{branch === 'all' ? <AreaChart data={data?.daily || []} margin={{ left: -20, right: 12, top: 15, bottom: 0 }}><defs><linearGradient id="visitFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#f34d60" stopOpacity={0.35} /><stop offset="100%" stopColor="#f34d60" stopOpacity={0} /></linearGradient></defs><CartesianGrid vertical={false} stroke="#282a32" strokeDasharray="3 5" /><XAxis dataKey="day" tickFormatter={day => day.slice(5)} stroke="#858995" fontSize={12} tickLine={false} axisLine={false} /><YAxis allowDecimals={false} stroke="#858995" fontSize={12} tickLine={false} axisLine={false} /><Tooltip contentStyle={chartTooltip} /><Area type="monotone" dataKey="taps" name="Visits" stroke="#ff5b6b" strokeWidth={3} fill="url(#visitFill)" /></AreaChart> : <BarChart data={shops} margin={{ left: -20, right: 12, top: 15 }}><CartesianGrid vertical={false} stroke="#282a32" /><XAxis dataKey="name" stroke="#858995" fontSize={12} /><YAxis allowDecimals={false} stroke="#858995" fontSize={12} /><Tooltip contentStyle={chartTooltip} /><Bar dataKey="taps" name="Visits" fill="#f45265" radius={[5, 5, 0, 0]} /><Bar dataKey="clicks" name="Google-link clicks" fill="#9d89ee" radius={[5, 5, 0, 0]} /></BarChart>}</ResponsiveContainer>}</div></article>
        <article className="engagement-panel"><div className="panel-heading"><div><h2>Customer journey</h2><p>Activity in the selected period</p></div><MousePointer2 size={20} /></div><div className="journey-number">{sum('clicks').toLocaleString()}<span>Google-link clicks</span></div><div className="journey-track"><span style={{ width: sum('taps') ? `${Math.min(100, sum('clicks') / sum('taps') * 100)}%` : '0%' }} /></div><div className="journey-row"><span>Landing visits</span><strong>{sum('taps')}</strong></div><div className="journey-row"><span>Google-link clicks</span><strong>{sum('clicks')}</strong></div><div className="journey-row"><span>Private feedback received</span><strong>{feedback.length}{feedback.length === 200 ? '+' : ''}</strong></div><p className="journey-note">A visit or link click does not confirm a submitted Google review.</p></article>
      </div>}
      {view === 'Overview' && <section className="review-growth"><div className="section-heading"><div><h2>Google review totals</h2><p className="muted">Latest saved total · {reviewPeriod === 'daily' ? 'daily view' : 'monthly view'}</p></div></div><div className="table-scroll"><table><thead><tr><th>Branch</th><th>Latest review total</th><th>Source</th><th>Average rating</th><th>Last updated</th></tr></thead><tbody>{shops.map(shop => { return <tr key={shop.id}><td>{shop.name}</td><td>{shop.review?.total_reviews ?? 'Not recorded'}</td><td>{shop.review ? shop.review.source==='google_api' ? 'Google Business API' : 'Manual entry' : '—'}</td><td>{shop.review?.average_rating ? `${shop.review.average_rating} / 5` : '—'}</td><td>{shop.review?.created_at ? new Date(shop.review.created_at).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' }) + ' IST' : 'Not updated'}</td></tr>; })}</tbody></table></div><p className="journey-note">QR visits and Google-link clicks are separate from Google review totals. The dashboard does not calculate confirmed reviews from customer clicks.</p></section>}
      {['Overview', 'Branches', 'Analytics'].includes(view) && <section><div className="section-heading"><div><h2>Branch performance <span className="count-pill">{shops.length}</span></h2><p className="muted">Individual activity for every location</p></div><label className="branch-search"><Search size={17} /><input aria-label="Search branches" placeholder="Search branches…" value={search} onChange={event => setSearch(event.target.value)} /></label></div><div className="shops premium-shops">{visibleShops.map(shop => <article key={shop.id}><div className="branch-card-heading"><div className="branch-icon"><Store size={23} /></div><span className={shop.active ? 'branch-status' : 'branch-status inactive'}>{shop.active ? 'Active' : 'Inactive'}</span></div><h2>{shop.name}</h2><p className="branch-slug">/{shop.slug}</p><div className="branch-main-metrics"><div><strong>{shop.taps}</strong><span>Visits</span></div><div><strong>{shop.clicks}</strong><span>Google clicks</span></div></div><dl><div><dt>Visits today</dt><dd>{shop.taps_today}</dd></div><div><dt>Visits this month</dt><dd>{shop.taps_month}</dd></div><div><dt>Google reviews</dt><dd>{shop.review ? `${shop.review.total_reviews} · ${shop.review.source==='google_api'?'API':'Manual'}` : 'Not recorded'}</dd></div><div><dt>Customer satisfaction</dt><dd>{shop.satisfaction ? `${shop.satisfaction} / 5` : 'No feedback yet'}</dd></div></dl><button className="branch-details-button" onClick={() => { setBranch(shop.id); setView('Analytics'); window.scrollTo({ top: 0, behavior: 'smooth' }); }}>View branch analytics</button></article>)}</div>{!visibleShops.length && <article className="empty"><Store size={32} /><h2>{search ? 'No matching branches' : 'Your branches will appear here'}</h2><p className="muted">{search ? 'Try a different branch name.' : 'Add your first location in Branches to start tracking activity.'}</p></article>}</section>}
      {view === 'Branches' && profile?.role === 'super_admin' && <BranchManager shops={allShops} cards={data?.cards || []} refresh={load} />}
      {view === 'Customer Feedback' && <section className="feedback-list">{feedback.map(item => <article key={item.id}><div className="panel-heading"><h2>{allShops.find(shop => shop.id === item.shop_id)?.name}</h2><span className="feedback-score"><Star size={16} />{item.rating} / 5</span></div><p>{item.message || 'Rating submitted without a message.'}</p><small>{new Date(item.created_at).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })} IST</small></article>)}{!feedback.length && <article className="empty"><MessageSquare size={30} /><h2>No feedback for this period</h2></article>}</section>}
      {view === 'Performance Points' && <div className="shops">{data?.categories.map(category => <article key={category.id}><Award className="red-text" size={24} /><h2>{category.name}</h2><div className="journey-number">{category.points}<span>maximum internal points</span></div></article>)}</div>}
      {view === 'Leaderboard' && <section>{data?.leaderboard.map(rank => <article className="leaderboard-row" key={rank.id}><span className="rank-badge">{rank.rank}</span><div><h2>{rank.full_name}</h2><p className="muted">{rank.shop_name}</p></div><strong>{rank.points} pts</strong></article>)}{!data?.leaderboard.length && <article className="empty"><Trophy size={30} /><h2>No manager rankings available</h2></article>}</section>}
      {view === 'Reports' && <article className="report-panel"><h2>Branch report</h2><p className="muted">{from} to {to} · Asia/Kolkata</p><div className="table-scroll"><table><thead><tr><th>Branch</th><th>Visits</th><th>Google clicks</th><th>Latest Google total</th><th>Points</th></tr></thead><tbody>{shops.map(shop => <tr key={shop.id}><td>{shop.name}</td><td>{shop.taps}</td><td>{shop.clicks}</td><td>{shop.review?.total_reviews ?? 'Not recorded'}</td><td>{shop.points}</td></tr>)}</tbody></table></div></article>}
      {view === 'Settings' && profile?.role === 'super_admin' && <GoogleConnection shops={allShops} refresh={load} />}
      {view === 'Settings' && <article><h2>Workspace settings</h2><dl><div><dt>Account</dt><dd>{profile?.full_name}</dd></div><div><dt>Reporting time zone</dt><dd>Asia/Kolkata</dd></div><div><dt>Data refresh</dt><dd>Every 30 seconds</dd></div><div><dt>Access</dt><dd>{profile?.role === 'super_admin' ? 'All branches' : 'Assigned branch'}</dd></div></dl></article>}
      {view === 'Settings' && profile?.role === 'super_admin' && <ClearOperationalData refresh={load} />}
      <p className="dashboard-disclosure">Google review counts come from the latest saved Google Business snapshots. QR scans and Google link clicks do not confirm a review submission.</p>
    </main>
  </div>;
}
