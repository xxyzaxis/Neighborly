import type { Metadata } from "next";

import { DetailsForm } from "@/features/business/details-form";
import { GetT } from "@/server/i18n";
import { GetScope } from "@/server/permissions";
import { GetOrigin } from "@/server/services/businesses";
import { RequirePageViewer } from "@/server/session";
import { PageHeader } from "@/ui/display";

export async function generateMetadata(): Promise<Metadata> {
	return { title: (await GetT())("Suggest a business") };
}

export default async function SuggestPage() {
	const [Viewer, T] = await Promise.all([RequirePageViewer(), GetT()]);
	const Scope = await GetScope(Viewer.Id);
	const From = await GetOrigin(Viewer, Scope.Communities, Scope.Active);
	return (
		<div className="mx-auto max-w-xl">
			<PageHeader Back={{ Href: "/directory", Label: T("Directory") }} Title={T("Suggest a business")} Description={T("Your own or one you like. If it is yours, you can claim it on the next page.")} />
			<DetailsForm Center={From ? { ...From } : undefined} />
		</div>
	);
}
