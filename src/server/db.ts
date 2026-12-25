import "server-only";

import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";

import { Env } from "./env";
import * as Tables from "./schema";

const Shared = globalThis as unknown as { NeighborlyPool?: Pool };
const Connection = Shared.NeighborlyPool ?? new Pool({ connectionString: Env.DATABASE_URL, max: 15, connectionTimeoutMillis: 5000 });
Shared.NeighborlyPool = Connection;

export const Db = drizzle(Connection, { schema: Tables, casing: "snake_case" });
export type Transaction = Parameters<Parameters<typeof Db.transaction>[0]>[0];
export type Executor = typeof Db | Transaction;
export { Tables };
