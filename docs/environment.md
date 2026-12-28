# Environment

Secrets live in `.env.local` (gitignored) locally and in Vercel project settings for Production + Preview. Adding a key means mirroring it here and raising it with the founder first.

| Key | Purpose |
| --- | --- |
| `SHOPIFY_STORE_DOMAIN` | `xxx.myshopify.com`. Which store signups are written to |
| `SHOPIFY_CLIENT_ID` | Dev Dashboard app Client ID, **`write_customers` scope only** (Shopify includes reading in it, which the early access email needs) |
| `SHOPIFY_CLIENT_SECRET` | `shpss_…` Client Secret. Exchanged for a 24h Admin API token at request time |
| `DATABASE_URL` | Neon Postgres for the sampling tables. Previews get their own Neon branch |
| `SESSION_SECRET` | iron-session secret for the founder admin cookie, 32+ chars |
| `ADMIN_PASSCODE` | Shared founder passcode for `/admin/login` |
| `MIDTRANS_SERVER_KEY` | Snap transactions and notification signature checks |
| `NEXT_PUBLIC_MIDTRANS_CLIENT_KEY` | Public by design: snap.js `data-client-key` |
| `NEXT_PUBLIC_MIDTRANS_ENV` | `sandbox` or `production`; picks both Midtrans hosts |
| `XENDIT_SECRET_KEY` | Xendit Payment Sessions: create, read, cancel. A test key (`xnd_development_…`) works in test mode, a live key in live mode, on the same host. Server-only |
| `XENDIT_CALLBACK_TOKEN` | Xendit's webhook verification token (Dashboard, Webhook settings, per mode). While either Xendit key is empty, admin refuses to switch a batch to Xendit. Without this token the webhook answers 401; without the secret key it answers 500 (the session cannot be re-read) and Xendit retries |
| `BITESHIP_API_KEY` | Area search, rates, orders |
| `BITESHIP_WEBHOOK_TOKEN` | Secret `?token=` on the Biteship webhook URL (Biteship signs nothing) |
| `SAMPLE_ORIGIN_CONTACT_NAME`, `_PHONE`, `_ADDRESS`, `_AREA_ID`, `_POSTAL_CODE`, `_NOTE` | The BSD office as Biteship origin (all prefixed `SAMPLE_ORIGIN_`) |
| `RESEND_API_KEY`, `SAMPLE_EMAIL_FROM`, `SAMPLE_EMAIL_REPLY_TO` | Sampler emails and the early access email through Resend |
| `BANK_NAME`, `BANK_ACCOUNT_HOLDER`, `BANK_ACCOUNT_NUMBER` | The account bank-transfer samplers pay into (CIMB Niaga, DAYA RAGA INDONESIA, 800207642000). Not secret, server-only |
| `WHATSAPP_NUMBER` | Receives transfer proofs; any local format (`0812…`, `+62…`). Use a test number on Preview. While any of these four is empty, admin refuses to switch a batch to bank transfer |
| `CRON_SECRET` | Vercel Cron sends it as `Authorization: Bearer …`; `/api/cron/feedback-reminders` refuses anything else |

## Site URL

Every absolute URL the site emits (metadata, emails, the Snap finish callback) is built from `SITE_URL` in [site.ts](../src/lib/site.ts), which follows the deployment: `https://www.getwithin.id` in production, the branch host on a Vercel preview, localhost in dev.

Set `NEXT_PUBLIC_SITE_URL` only for a custom staging domain, scoped to that environment and never to Production + Preview together. It is not needed otherwise. The card's QR and the Midtrans, Xendit and Biteship webhook URLs are fixed outside the code.

## Xendit

| Where | `XENDIT_SECRET_KEY` | `XENDIT_CALLBACK_TOKEN` | Xendit dashboard webhook URL for Payment Session events |
| --- | --- | --- | --- |
| Vercel Production | live secret key | live webhook token | Live mode: `https://www.getwithin.id/api/webhooks/xendit` |
| Vercel Preview and staging | test secret key | test webhook token | Test mode: `https://staging.getwithin.id/api/webhooks/xendit` |
| Local `.env.local` | test secret key | test webhook token | none; the status page asks Xendit on load |

Always `www`: the apex `getwithin.id` 308-redirects. The secret key needs permission to create, read and cancel Payment Sessions. Before saving a webhook URL, look at the dashboard's webhook page: Xendit sends each event type to one URL, so if one is already set for Payment Session (or Invoice) events, for example by a Shopify integration, stop and decide with the founder.

## Shopify

- The app lives in the **Dev Dashboard** (`dev.shopify.com/dashboard`): scope `write_customers`, Release the version, Install on the store. In-admin custom apps and static `shpat_` tokens are gone.
- The service exchanges Client ID + Secret for a short-lived token via `POST /admin/oauth/access_token` (`grant_type=client_credentials`) on each write, so there is no static token to store or rotate.
- Never prefix these keys with `NEXT_PUBLIC_`. [shopify-customer.service.ts](../src/services/shopify-customer.service.ts) imports `server-only`, so importing it from a client component is a build error rather than a leaked secret.
- The early access email reads customers' names and emails back. Shopify shares those only with an app that has protected customer data access, and may not on every plan. If it refuses, `/admin/early-access` says so and nothing can be sent.
- The Admin API version is a code constant in that service, not an environment variable.
- Shopify needs a customer metafield definition (`custom.instagram_handle`, single line text). Without it the value still writes but stays invisible in the admin UI.

## Vercel

- Web Analytics must be enabled on the project. Nothing is sent in local dev.
- Vercel runs the `vercel-build` script, which applies migrations before `next build`. A build without `DATABASE_URL`, or with a failing migration, fails and nothing deploys. Local `npm run build` does not migrate.
- The migration runs while the previous deployment still serves traffic, so it must work with the code already live: add first, remove or rename in a later deploy.
- `next.config.ts` is wrapped in `withBotId()`. Locally `checkBotId()` always returns `isBot: false`.
