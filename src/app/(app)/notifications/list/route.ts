import { RunAction } from "@/server/action";
import { IsNotificationFilter, ListNotifications } from "@/server/services/notifications";
import { RequireViewer } from "@/server/session";

export async function GET(Request: Request) {
	const Query = new URL(Request.url).searchParams;
	const Filter = Query.get("filter");
	return Response.json(await RunAction(async () => ListNotifications(await RequireViewer(), IsNotificationFilter(Filter) ? Filter : "all", Query.get("before") ?? undefined)), { headers: { "cache-control": "no-store" } });
}
