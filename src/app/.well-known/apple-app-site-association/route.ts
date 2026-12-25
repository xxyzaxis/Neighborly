import { Env } from "@/server/env";

export const dynamic = "force-dynamic";

export function GET() {
	if (!Env.APPLE_TEAM_ID) return new Response(null, { status: 404 });
	const App = `${Env.APPLE_TEAM_ID}.app.neighborly.ios`;
	return Response.json({ applinks: { details: [{ appIDs: [App], components: [{ "/": "/api/*", exclude: true }, { "/": "/*" }] }] }, webcredentials: { apps: [App] } });
}
