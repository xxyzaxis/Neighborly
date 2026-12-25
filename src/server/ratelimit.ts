import "server-only";

import { sql } from "drizzle-orm";

import { Db } from "./db";
import { AppError } from "./errors";

export async function RateLimit(Key: string, Limit: number, WindowSeconds: number) {
	const Rows = await Db.execute<{ count: number }>(sql`
		insert into rate_limits (key, count, reset_at) values (${Key}, 1, now() + make_interval(secs => ${WindowSeconds}))
		on conflict (key) do update set
			count = case when rate_limits.reset_at < now() then 1 else rate_limits.count + 1 end,
			reset_at = case when rate_limits.reset_at < now() then excluded.reset_at else rate_limits.reset_at end
		returning count`);
	if (Rows.rows[0]!.count > Limit) throw new AppError("You are doing that a lot. Wait a little and try again.", "rate_limited");
}
