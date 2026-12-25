# Performance findings (role: performance)

Setup: built copy `prod` on port 3200, own database `neighborly_perf`: 10,000 users, 200 communities (largest 5,000 members, 33,657 posts), 100,000 posts, 400,000 comments (one thread of 2,005), 20,000 events, 20,000 listings, 300,000 notifications, 100,046 messages, plus 300k reactions, 130k event answers, 5,000 blocks. Postgres defaults (128 MB shared_buffers), 4 shared cores.
Measured user: martin, member of the large community and 8 others. "Server time" = request start to last byte in the Node process. "Fixed" numbers were measured, not estimated: the proposed SQL was swapped in at the pg driver and indexes/columns were created in `neighborly_perf`.
The working tree changed while I tested (221 differing entries by the end). Line numbers are for /home/user/neighborly at the end of the run; I checked that every line cited is still unfixed there. The new code itself was not load tested.
The machine was shared. First pass ran at load 17, the before/after comparison at load 5 to 9. Compare columns, not absolute values.

## Findings

### 1. P1. Password reset email waits behind the digest; the link can expire before it is sent
`src/server/services/delivery.ts:118` takes the oldest 50 emails, whatever they are. Digests are queued at 200 per minute but sent at 50 per minute.
Evidence: with 500 digests queued, a real reset request was sent as email 501, on the 10th job run. 8,020 people are due a digest at this size, so about 160 minutes to drain on scheduled runs alone. The link works for one hour.
Fix (no schema change needed, only bulk mail carries an unsubscribe link):
`order by (unsubscribe_url is not null), created_at limit 50`
and `schema.ts:977`: `index("email_unsent").on(sql`(${Table.UnsubscribeUrl} is not null)`, Table.CreatedAt).where(...)`.
In `SendEmails`, repeat until fewer than 50 are claimed or 45 seconds passed. Ordering fix not run, only reasoned.

### 2. P1. Urgent announcement needs 10 minutes to reach all 5,000 phones and 25 minutes to queue all emails
`delivery.ts:54` (`limit(500)` push) and `:85` (`limit(200)` email) run once a minute.
Evidence: after posting "Water off": run 1 leaves 4,499 push and 4,799 email; push reaches 0 at run 10, email at run 25. Each run takes only 0.3 to 0.7 s, so the caps are the bottleneck. No push keys here, so real push time is not included. Posting itself: 1.28 s, 44 queries.
Fix: in `DeliverNotifications`, loop both functions while they return a full batch and less than 45 s have passed; add `order by max(priority) desc` with `group by user_id` to the query at :85.

### 3. P1. The block check makes the home feed scan every post in the community
`src/server/permissions.ts:72-78`. The `or` inside `not exists` cannot be hashed, so Postgres probes `blocks` once per post and misjudges row counts, then skips the sorted index.
Evidence, EXPLAIN (ANALYZE, BUFFERS), feed query: 354 ms, 189,194 buffers, `SubPlan 1 ... loops=39234`. Fixed: 9.7 ms, 1,988 buffers, index scan on `posts_feed`.
Fix:
```ts
export function NotBlocked(ViewerId: string, AuthorColumn: unknown) {
	return sql`(${AuthorColumn} is null or ${AuthorColumn} <> all(array(select blocked_id from blocks where blocker_id = ${ViewerId} union all select blocker_id from blocks where blocked_id = ${ViewerId})))`;
}
export function NotMuted(ViewerId: string, AuthorColumn: unknown) {
	return sql`(${AuthorColumn} is null or ${AuthorColumn} <> all(array(select muted_id from mutes where muter_id = ${ViewerId})))`;
}
```
No new index needed. The new entrance clause (`ReachesEntrance`) does not spoil it: 10 ms with, 328 ms without the fix.
Effect: see table. Digests: 200 people took 18.5 to 25.3 s, fixed 5.3 to 6.8 s.

### 4. P1. Search misses the 500 ms target for 11 of 31 queries; the worst takes 4.8 s
`src/server/services/search.ts:43` recomputes `fold(title || body)` for each candidate row, and `:182-187` runs a fuzzy match over whole bodies, including the unindexed "recent 1,500" pass.
| Query | Now | Fixed |
|---|---|---|
| bike | 339 | 175 |
| kosacka (no hit) | 1,078 | 213 |
| plumber recommendation | 1,091 | 240 |
| aa | 1,849 | 223 |
| 1 2 3 | 4,212 | 413 |
| six rare words | 4,802 | 498 |
| over 500 ms | 11 of 31 | 0 of 31 |
Fix, together with finding 3:
```sql
alter table posts add search_text text generated always as (fold(title || ' ' || body)) stored, add search_title text generated always as (fold(title)) stored;
create index posts_search on posts using gin (search_text gin_trgm_ops); -- replaces the old posts_search
create index posts_near on posts using gin (search_title gin_trgm_ops);
```
Same `search_text` for events (title, description, venue), listings, help_requests, businesses (name, description), user (name), and a `gin (fold(title) gin_trgm_ops)` index for the first three and on `fold(name)` for businesses. Point `Sources` at the columns and at :184 match `%>` against the title only.
Costs: typos are then only forgiven in titles, not in body text. Adding the posts column took 19 s and locks the table. `select()` without a column list would return the new columns: `HydratePosts` must name its columns.

