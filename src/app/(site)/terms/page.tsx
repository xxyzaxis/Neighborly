import type { Metadata } from "next";

import { BuildTerms } from "@/features/site/legal";
import { LegalPage } from "@/features/site/legal-page";
import { PageMeta } from "@/features/site/metadata";
import { GetT } from "@/server/i18n";

export async function generateMetadata(): Promise<Metadata> {
	const T = await GetT();
	return PageMeta(T("Terms of use"), T("The agreement between you and Neighborly, in plain words."), "/terms");
}

export default async function TermsPage() {
	const T = await GetT();
	return <LegalPage IsDraft Title={T("Terms of use")} Text={T("The agreement between you and Neighborly, in plain words.")} Parts={BuildTerms(T)} />;
}
