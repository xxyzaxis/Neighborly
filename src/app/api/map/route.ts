import { Env } from "@/server/env";

export function GET() {
	return Response.json({ Light: Env.MAP_STYLE_URL, Dark: Env.MAP_STYLE_DARK_URL }, { headers: { "cache-control": "public, max-age=3600" } });
}
