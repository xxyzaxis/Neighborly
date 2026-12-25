import "server-only";

import { notFound } from "next/navigation";

import { AppError } from "@/server/errors";
import { GetScope } from "@/server/permissions";
import { RequirePageViewer } from "@/server/session";

export async function OrNotFound<Data>(Work: Promise<Data>) {
	try {
		return await Work;
	} catch (Caught) {
		if (Caught instanceof AppError && Caught.Code === "not_found") notFound();
		throw Caught;
	}
}

export async function LoadWriterScope(Wanted?: string | string[]) {
	const Viewer = await RequirePageViewer();
	const Scope = await GetScope(Viewer.Id);
	return { Viewer, Communities: Scope.Communities.map(({ Id, Name }) => ({ Id, Name })), CommunityId: Scope.Communities.find((Item) => Item.Id === Wanted)?.Id ?? Scope.Active?.Id ?? Scope.Communities[0]?.Id ?? "" };
}

export function First(Value: string | string[] | undefined) {
	return Array.isArray(Value) ? Value[0] : Value;
}
