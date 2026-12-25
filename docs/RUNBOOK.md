# Runbook

## Is it healthy?

| Look at | Tells you |
|---|---|
| `GET /api/health` | 200 when the database answers and the storage folder can be written, otherwise 503 with the failing part |
| `/platform/health` | Connections, disk space, waiting email, failed jobs, errors grouped by message |
| `/platform/subscriptions?show=webhooks` | Payment events that failed or were refused |
| `/platform/signals` | Possible abuse |

## Backup

Two things hold data: the database and the image folder. Back up both, daily, to another machine. Images are only ever added or deleted, never changed, so take the database first.

```sh
pg_dump --format=custom --no-owner --file=neighborly.dump "$DATABASE_URL"
tar --create --gzip --file=storage.tar.gz --directory="$STORAGE_DIR" .
pg_restore --list neighborly.dump | head
```

Backups contain personal data: encrypt them, restrict access, and delete them after 30 days. After a restore, accounts that were deleted since the backup come back. Delete them again. The audit log and support tickets show which ones.

## Restore

Restore into a **new** database first, check it, and then switch `DATABASE_URL`.

```sh
psql "$ADMIN_URL" -c "create database neighborly_restored"
pg_restore --no-owner --exit-on-error --single-transaction --dbname="$RESTORED_URL" neighborly.dump
DATABASE_URL="$RESTORED_URL" npm run db:migrate
psql "$RESTORED_URL" -c "select (select count(*) from \"user\") as people, (select count(*) from posts) as posts, (select max(created_at) from posts) as newest"
tar --extract --gzip --file=storage.tar.gz --directory="$STORAGE_DIR"
```

`ADMIN_URL` is a role that may create databases. These commands were run on December 25, 2026 from a test database into a scratch database: row counts, indexes, and migrations matched, and the image folder was identical. Repeat the exercise every quarter with a real backup and write down how long it takes.

## Migrations

- Create: `npm run db:generate -- --name what_changes`. Read the SQL before committing it.
- Apply: `npm run db:migrate`. It is safe to repeat.
- Keep them additive. Remove a column only in a later release, after no running version reads it.
- `db:migrate` works in two steps. First the SQL files, in one transaction that gives up after waiting 10 seconds for a lock. If it stops with `lock timeout`, nothing changed: run it again at a quieter time. Then `scripts/online.ts` fills new columns 1,000 rows at a time and builds indexes with `create index concurrently`, so people can keep reading and writing.
- Put an index on a big table in `scripts/online.ts` and in `schema.ts`, and take its `CREATE INDEX` line out of the generated SQL. A plain `CREATE INDEX` blocks every write to the table until it is done.
- `search_text` and `search_title` are kept current by triggers and are not in `schema.ts`, so no query returns them by accident. Change the trigger when a searchable column is added.
- Migration 0014 locks `posts`, `events`, `listings`, `help_requests`, `businesses`, `communities`, and `email_outbox` completely, but only for milliseconds, to add columns and triggers. With 100,000 posts and 40,000 other records the whole run took 55 seconds and no write waited longer than 0.2 seconds. The old search indexes are dropped at the end, so the previous version still works, but its search is slow until the new version is up.

## Memory

The image limits the JavaScript heap to 512 MB with `NODE_OPTIONS=--max-old-space-size=512`. Without a limit the process grows to about 1.3 GB, although only 135 to 200 MB are in use after cleanup. Photos are processed outside the heap, so give the container at least 1 GB. Without Docker, set the same variable yourself.

- Restarts with `JavaScript heap out of memory` in the log: raise the value to 768 or 1024 and give the server more memory. If it happens again within hours, look for a leak instead.
- One process uses one CPU core and up to 15 database connections. With more traffic, start one process per core and keep the sum below `max_connections` in PostgreSQL.

## Background jobs

They run every minute, in this order: due posts, reminders, notifications, emails, digests, cleanup. Notifications, emails, and digests keep working for up to 45 seconds each, so a call to `/api/jobs` can take three minutes. Two runs never do the same job at once.

