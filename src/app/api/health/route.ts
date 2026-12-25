import { sql } from "drizzle-orm";

import { Db } from "@/server/db";
import { CheckStorage } from "@/server/services/platform";

export const dynamic = "force-dynamic";

export async function GET() {
	const Within = <Data,>(Work: Promise<Data>) => Promise.race([Work, new Promise<never>((_Resolve, Reject) => setTimeout(() => Reject(new Error("timeout")), 3000))]);
	const [Database, Storage] = await Promise.allSettled([Within(Db.execute(sql`select 1`)), Within(CheckStorage())]);
	const IsHealthy = Database.status === "fulfilled" && Storage.status === "fulfilled";
	return Response.json({ status: IsHealthy ? "ok" : "failing", database: Database.status === "fulfilled", storage: Storage.status === "fulfilled" }, { status: IsHealthy ? 200 : 503, headers: { "Cache-Control": "no-store" } });
}
