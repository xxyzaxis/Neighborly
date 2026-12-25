import { RunAction } from "@/server/action";
import { RemovePushSubscription, SavePushSubscription } from "@/server/services/notifications";
import { RequireViewer } from "@/server/session";

function IsForeign(Request: Request) {
	const Origin = Request.headers.get("origin");
	return Origin !== null && new URL(Origin).host !== Request.headers.get("host");
}

export async function POST(Request: Request) {
	if (IsForeign(Request)) return new Response(null, { status: 403 });
	const Outcome = await RunAction(async () => SavePushSubscription(await RequireViewer(), await Request.json().catch(() => null)));
	return Response.json(Outcome, { status: Outcome.Ok ? 200 : Outcome.Code === "unauthenticated" ? 401 : 400 });
}

export async function DELETE(Request: Request) {
	if (IsForeign(Request)) return new Response(null, { status: 403 });
	const Body = (await Request.json().catch(() => null)) as { endpoint?: unknown } | null;
	const Outcome = await RunAction(async () => RemovePushSubscription(Body?.endpoint));
	return Response.json(Outcome, { status: Outcome.Ok ? 200 : 400 });
}
