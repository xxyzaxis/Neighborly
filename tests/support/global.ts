import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { Pool } from "pg";

import { BuildIndexes, FillSearchText } from "../../scripts/online";

export default async function Prepare() {
	const Url = process.env.TEST_DATABASE_URL ?? "postgres://neighborly:neighborly@localhost:5432/neighborly_test";
	if (!new URL(Url).pathname.endsWith("_test")) throw new Error("Tests only run against a database whose name ends in _test");
	const Connection = new Pool({ connectionString: Url });
	await Connection.query("drop schema if exists public cascade; drop schema if exists drizzle cascade; create schema public; create extension if not exists pg_trgm; create extension if not exists unaccent");
	await migrate(drizzle(Connection), { migrationsFolder: "./drizzle" });
	await FillSearchText(Connection);
	await BuildIndexes(Connection);
	await Connection.end();
}
