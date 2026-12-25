import "server-only";

import { headers } from "next/headers";

export async function ClientAddress() {
	const Incoming = await headers();
	return Incoming.get("x-real-ip") ?? Incoming.get("x-forwarded-for")?.split(",").at(-1)?.trim() ?? "unknown";
}
