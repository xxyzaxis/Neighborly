import type { Metadata } from "next";

import { AppearanceForm } from "@/features/account/settings";
import { GetT } from "@/server/i18n";
import { RequirePageViewer } from "@/server/session";
import { PageHeader } from "@/ui/display";

export async function generateMetadata(): Promise<Metadata> {
	return { title: (await GetT())("Language and theme") };
}

export default async function AppearancePage() {
	const [Viewer, T] = await Promise.all([RequirePageViewer(), GetT()]);
	return (
		<div className="max-w-2xl">
			<PageHeader Title={T("Language and theme")} Back={{ Href: "/settings", Label: T("Settings") }} />
			<AppearanceForm Theme={Viewer.Theme} />
		</div>
	);
}
