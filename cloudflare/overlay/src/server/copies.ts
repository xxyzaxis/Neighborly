import "server-only";

import { CurrentScope } from "./scope";

export async function PrepareCopy(): Promise<"ready" | "busy"> {
	return CurrentScope().Prepare();
}

export async function ShareAddress(): Promise<string | null> {
	const { ShareToken } = CurrentScope();
	return ShareToken && `/demo/join/${ShareToken}`;
}
