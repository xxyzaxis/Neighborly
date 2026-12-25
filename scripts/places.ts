import "./env";

import { readFileSync } from "node:fs";

import { Pool } from "pg";

const Rows = readFileSync("scripts/data/places-sk.tsv", "utf8").trim().split("\n").map((Line) => Line.split("\t"));
const Connection = new Pool({ connectionString: process.env.DATABASE_URL });
await Connection.query(
	"insert into places (name, region, postal_code, country_code, lat, lng) select n, r, p, 'SK', a, b from unnest($1::text[], $2::text[], $3::text[], $4::float8[], $5::float8[]) as t(n, r, p, a, b) on conflict do nothing",
	[0, 1, 2, 3, 4].map((Column) => Rows.map((Row) => Row[Column])),
);
await Connection.end();
console.log(`${Rows.length} Slovak places available. Data: GeoNames, CC BY 4.0`);
