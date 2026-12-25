# Neighborly

Your neighborhood, finally connected. A local community platform: notices, conversations, events, help, a marketplace, a business directory, and tools for the people who run buildings. Slovak and English.

## Run it
Needs Node 22 and PostgreSQL 16 with the `pg_trgm` and `unaccent` extensions.

```bash
npm install
```

```bash
cp .env.example .env
```

Set `AUTH_SECRET` in `.env`, and `DEMO_MODE=true` if you want the demo neighborhood. Then:

```bash
npm run db:reset
```

```bash
npm run dev
```

`db:reset` deletes everything and loads demo data; it refuses to run unless `DEMO_MODE=true`. For a real installation use `npm run db:migrate` and `npm run places`. Demo accounts such as `martin@demo.neighborly.test` use the password `neighborly-demo`.

## Test it
`npm run typecheck`, `npm test`, and, after `npm run build`, `npm run e2e`.

## Read more
- [Status](docs/STATUS.md): what works, what needs accounts, what is not built
- [Report](docs/REPORT.md): testing rounds and results
- [Launch checklist](docs/CHECKLIST.md)
- [Deployment](docs/DEPLOYMENT.md) and [runbook](docs/RUNBOOK.md)
- [Desktop](docs/DESKTOP.md) and [mobile](docs/MOBILE.md) apps
- [Brief](docs/BRIEF.md), [decisions](docs/DECISIONS.md), [market research](docs/research/MARKET.md), [business model](docs/research/BUSINESS_MODEL.md)

Places: GeoNames, CC BY 4.0. Maps: OpenFreeMap, OpenStreetMap contributors. Demo photos: [credits](docs/DEMO_CREDITS.md).
