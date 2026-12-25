import "server-only";

import { headers } from "next/headers";

import { Env } from "./env";

export async function GetSocials() {
	const IsEmbedded = (await headers()).get("user-agent")?.includes("NeighborlyApp/") ?? false;
	return {
		Google: !IsEmbedded && Boolean(Env.GOOGLE_CLIENT_ID && Env.GOOGLE_CLIENT_SECRET),
		Apple: !IsEmbedded && Boolean(Env.APPLE_CLIENT_ID && Env.APPLE_CLIENT_SECRET),
	};
}
