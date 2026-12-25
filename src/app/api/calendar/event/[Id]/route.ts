import { AppError } from "@/server/errors";
import { ExportEvent } from "@/server/services/events";
import { GetViewer } from "@/server/session";

export async function GET(_Request: Request, Context: { params: Promise<{ Id: string }> }) {
	const { Id } = await Context.params;
	try {
		return new Response(await ExportEvent(await GetViewer(), Id), { headers: { "content-type": "text/calendar; charset=utf-8", "content-disposition": 'attachment; filename="event.ics"', "cache-control": "private, no-store" } });
	} catch (Caught) {
		if (Caught instanceof AppError) return new Response(null, { status: 404 });
		throw Caught;
	}
}
