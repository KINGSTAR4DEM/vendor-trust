# Vendor Trust

**Check vendor before you cry.** Vendor Trust is a mobile-first, community-led vendor directory and buyer-safety MVP. It supports profile search, private evidence-backed reports, vendor verification review, payment-plan checkout, and non-custodial payment/dispute tracking.

> **Preview mode:** without Supabase credentials, the app uses clearly marked fictional sample profiles. Reports and payment trackers are not sent or saved. A score is not a guarantee, a finding of wrongdoing, or financial advice. Vendor Trust does not hold funds or provide escrow.

## Run locally

Requires Node.js 20.9+ and npm.

```bash
npm ci
cp .env.example .env.local
npm run dev
```

Open `http://localhost:3000`. Leave the Supabase settings blank to explore the preview. Configure the live services below for account creation, vendor search, private reports, payment trackers, and checkout.

```bash
npm run lint
npm run typecheck
npm run build
```

## Deploy from GitHub to Vercel

1. Push this repository to GitHub, sign in to [Vercel](https://vercel.com), choose **Add New → Project**, and import `KINGSTAR4DEM/vendor-trust`.
2. Keep the project root at the repository root and the framework preset as Next.js. Add the environment variables below in **Project Settings → Environment Variables** for Preview and Production as appropriate.
3. Create the Supabase project and apply `supabase/migrations/202612250001_initial.sql` in the Supabase SQL Editor. Enable email/password sign-in in **Authentication → Providers**. For email confirmation, configure your Supabase site URL and redirect allowlist to include the app domain.
4. In Paystack, set the webhook endpoint to `https://YOUR_DOMAIN/api/payments/webhook` and subscribe to `charge.success`. Use test credentials until the full checkout and webhook flow has been verified.
5. Deploy. Add the production domain in Vercel, then set `NEXT_PUBLIC_APP_URL` to the canonical HTTPS URL and redeploy. Add the same URL as the Supabase Auth site URL. Configure DNS using the records Vercel provides.
6. After changing an environment variable, redeploy so the server functions use the new value. Never put a service-role key, payment secret, or AI key in a `NEXT_PUBLIC_` variable.

### Environment variables

| Variable | Where it is used |
| --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase project URL; browser Auth and server API |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Public Supabase Auth key; protected by RLS |
| `SUPABASE_SERVICE_ROLE_KEY` | Server-only database writes, webhook, and private moderation flows; bypasses RLS |
| `IDENTIFIER_HASH_SECRET` | Server-only random secret used to HMAC vendor phone/account-name search identifiers; keep stable and back it up securely |
| `PAYSTACK_SECRET_KEY` | Server-only transaction initialization and webhook signature verification |
| `NEXT_PUBLIC_PAYSTACK_PUBLIC_KEY` | Reserved for a future browser-side Paystack flow; current checkout is initialized server-side and does not expose or need this key |
| `NEXT_PUBLIC_APP_URL` | Canonical HTTPS app URL, used for Paystack return URLs |
| `GEMINI_API_KEY`, `GEMINI_MODEL` | Primary AI summary provider; summaries receive aggregate public counts only |
| `OPENAI_API_KEY`, `OPENAI_MODEL` | Premium fallback AI provider when Gemini is unavailable (default model: `gpt-4o`) |

Generate `IDENTIFIER_HASH_SECRET` with a cryptographically secure random value (for example, `openssl rand -hex 32`). Do not rotate it without a deliberate migration: existing identifier hashes will no longer match. Vendor phone numbers, bank account numbers, and bank account names are HMAC-hashed before database insertion; raw values are not stored. Treat the Supabase service-role, identifier-hash, Paystack, and AI keys as production secrets.

## Supabase and moderation

- Run the SQL migration once in the Supabase SQL Editor. It creates the tables, indexes, RLS policies, search/checkout RPCs, rate-limit buckets, and a private 8 MB `vendor-evidence` storage bucket.
- RLS is enabled on every application table. Browser requests use the public anon key and signed-in user token. Privileged mutations are server-side and validate the Supabase Auth user first.
- Vendor profiles start as `pending` and are not searchable. A moderator reviews ownership before setting a profile `active`; only set `verified_at` after a separate identity review. Active profiles without `verified_at` are explicitly labelled **not verified**.
- Reports require evidence and begin `pending`; they are private to the submitter and moderators. A moderator must review the private evidence, redact personal details, match a vendor, and then approve or reject the report. Set `vendor_id`, `moderation_state`, `moderated_by`, and `moderated_at` only after that review. The public directory only counts approved reports; raw evidence paths are not readable through the public API.
- Supabase Storage policies limit evidence to authenticated owners, supported image/PDF types, and 8 MB. Do not approve unverified allegations as findings of fraud. Keep the vendor's right to reply and clearly distinguish a report from a conclusion.
- The prototype score is intentionally simple: `max(0, 100 - 10 × approved reports)`. It must be reviewed with real moderation and fairness data before relying on it; it is not proof or a recommendation. A moderator can use Supabase's SQL Editor/Table Editor with administrative access for the initial review workflow.
- AI summaries send only aggregate public report/reply counts to Gemini (then OpenAI fallback), never vendor identifiers, submitted narratives, phone numbers, or evidence.

## Paystack and payment records

Plan checkout is initiated by `/api/payments` with a server-side amount allowlist (`₦300`, `₦5,000`, `₦15,000`). A paid check unlocks moderated report narratives and vendor replies for that profile for 24 hours; its public aggregate score/count remains visible before purchase. The webhook verifies Paystack's HMAC-SHA512 signature, checks the expected NGN amount against the stored order, and calls an idempotent database function before granting a check or subscription. The return page also verifies directly with Paystack server-side; the browser redirect is not proof of payment.

The payment tracker is a private record of an agreement and its timeline. It does **not** generate a seller checkout link, hold funds, release funds, or provide escrow/dispute arbitration. Do not market it as escrow. A tracker issue is a record for the parties to follow up on, not a payment reversal.

## PWA and Play Store TWA

The web app includes a web manifest, app icon, production service worker, responsive layout, and offline navigation fallback. Authenticated data and `/api/*` responses are never cached.

To publish an Android Trusted Web Activity (TWA):

1. Deploy the site to the final HTTPS domain and confirm the manifest, icon, and install prompt on Android Chrome.
2. Install [Bubblewrap](https://github.com/GoogleChromeLabs/bubblewrap): `npm install -g @bubblewrap/cli`.
3. Initialize from `https://YOUR_DOMAIN/manifest.webmanifest`, set the Android package ID, app metadata, and final domain, then build/sign the Android app.
4. Publish the signing certificate SHA-256 fingerprint at `https://YOUR_DOMAIN/.well-known/assetlinks.json` with the matching package name and fingerprint. Verify Digital Asset Links and test the signed app on a device.
5. Create the Play Console listing, upload the signed bundle, complete privacy/data-safety and payment-policy declarations, and submit for review. Vendor Trust subscriptions are currently web Paystack checkout; review current Play billing policies before offering digital subscriptions inside a Play-distributed app.

For iPhone/iPad, use Safari's **Share → Add to Home Screen**. The Android TWA flow does not create an iOS app.

## Manual smoke checks

After starting the development server:

- Check layout and horizontal overflow at 375×812, 768×1024, and 1280×900.
- Search the fictional sample profiles, filter by category, open a profile, and confirm the preview warning stays visible.
- Submit the report form without evidence, then with evidence selected; the form must require a file and consent, and preview mode must state that it does not send the report.
- Close and reopen a report form to confirm its text draft is restored from this browser tab. Evidence files are never autosaved.
- Open plans and confirm checkout is explicitly disabled in preview mode.
- With a Supabase test project, create/sign in to an account, submit a vendor profile and report, check that reports remain private/pending, and try another user's evidence URL.
- With Paystack test keys, purchase each plan, replay the signed webhook, and confirm the order/entitlement is applied only once.
