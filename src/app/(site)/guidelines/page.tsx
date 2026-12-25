import type { Metadata } from "next";

import { BuildGuidelines } from "@/features/site/legal";
import { LegalPage } from "@/features/site/legal-page";
import { PageMeta } from "@/features/site/metadata";
import { GetT } from "@/server/i18n";

export async function generateMetadata(): Promise<Metadata> {
	const T = await GetT();
	return PageMeta(T("Community guidelines"), T("A few rules that apply in every community. Each one can add its own."), "/guidelines");
}

export default async function GuidelinesPage() {
	const T = await GetT();
	return <LegalPage Title={T("Community guidelines")} Text={T("A few rules that apply in every community. Each one can add its own.")} Parts={BuildGuidelines(T)} />;
}
