import type { Metadata } from "next";

import { BuildPrivacy } from "@/features/site/legal";
import { LegalPage } from "@/features/site/legal-page";
import { PageMeta } from "@/features/site/metadata";
import { GetT } from "@/server/i18n";

export async function generateMetadata(): Promise<Metadata> {
	const T = await GetT();
	return PageMeta(T("Privacy policy"), T("What we know about you, why, who sees it, and how to make us forget it."), "/privacy");
}

export default async function PrivacyPage() {
	const T = await GetT();
	return <LegalPage IsDraft Title={T("Privacy policy")} Text={T("What we know about you, why, who sees it, and how to make us forget it.")} Parts={BuildPrivacy(T)} />;
}
