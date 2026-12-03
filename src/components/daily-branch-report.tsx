'use client';
import { useState } from 'react';
import { Download, Share2, Save } from 'lucide-react';
import type { Shop } from '@/lib/types';

function xml(value: string | number) {
  return String(value).replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[char]!);
}
function format(value: number) { return new Intl.NumberFormat('en-IN').format(value); }

export default function DailyBranchReport({ shops, from, to, canEdit, refresh }: { shops: Shop[]; from: string; to: string; canEdit: boolean; refresh: () => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [totals, setTotals] = useState<Record<string, string>>({});
  const [ratings, setRatings] = useState<Record<string, string>>({});
  const date = to;

  async function saveCount(shop: Shop) {
    const raw = totals[shop.id] ?? String(shop.review?.total_reviews ?? '');
    const total = Number(raw);
    if (!Number.isInteger(total) || total < 0) { setMessage(`Enter a valid whole-number Google review total for ${shop.name}.`); return; }
    setBusy(true); setMessage('');
    try {
      const rawRating=ratings[shop.id] ?? '';
      const average_rating=rawRating===''?null:Number(rawRating);
      if(average_rating!==null&&(!Number.isFinite(average_rating)||average_rating<1||average_rating>5)){setMessage(`Enter a rating from 1 to 5 for ${shop.name}, or leave it blank.`);return;}
      const response = await fetch('/api/manage', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'snapshot', shop_id: shop.id, total_reviews: total, average_rating, note: 'Google review total recorded manually by Super Admin' }) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Unable to save Google review total');
      await refresh(); setMessage(`${shop.name}: Google review total saved.`);
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Unable to save Google review total'); }
    finally { setBusy(false); }
  }

  async function saveImage() {
    setBusy(true); setMessage('');
    try {
      const response = await fetch('/chick-buck-logo.png');
      if (!response.ok) throw new Error('The Chick Buck logo could not be loaded.');
      const logoBytes = new Uint8Array(await response.arrayBuffer());
      let binary = ''; for (const byte of logoBytes) binary += String.fromCharCode(byte);
      const logo = `data:image/png;base64,${btoa(binary)}`;
      const displayDate = (value: string) => new Date(`${value}T12:00:00+05:30`).toLocaleDateString('en-IN', { day: '2-digit', month: 'long', year: 'numeric', timeZone: 'Asia/Kolkata' });
      const dateLabel = from === to ? displayDate(date) : `${displayDate(from)} – ${displayDate(to)}`;
      const cardHeight = 188; const headerHeight = 270; const footerHeight = 84; const width = 1120; const height = headerHeight + shops.length * (cardHeight + 18) + footerHeight;
      const rows = shops.map((shop, index) => {
        const y = headerHeight + index * (cardHeight + 18);
        const googleDailyReviews = shop.review?.source === 'google_api' && shop.review_baseline !== null
          ? Math.max(0, Number(shop.review.total_reviews) - Number(shop.review_baseline))
          : null;
        const metrics = [
          ['QR SCANS', format(Number(shop.taps) || 0)],
          ['GOOGLE CLICKS', format(Number(shop.clicks) || 0)],
          ['DAILY GOOGLE REVIEWS', googleDailyReviews === null ? 'Baseline needed' : format(googleDailyReviews)],
          ['GOOGLE AVG. RATING', shop.review?.average_rating ? Number(shop.review.average_rating).toFixed(1) + ' / 5' : '—'],
          ['GOOGLE REVIEW TOTAL', shop.review ? `${format(Number(shop.review.total_reviews))} · ${shop.review.source==='google_api'?'Google API':'Manual'}` : 'Not recorded']
        ];
        return `<g><rect x="42" y="${y}" width="1036" height="${cardHeight}" rx="20" fill="#ffffff" stroke="#eadde0" stroke-width="2"/><rect x="42" y="${y}" width="9" height="${cardHeight}" rx="4" fill="#d91f32"/><text x="76" y="${y+48}" fill="#17243d" font-family="Arial,sans-serif" font-size="27" font-weight="700">${xml(shop.name)}</text><text x="76" y="${y+75}" fill="#788399" font-family="Arial,sans-serif" font-size="14">${xml(dateLabel)}</text>${metrics.map(([label,value],i)=>{const x=76+i*198;return `<text x="${x}" y="${y+116}" fill="#8a5260" font-family="Arial,sans-serif" font-size="12" font-weight="700">${xml(label)}</text><text x="${x}" y="${y+153}" fill="#151a24" font-family="Arial,sans-serif" font-size="23" font-weight="700">${xml(value)}</text>`;}).join('')}</g>`;
      }).join('');
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><defs><linearGradient id="red" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#f24451"/><stop offset="1" stop-color="#b90c20"/></linearGradient></defs><rect width="100%" height="100%" fill="#fffafb"/><path d="M0 0h${width}v230c-250 45-460-18-700 8S190 270 0 230z" fill="url(#red)"/><rect x="365" y="24" width="390" height="102" rx="17" fill="#fff"/><image href="${logo}" x="382" y="33" width="356" height="84" preserveAspectRatio="xMidYMid meet"/><text x="${width/2}" y="163" text-anchor="middle" fill="#fff" font-family="Arial,sans-serif" font-size="17" font-weight="700" letter-spacing="4">BRANCH REPORT</text><text x="${width/2}" y="199" text-anchor="middle" fill="#fff1f2" font-family="Arial,sans-serif" font-size="16">${xml(dateLabel)} · Asia/Kolkata</text>${rows || `<text x="${width/2}" y="${headerHeight+80}" text-anchor="middle" fill="#667085" font-family="Arial,sans-serif" font-size="20">No active branches to report</text>`}<text x="${width/2}" y="${height-30}" text-anchor="middle" fill="#8d7780" font-family="Arial,sans-serif" font-size="13">Chick Buck Branch Reviews · Scans and clicks do not confirm a Google review submission</text></svg>`;
      const svgBlob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }); const svgUrl = URL.createObjectURL(svgBlob);
      try {
        const image = new Image(); image.decoding = 'async'; image.src = svgUrl;
        await new Promise<void>((resolve, reject) => { image.onload = () => resolve(); image.onerror = () => reject(new Error('Could not render the report image.')); });
        const canvas = document.createElement('canvas'); canvas.width = width * 2; canvas.height = height * 2;
        const context = canvas.getContext('2d'); if (!context) throw new Error('Image saving is unavailable in this browser.');
        context.scale(2, 2); context.drawImage(image, 0, 0, width, height);
        const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob(value => value ? resolve(value) : reject(new Error('Could not create PNG image.')), 'image/png'));
        const file = new File([blob], `chick-buck-branch-report-${from}-to-${to}.png`, { type: 'image/png' });
        if (navigator.share && navigator.canShare?.({ files: [file] })) { await navigator.share({ files: [file], title: 'Chick Buck branch report' }); setMessage('Report image shared. Choose Photos or Gallery to save it there.'); }
        else { const pngUrl = URL.createObjectURL(blob); const link = document.createElement('a'); link.href = pngUrl; link.download = file.name; link.click(); URL.revokeObjectURL(pngUrl); setMessage('PNG report downloaded to this device.'); }
      } finally { URL.revokeObjectURL(svgUrl); }
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Unable to save report image'); }
    finally { setBusy(false); }
  }

  return <article className="daily-report-panel">
    <div className="panel-heading"><div><h2>Branch report image</h2><p>Optional Chick Buck PNG for all branches using the date or range selected above.</p></div><Share2 size={19} /></div>
    <div className="daily-report-actions"><button className="primary" type="button" onClick={saveImage} disabled={busy}>{busy ? 'Preparing image…' : <><Download size={16} />Save report image</>}</button><span>{from === to ? date : `${from} to ${to}`}</span></div>
    {canEdit && <details className="manual-review-totals"><summary>Super Admin: enter original Google review totals</summary><div className="table-scroll"><table><thead><tr><th>Branch</th><th>Current total and source</th><th>Enter Google total</th><th>Average rating (optional)</th><th>Save</th></tr></thead><tbody>{shops.map(shop => <tr key={shop.id}><td>{shop.name}</td><td>{shop.review ? `${format(Number(shop.review.total_reviews))} · ${shop.review.source==='google_api'?'Google API':'Manual'}` : 'Not recorded'}</td><td><input aria-label={`Google review total for ${shop.name}`} inputMode="numeric" type="number" min="0" step="1" value={totals[shop.id] ?? (shop.review ? String(shop.review.total_reviews) : '')} onChange={event => setTotals(current => ({ ...current, [shop.id]: event.target.value }))} /></td><td><input aria-label={`Google average rating for ${shop.name}`} inputMode="decimal" type="number" min="1" max="5" step="0.01" placeholder="1–5" value={ratings[shop.id] ?? ''} onChange={event => setRatings(current => ({ ...current,[shop.id]:event.target.value }))} /></td><td><button type="button" disabled={busy || (totals[shop.id] ?? '') === ''} onClick={() => void saveCount(shop)}><Save size={15} /> Save total</button></td></tr>)}</tbody></table></div></details>}
    <p className="report-image-message" role="status">{message}</p>
  </article>;
}