### 5. P2. Search can use up the database pool
`search.ts:208`: each of up to 7 result types holds its own transaction and connection; the pool has 15 (`db.ts:9`) and no wait limit. Two or three slow searches hold it all.
Evidence: 10 clients, mixed pages: /notifications 44 to 110 ms alone, p50 639 ms, p95 886 ms under that load (CPU also contributes).
Fix: run the types one after another in groups of 3, and set `connectionTimeoutMillis: 5000` on the pool.

### 6. P2. Hourly cleanup of notifications takes 20 s and blocks delivery
`src/server/services/retention.ts:58`. The regular expression `[0-9a-f-]{27}` costs about 20 microseconds a row and is evaluated three times. Changing the join to uuid does not help (19.3 s, tested).
Evidence: 20.8 s on 306,257 rows. In `jobs.ts` retention runs before notifications and emails, so the whole job run took 26 s.
Fix: `substr(href, ${Prefix.length + 1}, 36) as target` and `t.target like '________-____-____-____-____________'` instead of `is not null`. Select-only comparison: 8,438 ms to 308 ms, same 1,478 rows. Move `retention` and `inbox-cleanup` to the end of `Jobs` in `jobs.ts`.

### 7. P2. Missing indexes on foreign keys make deletes slow
Evidence: deleting 500 unused images 12.2 s, with indexes 66 ms. Deleting one listing with 5 comments 304 ms, with indexes 5 ms (262 ms of it in `comments.parent_id`). Account deletion hard-deletes all listings, so a busy seller waits many seconds.
Fix, in `schema.ts` (all seven take 3 MB):
```sql
create index on comments (parent_id) where parent_id is not null;
create index on posts (shared_post_id) where shared_post_id is not null;
create index on messages (media_id) where media_id is not null;
create index on listing_media (media_id);
create index on events (cover_id) where cover_id is not null;
create index on businesses (logo_id) where logo_id is not null;
create index on businesses (cover_id) where cover_id is not null;
```
Lower value, by the same trigger timings for one user: notifications.actor_id 49 ms, events.organizer_id 24 ms, messages.sender_id 21 ms.

### 8. P2. Community administration overview takes 770 ms (1,435 ms at high load)
`src/server/services/community-analytics.ts:61, 69, 70, 85`. `live` copies 33,657 complete posts, and three `count(distinct)` sort 80,000 names.
Fix: `live as materialized (select id, author_id, category, created_at, publish_at, is_official, event_id from posts ...)` (add any column the newer version uses); active members as `(select count(*)::int from members m where m.user_id in (select uid from activity where at > now() - interval '30 days'))`, the same for the earlier period; line 85 `having min(uid) <> max(uid)`.
Evidence: 788 to 459 ms, identical result. Still over 300 ms, and indexes on created_at did not help (429 ms), so also cache the result per community for 5 minutes.

### 9. P2. Platform overview 407 ms, metrics 449 ms
`src/server/services/metrics.ts:15-23` reads all history and then keeps 12 weeks. Adding a lower date bound to each branch gave 330 to 251 ms for the query, identical result. Modest gain: cache for 5 minutes. Staff only.

### 10. P2. Listing page misses LCP: 3.4 s
`src/ui/display.tsx:12`. A phone with a dense screen picks the 1600 px photo (116 KB) for a 390 px slot.
Fix: drop the `1600w` candidate and add `fetchPriority={Props.IsEager ? "high" : undefined}`; the full-screen viewer already asks for 1600 itself. Measured: 3.44 to 2.18 s, photo 55 KB.

### 11. P2. Public landing page misses LCP: 3.4 s
`src/features/site/parts.tsx:39` marks the hero image `loading="lazy"` even with `IsEager`.
Fix: `loading: Props.IsEager ? "eager" : "lazy"` for the phone image only, and preload `/preview/phone-light.webp`. Measured: 3.46 to 2.32 s. Making every hero image eager does not help (3.46 s, 561 KB): the hidden dark and desktop versions download too. Use `<picture>` with `media` for dark and for widths.

### 12. P2. Every visitor downloads the complete Slovak dictionary
`src/i18n/index.ts:1`, imported by `src/i18n/client.tsx`. One chunk of 320 KB, 112 KB compressed, 35 to 42 % of the JavaScript on every route, English users included. It also contains the admin, platform, and marketing texts.
Fix: remove the import from `index.ts`, load it in `LanguageProvider` with `use()` on a module-level `import("./sk")` promise only when the language is `sk`, and let the server pass its own dictionary to `MakeT`. Then split admin, platform, and site into their own route groups. Not built, so not measured.

