import "server-only";

import { cookies, headers } from "next/headers";
import { cache } from "react";

import { MakeT, type Language } from "@/i18n";

import { GetViewer } from "./session";

export const GetLanguage = cache(async (): Promise<Language> => {
	const Viewer = await GetViewer();
	if (Viewer) return Viewer.Language;
	const Chosen = (await cookies()).get("language")?.value;
	if (Chosen === "sk" || Chosen === "en") return Chosen;
	const Preferred = (await headers()).get("accept-language")?.toLowerCase() ?? "";
	return /^(sk|cs)/.test(Preferred) ? "sk" : "en";
});

export const GetT = cache(async () => MakeT(await GetLanguage()));
