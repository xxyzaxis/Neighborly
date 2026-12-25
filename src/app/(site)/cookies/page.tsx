import type { Metadata } from "next";

import { BuildCookies } from "@/features/site/legal";
import { LegalPage } from "@/features/site/legal-page";
import { PageMeta } from "@/features/site/metadata";
import { GetT } from "@/server/i18n";

export async function generateMetadata(): Promise<Metadata> {
	const T = await GetT();
	return PageMeta(T("Cookies"), T("What we store in your browser and why."), "/cookies");
}

export default async function CookiesPage() {
	const T = await GetT();
	return <LegalPage IsDraft Title={T("Cookies")} Text={T("What we store in your browser and why.")} Parts={BuildCookies(T)} />;
}
