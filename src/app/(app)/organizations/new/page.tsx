import type { Metadata } from "next";

import { OrganizationForm } from "@/features/platform/organization-forms";
import { GetT } from "@/server/i18n";
import { RequirePageViewer } from "@/server/session";
import { PageHeader } from "@/ui/display";

export async function generateMetadata(): Promise<Metadata> {
	return { title: (await GetT())("New organization") };
}

export default async function NewOrganizationPage() {
	await RequirePageViewer();
	const T = await GetT();
	return (
		<div>
			<PageHeader Back={{ Href: "/organizations", Label: T("Organizations") }} Title={T("New organization")} Description={T("Only people you add can see it. Neighborly verifies official organizations by hand.")} />
			<OrganizationForm />
		</div>
	);
}
