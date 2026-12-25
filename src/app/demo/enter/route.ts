import { PrepareCopy } from "@/server/copies";
import { Env } from "@/server/env";
import { AppError } from "@/server/errors";
import { LogError } from "@/server/observability";
import { EnterDemo } from "@/server/services/demo";

const Go = (Path: string) => new Response(null, { status: 303, headers: { location: Path, "cache-control": "no-store" } });

export async function POST(Request: Request) {
	if (!Env.PUBLIC_DEMO) return new Response(null, { status: 404 });
	const Origin = Request.headers.get("origin");
	if (Origin && Origin !== "null" && new URL(Origin).host !== Request.headers.get("host")) return new Response(null, { status: 403 });
	const Form = await Request.formData();
	const Language = Form.get("language") === "sk" ? "sk" : "en";
	if ((await PrepareCopy()) === "busy") return Go("/demo/busy");
	try {
		await EnterDemo(String(Form.get("person")), Language);
	} catch (Caught) {
		if (!(Caught instanceof AppError)) await LogError("demo", Caught);
		return Go(Language === "sk" ? "/sk/demo" : "/demo");
	}
	return Go("/home");
}
