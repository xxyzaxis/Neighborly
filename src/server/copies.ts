import "server-only";

export async function PrepareCopy(): Promise<"ready" | "busy"> {
	return "ready";
}

export async function ShareAddress(): Promise<string | null> {
	return null;
}