Emails go out in this order: password reset and address confirmation, urgent notices, other emails, digests. An urgent notice to 5,000 people took 12 seconds for push and 36 seconds for email in a test with simulated services (0.1 seconds per push, 0.05 seconds per email). A slow or limited mail provider makes the second number longer.

Numbers in the staff overview and the platform pages can be up to 5 minutes old. Waiting requests, reports, and other work to do are always current.

## Changing a secret

| Secret | Steps |
|---|---|
| `AUTH_SECRET` | Replace and restart. Everybody has to sign in again |
| Database password | `alter role neighborly password '...'`, then update `DATABASE_URL` and restart |
| `STRIPE_SECRET_KEY` | Roll the key in Stripe with an overlap, replace, restart |
| `STRIPE_WEBHOOK_SECRET` | Roll it in Stripe with a 24 hour overlap, replace, restart |
| `CRON_SECRET` | Replace here and in the scheduler |
| `VAPID_*` | Avoid. New keys silently end every push subscription |

## Incidents

Write down the time and what you see before changing anything.

### The site is down
1. `curl -i "$APP_URL/api/health"`. No answer: check the process and the proxy. 503: the body names the failing part.
2. Database: `psql "$DATABASE_URL" -c "select state, count(*) from pg_stat_activity where datname = current_database() group by state"`. Many `active` rows usually mean one slow query. Find it with `select pid, now() - query_start as running, left(query, 120) from pg_stat_activity where state = 'active' order by 2 desc`.
3. Storage: `df -h "$STORAGE_DIR"`.
4. If it began with a release, go back to the previous image.

### Email is not arriving
1. `/platform/health` shows the backlog. The reason is stored: `select error, count(*) from email_outbox where sent_at is null group by error`. By kind: `select priority, count(*) from email_outbox where sent_at is null group by priority` (0 account, 1 urgent, 2 other, 3 digest).
2. Fix `SMTP_URL` and restart. Waiting emails are sent by the job.

### Payments
1. Refused events: read the reason in `/platform/subscriptions?show=webhooks`. "A second subscription" means someone paid twice: cancel and refund the newer one in Stripe.
2. Failed events: Stripe repeats them for three days. After the fix, resend them from Stripe, Developers, Events. An event that was already processed is ignored, so resending is safe.
3. Someone paid and has no paid tools: find the subscription in Stripe, check its metadata (`TargetKind`, `TargetId`), and resend the newest `customer.subscription.updated` event.
4. Never edit the `subscriptions` table by hand. The next event would overwrite it.

### Abuse
1. `/platform/signals`, then the person's page. Suspend with a reason and an end date. The person can read it and appeal.
2. Someone else decides the appeal.
3. Illegal content: remove it through the case in `/platform/escalations`, so the reason, the notice, and the log exist. Threats to life go to the police (158 or 112 in Slovakia).

### Personal data may have leaked
1. Contain it: turn off the affected part or the site. Keep logs. Do not delete evidence.
2. Change `AUTH_SECRET` and every secret that may be known. End all sessions: `delete from session`.
3. Work out whose data, which data, since when. `audit_logs` shows staff access, including every opened user page (`user.viewed`).
4. The controller must notify the data protection authority (in Slovakia, Úrad na ochranu osobných údajov) within 72 hours of becoming aware, unless a risk to people is unlikely. If the risk is high, tell the people affected without delay.
5. Write a review within a week: cause, timeline, what changes.

### A platform account was taken over
Set the role to none in `/platform/users`, or in SQL if no administrator is left, delete their sessions (`delete from session where user_id = '...'`), and read their entries in `/platform/audit`.

## What is deleted automatically

| Data | After |
|---|---|
| Private uploads nobody used, with their files | 48 hours |
| Claim documents | On decision. Any left over, 30 days after it |
| Expired sessions, confirmation links, and rate limits | On expiry, checked hourly |
| Sent emails | 14 days |
| Error logs | 60 days |
| Processed payment events | 90 days |
| Read notifications | 180 days |
| Notifications about deleted things | Hourly |
| Job history | 30 days |
