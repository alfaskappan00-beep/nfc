# Google Business Profile integration

This project uses Next.js App Router, Supabase Auth/Postgres, and server-side Google OAuth. The Google connection UI is in **Settings → Google Business connection** and is super-admin-only.

## What it reads

- Google Account Management API lists accounts.
- Business Information API lists accessible locations.
- Google My Business API v4 `accounts.locations.reviews.list` reads `totalReviewCount` and `averageRating`; the server requests one row and discards review details.
- It does not reply to, change, or store individual reviews. A review-link click is never treated as a confirmed review.
- Manual review totals remain available independently of Google sync.

Google API access is not automatic. Google requires a project to request and receive Business Profile API access before use; see its [prerequisites](https://developers.google.com/my-business/content/prereqs) and [basic setup](https://developers.google.com/my-business/content/basic-setup). Google says applicants should manage a verified, active Profile for 60+ days and list the business website on the Profile. Quotas of 0 QPM indicate approval has not been granted.

## Google Cloud setup

1. Use a Google Cloud project controlled by Chick Buck. Request Business Profile API access for the project and wait for approval.
2. Enable Business Profile Account Management, Business Information, and Google My Business API v4 / Reviews APIs in that project after approval.
3. Configure the OAuth consent screen. Add the business owner/administrator who will authorize the Profile as a test user while the consent app is in testing.
4. Create an OAuth **Web application** client. Add the callback URI exactly as listed below. Do not use a browser or mobile client.
5. Use the least-privilege Business Profile OAuth scope: `https://www.googleapis.com/auth/business.manage`.

The redirect URI must be exactly one of:

- Local: `http://localhost:3100/api/google/callback`
- Production: `https://nfc-rouge.vercel.app/api/google/callback`

The local port is 3100 because that is the configured Next.js development port in this project.

## Environment variables

Copy the variable names from `.env.example`. Never paste real secrets into chat or commit them.

| Variable | Purpose |
| --- | --- |
| `GOOGLE_CLIENT_ID` | OAuth Web client ID |
| `GOOGLE_CLIENT_SECRET` | OAuth client secret; server only |
| `GOOGLE_REDIRECT_URI` | Exact callback URL above |
| `GOOGLE_TOKEN_ENCRYPTION_KEY` | Base64 of 32 cryptographically random bytes; encrypts refresh tokens with AES-256-GCM |
| `GOOGLE_BUSINESS_SYNC_SECRET` | Random bearer secret for the optional scheduled endpoint |
| `CRON_SECRET` | Optional Vercel Cron bearer secret; takes precedence when configured |
| `APP_URL` | Origin only, e.g. `http://localhost:3100` or `https://nfc-rouge.vercel.app` |

Create an encryption key locally (do not share its output):

```powershell
[Convert]::ToBase64String([Security.Cryptography.RandomNumberGenerator]::GetBytes(32))
```

Set local values in ignored `.env.local`; set production values in Vercel **Project → Settings → Environment Variables** for Production (and Preview only if you intentionally test there). Redeploy after adding or rotating environment variables. The code still reads the old `TOKEN_ENCRYPTION_KEY` name for compatibility with an existing local setup; use `GOOGLE_TOKEN_ENCRYPTION_KEY` for new configuration. Never set Google secrets with a `NEXT_PUBLIC_` prefix.

## Supabase schema setup

Review and apply `supabase/migrations/006_google_sync_security.sql` through the normal migration process. It adds a unique Google-location mapping index, sync status/history, idempotent daily API snapshot upserts, a server-only scheduled-sync lease, and an atomic mapping function. It does not change branch IDs or QR assignments.

Before applying it, inspect for any existing duplicate Google location mappings; the unique index intentionally fails closed if duplicates need manual review:

```sql
select location_name, array_agg(shop_id) as shops
from public.google_business_profiles
where connected=true
group by location_name
having count(*) > 1;
```

Do not resolve duplicates by automatic reassignment. A super-admin must verify the actual branch/location match first.

## Connect and map branches

1. Sign into the existing dashboard as an active super-admin.
2. Open **Settings**, choose a branch to use as the Google account connection source, then select **Connect Google account**.
3. Sign in with a Google account that owns/manages Chick Buck's verified Profiles and grant access.
4. Load locations, then explicitly confirm the correct location for each existing branch. Each Google location is unique to one branch; reassignments require an explicit confirmation.
5. Sync each mapped branch and verify the latest count and average rating against the Business Profile.
6. Keep manual snapshots as fallback. A failed sync leaves the prior valid snapshot unchanged and displays the failure state.

Disconnect revokes Google OAuth access. If the same authorization is used by multiple branches, all of those branches are disconnected together. Reconnect and remap only after verifying the account.

## Scheduled sync and retention

The endpoint is implemented at `GET /api/google/sync`, authenticated with `Authorization: Bearer <CRON_SECRET>` when set, otherwise `GOOGLE_BUSINESS_SYNC_SECRET`. Vercel Cron sends the `CRON_SECRET` bearer header when that variable is set. It syncs only confirmed active mappings, uses a lease to avoid overlapping scheduled invocations, and keeps one latest Google aggregate per branch per IST date. It also removes Google API aggregate snapshots and successful sync records older than 30 days. Manual records are retained separately.

To enable later, set a high-entropy `CRON_SECRET` in Vercel and add this optional schedule to `vercel.json` (Vercel invokes the GET route):

```json
{
  "crons": [{ "path": "/api/google/sync", "schedule": "30 18 * * *" }]
}
```

The example runs at 18:30 UTC (00:00 India Standard Time). The code change does not add this schedule, so no production cron is activated.

Google's [Business Profile API policies](https://developers.google.com/my-business/content/policies) limit stored API content to temporary storage of no more than 30 calendar days and require it to be stored securely. They prohibit using stored API content to manipulate or aggregate it. This integration discards review text and retains only the API-provided branch aggregate temporarily. Schedule this authenticated cleanup/sync endpoint at least daily before relying on API snapshots; the cron is intentionally not enabled by this code change. Add the schedule only after manual authorization and sync have been verified.

## Security notes

- All Google calls, OAuth exchange, refresh, token decryption, and revocation run on the server.
- OAuth uses a one-time random state value in an HttpOnly, SameSite=Lax cookie, checks the signed-in super-admin again on callback, and rejects expired/mismatched state.
- Refresh tokens use AES-256-GCM with a server-only key. Supabase RLS denies direct access to `google_credentials`, sync history, and the sync lease; service-role access is server-side only.
- Mapping, sync, and disconnect endpoints enforce active super-admin identity. Mapping is validated against the connected account's accessible locations and has database uniqueness protection against races.
- Sync failures are stored as coarse error codes, not raw upstream bodies. Secrets and tokens are not logged or returned to the browser.
- Access and OAuth grants can be revoked in Google's account security page. Local disconnect also calls Google's revoke endpoint and removes local token copies.
- Do not describe the integration as security-certified; review the actual Supabase project policies, Vercel variables, Google consent settings, and deployment before enabling it.

## Useful official documentation

- [OAuth for Business Profile APIs](https://developers.google.com/my-business/content/implement-oauth)
- [Account Management API](https://developers.google.com/my-business/reference/accountmanagement/rest)
- [Business Information API locations](https://developers.google.com/my-business/reference/businessinformation/rest/v1/accounts.locations/list)
- [Review data](https://developers.google.com/my-business/content/review-data)
- [Reviews REST resource](https://developers.google.com/my-business/reference/rest/v4/accounts.locations.reviews)
- [Business Profile API policies](https://developers.google.com/my-business/content/policies)

## Verification

Run `npm run typecheck`, `npm test`, and `npm run build` after applying the migration in a non-production Supabase environment. Tests must use mocked Google responses. Do not use production Google credentials or trigger a live sync for automated tests.
