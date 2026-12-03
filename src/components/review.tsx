'use client';
import { useEffect, useRef, useState } from 'react';

function ChickenMascot() {
  return <div className="chicken-mascot" role="img" aria-label="Chick Buck chicken mascot"><img src="/chick-buck-mascot-v2.png" alt="" /></div>;
}

export default function Review({ shop, token }: { shop: { name: string; color: string; review_url: string | null }; token: string }) {
  const [message, setMessage] = useState('Opening Google Reviews…');
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    let active = true;

    async function openGoogleReview() {
      if (!shop.review_url) {
        setMessage('The Google review link is being set up. Please check with the shop team.');
        return;
      }
      const track = async (action: 'tap' | 'click') => {
        const response = await fetch('/api/public', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action, token })
        });
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || 'Visit tracking failed');
        return result as { url?: string };
      };

      try { await track('tap'); } catch { /* Continue to Google if visit tracking is unavailable. */ }
      try {
        const result = await track('click');
        if (active && result.url) window.location.replace(result.url);
        else if (active) window.location.replace(shop.review_url!);
      } catch {
        if (active) window.location.replace(shop.review_url!);
      }
    }

    void openGoogleReview();
    return () => { active = false; };
  }, [shop.review_url, token]);

  return <main className="customer-page">
    <header className="customer-brand">
      <img className="customer-logo" src="/chick-buck-logo.png" alt="Chick Buck — The Unique Taste Of Saudi Arabia" />
      <div className="customer-branch">{shop.name}</div>
      <ChickenMascot />
    </header>
    <section className="customer-content">
      <h1>Thank You for<br />Stopping By!</h1>
      <div className="customer-underline" aria-hidden="true" />
      <p className="customer-intro">Your experience matters to us. We’d love to hear your honest thoughts on Google.</p>
      <p role="status" className="customer-status">{message}</p>
      {shop.review_url && <a className="google-review-button" href={shop.review_url}><span>Continue to Google Reviews</span></a>}
      <p className="customer-note">Google may ask you to sign in.</p>
    </section>
  </main>;
}
