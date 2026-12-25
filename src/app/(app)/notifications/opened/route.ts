import { RunAction } from "@/server/action";
import { MarkOpened } from "@/server/services/notifications";
import { RequireViewer } from "@/server/session";

export async function POST(Request: Request) {
	if (Request.headers.get("content-type") !== "application/json") return new Response(null, { status: 415 });
	const Input = await Request.json().catch(() => null);
	return Response.json(await RunAction(async () => MarkOpened(await RequireViewer(), Input?.Address)), { headers: { "cache-control": "no-store" } });
}
