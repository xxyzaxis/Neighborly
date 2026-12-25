import "./env";

import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { Pool } from "pg";

import { BuildIndexes, FillSearchText } from "./online";

const Lock = new Pool({ connectionString: process.env.DATABASE_URL, max: 1 });
while (!(await Lock.query<{ ok: boolean }>("select pg_try_advisory_lock(hashtext('neighborly:migrate')) as ok")).rows[0]!.ok) await new Promise((Resolve) => setTimeout(Resolve, 500));
const Connection = new Pool({ connectionString: process.env.DATABASE_URL, options: "-c lock_timeout=10s" });
await Connection.query("create extension if not exists pg_trgm");
await Connection.query("create extension if not exists unaccent");
await migrate(drizzle(Connection), { migrationsFolder: "./drizzle" });
await Connection.end();
const Online = new Pool({ connectionString: process.env.DATABASE_URL, max: 1 });
await FillSearchText(Online);
await BuildIndexes(Online);
await Online.end();
await Lock.end();
console.log("Migrations applied");
