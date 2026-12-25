import "./env";

import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { Pool } from "pg";

const Connection = new Pool({ connectionString: process.env.DATABASE_URL });
await Connection.query("create extension if not exists pg_trgm");
await Connection.query("create extension if not exists unaccent");
await migrate(drizzle(Connection), { migrationsFolder: "./drizzle" });
await Connection.end();
console.log("Migrations applied");
