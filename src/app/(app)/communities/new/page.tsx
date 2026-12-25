import type { Metadata } from "next";

import { CreateWizard } from "@/features/community/create-wizard";
import { GetT } from "@/server/i18n";
import { GetPlace } from "@/server/services/places";
import { RequirePageViewer } from "@/server/session";
import { LinkButton } from "@/ui/button";
import { BackLink, Notice } from "@/ui/display";

export async function generateMetadata(): Promise<Metadata> {
	return { title: (await GetT())("Start a community") };
}

export default async function NewCommunityPage() {
	const [Viewer, T] = await Promise.all([RequirePageViewer(), GetT()]);
	const Place = await GetPlace(Viewer.PlaceId);
	return (
		<div className="mx-auto max-w-[640px]">
			<BackLink Href="/communities" Label={T("Communities")} />
			{!Viewer.EmailVerified && <Notice Tone="amber" className="mb-5" Action={<LinkButton Size="sm" href="/settings/security">{T("Send it again")}</LinkButton>}>{T("Confirm your email before you start a community. You can already fill in the details.")}</Notice>}
			<CreateWizard Place={Place ? { Id: Place.Id, Name: Place.Name, Region: Place.Region, PostalCode: Place.PostalCode } : null} />
		</div>
	);
}
