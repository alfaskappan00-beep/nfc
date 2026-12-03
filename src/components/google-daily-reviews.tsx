"use client";

import { useCallback, useEffect, useState } from "react";
import { Download, RefreshCw, Star } from "lucide-react";
import type { Shop } from "@/lib/types";

type DailyReview = { shop_id: string; new_reviews: number | null; total_reviews: number | null; average_rating: number | null; synced_at: string | null };
type DailyResponse = { day: string; reviews: DailyReview[] };
const localDate = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());

export default function GoogleDailyReviews({ shops, canSync, refresh }: { shops: Shop[]; canSync: boolean; refresh: () => Promise<void> }) {
  const [selectedDate, setSelectedDate] = useState(localDate);
  const [followToday, setFollowToday] = useState(true);
  const [data, setData] = useState<DailyResponse | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try {
      const response = await fetch("/api/google/daily?date=" + encodeURIComponent(selectedDate), { cache: "no-store" });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Unable to load saved Google reviews.");
      setData(result as DailyResponse);
      setError("");
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Unable to load saved Google reviews.");
    }
  }, [selectedDate]);

  useEffect(() => {
    void load();
    const timer = setInterval(() => {
      if (followToday) {
        const current = localDate();
        setSelectedDate(previous => previous === current ? previous : current);
      }
      void load();
    }, 30000);
    return () => clearInterval(timer);
  }, [load, followToday]);

  async function syncNow() {
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch("/api/google/sync-now", { method: "POST" });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Unable to sync Google reviews.");
      const results = result.results as { ok: boolean }[];
      const succeeded = results.filter(item => item.ok).length;
      await Promise.all([refresh(), load()]);
      setMessage(results.length ? succeeded + " of " + results.length + " connected branches synced." : "No connected Google branches found.");
    } catch (failure) {
      setMessage(failure instanceof Error ? failure.message : "Google review sync failed.");
    } finally {
      setBusy(false);
    }
  }

  const byShop = new Map((data?.reviews || []).map(item => [item.shop_id, item]));
  const counted = shops.map(shop => byShop.get(shop.id)).filter((item): item is DailyReview => !!item && item.new_reviews !== null);
  const totalToday = counted.reduce((sum, item) => sum + (item.new_reviews || 0), 0);
  const isToday = selectedDate === localDate();
  function downloadCsv() {
    if (!data) return;
    const cells = [
      ["Branch", "Date", "New Google reviews", "Google review total", "Google average rating", "Last synced (Asia/Kolkata)"],
      ...shops.map(shop => {
        const item = byShop.get(shop.id);
        return [shop.name, selectedDate, item?.new_reviews ?? "Not synced or baseline unavailable", item?.total_reviews ?? "", item?.average_rating ?? "", item?.synced_at ? new Date(item.synced_at).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" }) + " IST" : ""];
      })
    ];
    const csv = cells.map(row => row.map(value => '"' + String(value).replaceAll('"', '""') + '"').join(",")).join("\r\n");
    const blob = new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "chick-buck-google-reviews-" + selectedDate + ".csv";
    link.click();
    URL.revokeObjectURL(url);
  }

  return <section className="review-growth">
    <div className="section-heading">
      <div><h2>{isToday ? "Today’s Google reviews" : "Saved Google reviews"}</h2><p className="muted">Daily Google totals · Asia/Kolkata · {selectedDate}</p></div>
      <div className="review-daily-actions"><label className="date-filter">Report date<input aria-label="Google review report date" type="date" value={selectedDate} max={localDate()} onChange={event => { setSelectedDate(event.target.value); setFollowToday(event.target.value === localDate()); }} /></label><button type="button" onClick={downloadCsv} disabled={!data}><Download size={16} />Download day CSV</button>{canSync && isToday && <button className="primary" type="button" onClick={() => void syncNow()} disabled={busy}><RefreshCw size={16} className={busy ? "spin" : ""} />{busy ? "Syncing…" : "Sync reviews now"}</button>}</div>
    </div>
    <div className="review-daily-total"><Star size={18} /><strong>{counted.length ? totalToday.toLocaleString() : "—"}</strong><span>{isToday ? "new Google reviews today" : "new Google reviews on " + selectedDate}</span><small>{counted.length}/{shops.length} branches have a saved daily baseline</small></div>
    {error && <p className="notice" role="alert">{error}</p>}
    <div className="table-scroll"><table><thead><tr><th>Branch</th><th>Daily reviews</th><th>Google review total</th><th>Google average rating</th><th>Last synced</th></tr></thead><tbody>{shops.map(shop => {
      const review = byShop.get(shop.id);
      const count = review?.new_reviews === null || !review ? (review?.total_reviews === null || !review ? "Not synced" : "Baseline unavailable") : review.new_reviews.toLocaleString();
      return <tr key={shop.id}><td>{shop.name}</td><td>{count}</td><td>{review?.total_reviews ?? "—"}</td><td>{review?.average_rating ? review.average_rating + " / 5" : "—"}</td><td>{review?.synced_at ? new Date(review.synced_at).toLocaleTimeString("en-IN", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit" }) + " IST" : "—"}</td></tr>;
    })}</tbody></table></div>
    <p className="journey-note">Daily totals are saved by date. The scheduled sync refreshes the current day before midnight; use the date selector to download a previous day. Counts are net changes in Google’s totals.</p>
    <p className="muted small" role="status">{busy ? "Syncing Google Business totals…" : message}</p>
  </section>;
}
