# Decisions

| # | Decision | Why | Alternatives |
|---|---|---|---|
| 1 | Next.js 16 modular monolith | One deployable, server rendering for SEO and speed, services testable without the framework | Separate API: more moving parts for no gain now |
| 2 | Plain PostgreSQL 16 with Drizzle | Constraints, trigram search, advisory locks, and transactions cover feed, search, bookings, and jobs without extra services; portable between hosts | Supabase: convenient but ties auth and policies to one vendor |
| 3 | Authorization in the service layer, not row-level security | One connection role, one readable place, directly tested per service. Row-level security remains a possible second barrier | RLS only |
| 4 | Better Auth | Maintained library for passwords, sessions, verification, and social sign-in; data stays in our database | Hosted identity: cost and personal data leaving the EU |
| 5 | Events, listings, help, issues, and lost items share a companion post | One discussion, one feed, one moderation path | Separate comment systems |
| 6 | Members-only content even in public communities | Prevents scraping of residents; public means anyone may join | Publicly readable feeds |
| 7 | Images re-encoded on upload | Removes GPS metadata and hidden payloads | Keeping originals |
| 8 | Video upload postponed | Safe handling needs transcoding and metadata removal | Accepting raw files with embedded location |
| 9 | Polling while visible instead of websockets | Works on every host; enough for neighborhood message volume | Websocket service |
| 10 | Minimum age 18 at launch | Slovak online consent starts at 16 and rules for minors are moving (see research) | 16+ |
| 11 | Polls labeled informal | Owners' votes have legal form requirements in Slovakia | Pretending to be a legal vote |
| 12 | Property managers and the neighborhood layer are the focus of paid tools | Building-only notice apps in Slovakia are cheap; see docs/research/MARKET.md | Competing on noticeboards |
| 13 | Desktop is a small signed launcher that downloads the app | Owner's requirement | Installers per platform |
| 14 | Hosting on Cloudflare requested by the owner | `neighborly.pages.dev` is already registered; our server needs Node, PostgreSQL, and image storage, so it would run as a Cloudflare Container behind the address, with an outside PostgreSQL and R2. Not chosen: Containers need the $5 per month plan and the owner wants to pay nothing. Look for a free way first | Rewriting for the free Workers runtime: loses image processing (sharp) and needs a large port |
| 15 | Address `neighborly-app.pages.dev`, chosen by the owner | Free; name unused when checked. Cloudflare free servers allow 10 ms of processor time per request and the app needs 39 to 79 ms, so Pages alone can hold only the public website; the full app needs a free server behind it | `neighborly-app.netlify.app` is taken by someone else. Netlify's free allowance is shared with the owner's other site and pauses every site when used up; the demo's database and minute-by-minute jobs would use it steadily |
| 16 | Full demo on Cloudflare only, free: the app in one Durable Object, PostgreSQL (PGlite) in another with its files in the object's SQL storage | Owner asked for Cloudflare SQL and Cloudflare for everything, at no cost. Durable Objects allow 30 s of processor time per request on the free plan. Measured: PGlite with the full schema runs in 24 MB once its fixed memory reservation is lowered and the cache is 1 MB. Free limits stop the service instead of charging | D1: the app has more than 600 PostgreSQL-specific query parts and uses trigram search, row locks, and arrays; a rewrite would discard the tested behavior |
| 17 | Each demo visitor gets a private copy of the demo neighborhood that expires | No strangers' texts or photos shown to others, no real personal data collected, no resets that interrupt people. A copy can be shared by link to try two people together | One shared public demo with moderation |
