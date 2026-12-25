import type { Metadata } from "next";

import { ProfileForm } from "@/features/account/settings";
import { GetT } from "@/server/i18n";
import { GetPlace } from "@/server/services/places";
import { GetProfile } from "@/server/services/profiles";
import { RequirePageViewer } from "@/server/session";
import { LinkButton } from "@/ui/button";
import { PageHeader } from "@/ui/display";

export async function generateMetadata(): Promise<Metadata> {
	return { title: (await GetT())("Your profile") };
}

export default async function ProfileSettingsPage() {
	const [Viewer, T] = await Promise.all([RequirePageViewer(), GetT()]);
	const [Person, Place] = await Promise.all([GetProfile(Viewer, Viewer.Id), GetPlace(Viewer.PlaceId)]);
	return (
		<div className="max-w-2xl">
			<PageHeader Title={T("Your profile")} Actions={<LinkButton href={`/u/${Viewer.Id}`} Size="sm">{T("View profile")}</LinkButton>} Back={{ Href: "/settings", Label: T("Settings") }} />
			<ProfileForm Name={Viewer.Name} PhotoId={Viewer.Image} Interests={Viewer.Interests} Bio={Person.IsMinimal ? "" : Person.Bio} Place={Place && { Id: Place.Id, Name: Place.Name, Region: Place.Region, PostalCode: "" }} />
		</div>
	);
}
