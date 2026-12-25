import { RunAction } from "@/server/action";
import { ReadThread } from "@/server/services/messages";
import { RequireViewer } from "@/server/session";

export async function GET(Request: Request, Context: { params: Promise<{ Id: string }> }) {
	const { Id } = await Context.params;
	const Before = new URL(Request.url).searchParams.get("before") ?? undefined;
	return Response.json(await RunAction(async () => ReadThread(await RequireViewer(), Id, Before)), { headers: { "cache-control": "no-store" } });
}
