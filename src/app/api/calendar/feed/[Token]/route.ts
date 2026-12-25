import { AppError } from "@/server/errors";
import { ReadFeed } from "@/server/services/events";

export async function GET(_Request: Request, Context: { params: Promise<{ Token: string }> }) {
	const { Token } = await Context.params;
	try {
		const Calendar = await ReadFeed(Token);
		if (!Calendar) return new Response(null, { status: 404 });
		return new Response(Calendar, { headers: { "content-type": "text/calendar; charset=utf-8", "cache-control": "private, max-age=900", "x-robots-tag": "noindex", "referrer-policy": "no-referrer" } });
	} catch (Caught) {
		if (Caught instanceof AppError && Caught.Code === "rate_limited") return new Response(null, { status: 429, headers: { "retry-after": "3600" } });
		throw Caught;
	}
}
