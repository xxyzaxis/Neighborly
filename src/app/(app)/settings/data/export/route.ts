import { RunAction } from "@/server/action";
import { StartExport } from "@/server/services/export";
import { RequireViewer } from "@/server/session";

export async function GET(Request: Request) {
	if (Request.headers.get("sec-fetch-site") === "cross-site") return new Response(null, { status: 403 });
	const Outcome = await RunAction(async () => StartExport(await RequireViewer()));
	if (!Outcome.Ok) return Response.json(Outcome, { status: Outcome.Code === "unauthenticated" ? 401 : Outcome.Code === "rate_limited" ? 429 : 400 });
	return new Response(Outcome.Data, { headers: { "content-type": "application/json; charset=utf-8", "content-disposition": `attachment; filename="neighborly-${new Date().toISOString().slice(0, 10)}.json"`, "cache-control": "no-store", "x-content-type-options": "nosniff" } });
}
