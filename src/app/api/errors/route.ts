import { headers } from "next/headers";
import { z } from "zod";

import { LogError } from "@/server/observability";
import { RateLimit } from "@/server/ratelimit";

export async function POST(Request: Request) {
	try {
		await RateLimit(`errors:${(await headers()).get("x-forwarded-for")?.split(",")[0] ?? "direct"}`, 20, 600);
		const Raw = (await Request.text()).slice(0, 20_000);
		const Input = z.object({ Message: z.string().max(2000), Stack: z.string().max(12_000), Path: z.string().max(300) }).parse(JSON.parse(Raw));
		const Failure = new Error(Input.Message);
		Failure.stack = Input.Stack;
		await LogError("browser", Failure, Input.Path);
	} catch {
		return new Response(null, { status: 400 });
	}
	return new Response(null, { status: 204 });
}
