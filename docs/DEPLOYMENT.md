# Deployment

One Node.js 22 process, one PostgreSQL 16 database, and one folder for uploaded images. No other service is required to start.

## What has been verified

| Item | State |
|---|---|
| Migrations on an empty and on a restored database | Run |
| Backup and restore (see RUNBOOK) | Run against a scratch database |
| `/api/health`, `/api/stripe` | Run and tested |
| Stripe logic | Tested with locally signed events and a fake client. **Not yet run against a real Stripe account** |
| `Dockerfile`, CI workflow | Written, **not yet run**: no Docker daemon or CI runner was available |

## Secrets and settings

Set these as environment variables on the host. Never commit them. `.env.example` lists all of them.

| Name | Needed | Notes |
|---|---|---|
| `DATABASE_URL` | Yes | The role must own the database. `pg_trgm` and `unaccent` are created by the migration |
| `APP_URL` | Yes | Public address with `https://`. Used in emails, sign-in, and payment return links |
| `AUTH_SECRET` | Yes | `openssl rand -base64 32`. Changing it signs everybody out |
| `STORAGE_DIR` | Yes | A persistent folder. The image uses `/data` |
| `CRON_SECRET` | If jobs run from outside | `openssl rand -base64 32` |
| `SMTP_URL`, `EMAIL_FROM` | For email | Without it, emails wait in `email_outbox` and new people cannot confirm their address |
| `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` | For paid plans | Both are needed. Without them the billing pages say paid plans are not open yet |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` | For push | `npx web-push generate-vapid-keys` |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | For Google sign-in | Callback: `APP_URL/api/auth/callback/google` |
| `APPLE_CLIENT_ID`, `APPLE_CLIENT_SECRET` | For Apple sign-in | Callback: `APP_URL/api/auth/callback/apple`. The Apple secret expires after at most six months |
| `ANTHROPIC_API_KEY` | For writing help and translation | Optional |
| `DEMO_MODE` | Never in production | `true` allows seeding, allows a full reset, and turns off sign-in rate limits |

## First deployment with Docker

```sh
docker build --target app --tag neighborly .
docker build --target tools --tag neighborly-tools .
docker run --rm --env-file production.env neighborly-tools
docker run --detach --name neighborly --restart unless-stopped --env-file production.env --volume neighborly-data:/data --publish 127.0.0.1:3000:3000 neighborly
curl --fail http://127.0.0.1:3000/api/health
```

Put a reverse proxy with TLS in front of it (Caddy, nginx, or the host's own). It must pass `Host` and `X-Forwarded-For`, and allow request bodies up to 16 MB for image uploads.

Load the Slovak places once: `docker run --rm --env-file production.env neighborly-tools npm run places`.

## Without Docker

```sh
npm ci
npm run build
npm run db:migrate
npm start
```

## The first platform administrator

Create a normal account and confirm its email. Then run once:

```sh
psql "$DATABASE_URL" -v email="you@example.com" <<< "update profiles set platform_role = 'admin' from \"user\" where \"user\".id = profiles.user_id and \"user\".email = :'email' returning user_id;"
```

Every later role change is made in `/platform/users` and lands in the audit log.

## Background jobs

Every server process runs the jobs once a minute. Database locks keep two processes from doing the same work, so several copies are safe. To run them from outside instead, set `INLINE_JOBS=false` and call the endpoint every minute:

```sh
curl --fail --request POST --header "Authorization: Bearer $CRON_SECRET" "$APP_URL/api/jobs"
```

`npm run jobs` does the same from a checkout.

## Stripe

1. In Stripe, turn on **Stripe Tax** and add the tax registrations. Checkout asks for automatic tax and fails without it.
2. Create the products, prices, and customer portal. Safe to repeat. It changes a price only when `src/lib/plans.ts` changed:
   ```sh
   STRIPE_SECRET_KEY=sk_test_... npx tsx --conditions=react-server scripts/stripe-setup.ts
   ```
   The script reads `.env`, so `DATABASE_URL` and `AUTH_SECRET` must be there too.
3. Add a webhook endpoint for `APP_URL/api/stripe` with these events, and put its signing secret in `STRIPE_WEBHOOK_SECRET`:
   `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `customer.subscription.created`, `customer.subscription.updated`, `customer.subscription.deleted`, `customer.subscription.paused`, `customer.subscription.resumed`, `invoice.paid`, `invoice.payment_failed`.
   Choose the API version that matches the installed `stripe` package.
4. Under Billing, Subscriptions and emails, set failed payments to retry within 14 days and then cancel the subscription. The app keeps paid tools for 14 days after a failed renewal.
5. Go through one full round with test cards before using live keys: buy, upgrade, downgrade, cancel, keep, a failing card (`4000 0000 0000 0341`), and recovery.

Prices are stored as VAT inclusive, so the price on the page is the price people pay.

**Municipal contracts** have no public price. In Stripe, create a price with the metadata `Plan = municipal`, then a subscription with the metadata `TargetKind = community` (or `organization`) and `TargetId = <id>`. The signed event switches the plan on.

## Releasing a new version

1. CI must be green.
2. Take a backup (RUNBOOK).
3. Run the migrations, then start the new version. Migrations are written to be additive, so the old version keeps running meanwhile.
4. Check `/api/health`, then `/platform/health` for new errors.

**Going back:** start the previous image. Do not undo migrations. If a migration itself damaged data, restore the backup.

## Limits to know about

- Uploaded images are on a local folder. Several servers need a shared volume.
- Errors are kept in the database and shown in `/platform/health`. Nothing pages anyone. Point an uptime monitor at `/api/health`.

## Public website only (static, free)
`npm run site` renders the public pages of a running server (`BASE_URL`, default http://localhost:3000) into `dist/site` for the address in `SITE_URL`: English at `/`, Slovak under `/sk/`, without accounts, cookies, or a server. Links that need the app lead to a page that says it is not open yet. Live at https://neighborly-app.pages.dev (project `neighborly-app`). Publish with `npm run site:publish`, which needs `CLOUDFLARE_ACCOUNT_ID` and a token with the single permission Cloudflare Pages: Edit in `CLOUDFLARE_API_TOKEN`. The files travel inside a small worker, because the normal upload needs a second token that a credential proxy replaces. Free plan: 100,000 requests a day.

## Public demo on Cloudflare (free)
Built and tested locally in workerd; see `docs/DECISIONS.md` rows 14 to 17. Three Workers (`neighborly-pictures`, `neighborly-db`, `neighborly-app`) sit behind the Pages project `neighborly-app`. Each visitor gets a private copy that expires after 24 hours without use.

1. `cd cloudflare && npm ci --legacy-peer-deps && npm run build` (needs local PostgreSQL)
2. `node deploy.mjs --dry-run`
3. `CLOUDFLARE_ACCOUNT_ID=... CLOUDFLARE_API_TOKEN=... node deploy.mjs`

The token needs Pages: Edit and the Workers role Admin for all Workers. The role Editor cannot create Workers, only change existing ones ("No access to the specified resource").
Limits set in `deploy.mjs`: 120 new copies a day, 300 alive, 8 per visitor per hour.
