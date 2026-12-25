import "server-only";

import { notFound } from "next/navigation";
import { cache } from "react";

import { AppError } from "@/server/errors";
import { GetCommunityPage, GetManagedCommunity } from "@/server/services/communities";
import { RequirePageViewer } from "@/server/session";

async function OrMissing<Data>(Work: Promise<Data>) {
	try {
		return await Work;
	} catch (Caught) {
		if (Caught instanceof AppError && Caught.Code === "not_found") notFound();
		throw Caught;
	}
}

export const LoadCommunity = cache(async (Slug: string) => {
	const Viewer = await RequirePageViewer();
	return { Viewer, ...(await OrMissing(GetCommunityPage(Viewer, Slug))) };
});

export const LoadManaged = cache(async (Slug: string) => {
	const Viewer = await RequirePageViewer();
	return { Viewer, Community: await OrMissing(GetManagedCommunity(Viewer, Slug)) };
});

export function ReadPage(Value: string | string[] | undefined) {
	return Math.min(500, Math.max(0, Math.trunc(Number(Value)) || 0));
}