### 13. P3. Unused downloads
- `src/app/layout.tsx:2,39` preloads Geist Mono (71 KB) on every page; few pages use it. Use `next/font/local` with `preload: false`.
- `src/app/(auth)/layout.tsx:23-24` loads two desktop previews (265 KB) on phones where the panel is hidden. Add `loading="lazy"`.

### 14. P3. One query per row in jobs and repeated lookups in pages
- `listings.ts:298`: 1,504 queries for 500 expired listings (1.3 to 1.7 s). Insert the notices in one statement.
- `delivery.ts:87`: 806 queries for 200 emails. Load people with one `inArray` query.
- `permissions.ts:18`: `FindMembership` runs 3 to 6 times per administration or post page. Wrap it in `cache()` for page reads only; writes must read fresh.

### 15. P3. Memory needs a limit
No leak: 7,055 requests in 5 minutes, heap floor steady at 135 to 199 MB. But resident memory settles at 1.26 GB. On a small server set `NODE_OPTIONS=--max-old-space-size=512` and state it in `docs/DEPLOYMENT.md`.

## Server time, ms (median of 7; target 300)
| Page | Queries | First pass, load 17 | Now | Fixed |
|---|---|---|---|---|
| /home | 34 | 879 | 444 | 149 |
| /home latest | 33 | 247 | 135 | 119 |
| /home following | 37 | 831 | 360 | 184 |
| /c/[big] | 30 | 248 | 79 | 56 |
| /messages | 8 | 247 | 190 | 40 |
| /messages/[5,000 messages] | 13 | 261 | 208 | 61 |
| /notifications/digest | 19 | 418 | 236 | 86 |
| /market | 9 | 290 | 91 | 66 |
| /events | 15 | 241 | 124 | 110 |
| /c/[big]/manage | 22 | 1,435 | 770 | 574 |
| /platform | 11 | 557 | 407 | 335 |
| /platform/metrics | 11 | 622 | 449 | 359 |
First pass, all under 300: /market/[id] 89, /events/[id] 98, /p/[id] 152, /p/[2,005 comments] 182, /discover 194, /discover/map 139, /directory 90, /help 138, /issues 203, /lost 94, /facilities 61, /saved 127, /notifications 109, /settings 95, /u/[id] 87, /c/[big]/members 105, analytics 89, moderation 172, members admin 155. In-list searches 28 to 137.
10 clients at once: 8.7 requests a second, /home p50 1,709 ms; fixed 11.7 a second, p50 1,116 ms. The Node process is then the limit: run one process per core.

## Phone, 4x CPU slowdown, slow 4G, cold cache (median of 3)
| Page | LCP s | Blocking ms | JS KB | Images KB |
|---|---|---|---|---|
| /home | 2.13 | 177 | 310 | 24 |
| /c/[big] | 2.08 | 224 | 322 | 21 |
| /market | 2.20 | 172 | 294 | 153 |
| /market/[id] | **3.40** | 191 | 308 | 135 |
| /events | 2.06 | 172 | 294 | 0 |
| /events/[id] | 2.06 | 195 | 311 | 0 |
| /p/[id] | 2.04 | 215 | 313 | 0 |
| /p/[2,005 comments] | 2.06 | 217 | 313 | 0 |
| /messages | 1.70 | 197 | 292 | 0 |
| /messages/[id] | 2.06 | 662 | 304 | 0 |
| /notifications | 2.11 | 155 | 293 | 0 |
| /search?q=bike | 2.04 | 194 | 294 | 15 |
| /discover | 2.07 | 201 | 290 | 131 |
| /discover/map | 1.98 | 145 | 294 before the map | 0 |
| /create | 1.66 | 207 | 315 | 0 |
| / | **3.39** | 221 | 268 | 227 |
| /login | 1.78 | 126 | 284 | 265 |
| /explore/[slug] | 1.63 | 149 | 264 | 0 |
/home has little margin: a later run at higher load gave 2.51 s. Layout shift: 0 to 0.014 everywhere (good is under 0.1). Slowest interaction 176 ms (feed tab), typing 48 to 152 ms (good is under 200). The map library is loaded only when the map is visible, but the map then appears after about 9 s (266 KB plus a 146 KB worker); tiles were blocked, so real time is longer.

## Keep
Streaming the page shell, paging long threads, resized images, stable layout, map loaded on demand, partial indexes for announcements and highlights.

## Not covered
Real push and SMTP services, map tiles, Slovak on a phone, the newest working-tree code under load, more than 10 clients, a real phone.
Traces, scripts, and generator: performance/ (`rebuild.sh` recreates the database). The server on 3200 is stopped; the database remains, with the test columns and indexes in it.
