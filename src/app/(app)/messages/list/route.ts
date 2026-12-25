import { RunAction } from "@/server/action";
import { ListConversations } from "@/server/services/messages";
import { RequireViewer } from "@/server/session";

export async function GET(Request: Request) {
	const Query = new URL(Request.url).searchParams;
	const Filter = Query.get("filter");
	return Response.json(await RunAction(async () => ListConversations(await RequireViewer(), Filter === "unread" || Filter === "requests" ? Filter : "all", Query.get("before") ?? undefined)), { headers: { "cache-control": "no-store" } });
}
