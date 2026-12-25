import "server-only";

import { notFound } from "next/navigation";

import { AppError } from "@/server/errors";
import { GetT } from "@/server/i18n";
import { RequirePlatform } from "@/server/permissions";
import { RequirePageViewer } from "@/server/session";

export type Search = Promise<Record<string, string | undefined>>;

export async function OpenPlatform(Needed: "support" | "moderator" | "admin") {
	const [Viewer, T] = await Promise.all([RequirePageViewer(), GetT()]);
	try {
		RequirePlatform(Viewer, Needed);
	} catch {
		notFound();
	}
	return { Viewer, T };
}

export async function OrNotFound<Data>(Work: Promise<Data>) {
	return Work.catch((Caught) => {
		if (Caught instanceof AppError && Caught.Code === "not_found") notFound();
		throw Caught;
	});
}
