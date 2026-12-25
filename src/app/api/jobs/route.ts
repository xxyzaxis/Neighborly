import { timingSafeEqual } from "node:crypto";

import { Env } from "@/server/env";
import { RunJobs } from "@/server/jobs";

export async function POST(Request: Request) {
	const Given = Buffer.from(Request.headers.get("authorization") ?? "");
	const Expected = Buffer.from(`Bearer ${Env.CRON_SECRET}`);
	if (!Env.CRON_SECRET || Given.length !== Expected.length || !timingSafeEqual(Given, Expected)) return new Response(null, { status: 401 });
	return Response.json(await RunJobs());
}
