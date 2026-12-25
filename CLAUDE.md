# Neighborly

Read `docs/BRIEF.md` (scope), `docs/research/MARKET.md` (market facts), and `docs/STATUS.md` (progress).

## Stack
Next.js 16 App Router, React 19, TypeScript strict, PostgreSQL 16 + Drizzle, Better Auth, Tailwind 4, MapLibre, Vitest, Playwright. Modular monolith.

## Layout
- `src/app`: routes only. `(site)` marketing, `(auth)`, `(app)` signed in. Pages load data and compose; `actions.ts` files are thin `"use server"` wrappers.
- `src/server/services/*.ts`: all business logic. Functions take `Actor: Viewer` first, authorize, validate with Zod, then act in a transaction. No framework calls, so tests call them directly.
- `src/server/*.ts`: core (db, session, permissions, media, notify, plans, ratelimit, audit, jobs, email).
- `src/features/<area>`: UI for an area. `src/ui`: design system. `src/lib`: code shared by server and client.
- `src/i18n/sk/<area>.ts`: Slovak, keyed by the English string.

## Code style (owner's rules)
- Variables, parameters, functions, own object fields, own component props, and database keys are **PascalCase**. Framework names keep their case (`children`, `className`, `useX`, DOM props, route exports, Better Auth tables). Read props through `Props.Name`.
- Tabs. **No comments.** No UPPER_SNAKE_CASE constants. Inline literals; shared label maps live in `src/lib/catalog.ts`.
- Imports grouped by origin, blank line between groups: node, packages, `@/`, relative.
- Booleans `IsX`/`HasX`/`CanX`. Guard clauses. Few helpers; split only when reused. No new dependency without need.
- American English in all UI strings: plain, short, sentence case, no exclamation marks, no em dashes, no emoji.

## Rules that keep it safe
- Authorize on the server in the service, every time: `RequireMember` to read, `RequireWriter` to write, a role argument for staff actions. Content is visible only to active members of its community (public events, public community profiles, and businesses excepted). For a record found by id, check its community and return `not_found` for outsiders.
- Every list query filters by `RemovedAt`, `DeletedAt`, `PublishAt <= now()`, and `NotBlocked`; it is paginated and bounded.
- Never expose email, address, exact home location, or `LastSeenAt` to other people. Never send a whole row to a client component; pick fields.
- Coordinates from residents are rounded to 3 decimals before saving. Community points are approximate.
- User text is rendered as text, never as HTML. External URLs must be http(s).
- Rate limit everything that writes. `Audit` staff actions. Every restriction gives the person a reason and a way to appeal.
- Throw `AppError("English sentence.", code)`; wrap actions in `RunAction`; the client uses `useAction().Run`.

## Text
`T("English")`, `T("Hi {name}", { name })`, `T.Count(N, "{n} reply", "{n} replies")` where Slovak is `"one|few|many"`. Server: `await GetT()`; client: `useT()`. Notification templates and email copy are keys too. `tests/i18n.test.ts` fails on a missing translation. Slovak is formal (vykanie), natural, with correct diacritics.

## Design
Warm and quiet. Tokens in `src/styles/app.css`; never raw colors. Hierarchy from type, spacing, and hairlines: feeds are divided rows, not stacks of cards. Boxes only for things that are objects (a listing, a map preview). Radii `sm/md/lg` only. One primary button per view. Icons: Lucide, 16 to 20 px. Touch targets 44 px on coarse pointers. Every view needs empty, loading (`loading.tsx` with skeletons in the shape of the page), error, and success states, light and dark, from 320 px up. Compose each screen for its content.

## Commands
`npm run dev`, `npm run typecheck`, `npm test`, `npm run db:generate`, `npm run db:migrate`, `npm run db:reset` (demo data), `npm run build`, `npm run e2e`.
