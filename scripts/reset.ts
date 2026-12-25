import "./env";

import { execSync } from "node:child_process";

import { Pool } from "pg";

if (process.env.DEMO_MODE !== "true") throw new Error("Refusing to reset: DEMO_MODE is not true. This deletes everything.");
const Connection = new Pool({ connectionString: process.env.DATABASE_URL });
await Connection.query("drop schema if exists public cascade; drop schema if exists drizzle cascade; create schema public");
await Connection.end();
execSync("npm run -s db:migrate && npm run -s db:seed", { stdio: "inherit" });
