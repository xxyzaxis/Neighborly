import { GetT } from "@/server/i18n";
import { PickSponsorship } from "@/server/services/sponsorships";
import { GetViewer } from "@/server/session";

import { BusinessImage } from "./parts";
import { SponsoredFrame } from "./sponsored-frame";

export async function SponsoredSlot(Props: { CommunityIds: string[] }) {
	const Viewer = await GetViewer();
	const Found = Viewer && (await PickSponsorship(Viewer, Props.CommunityIds));
	if (!Found) return null;
	const T = await GetT();
	return (
		<SponsoredFrame Id={Found.Id} Href={`/directory/${Found.Slug}`} Why={T("A local business paid to be shown to members of {community}. It is not chosen based on you or your activity.", { community: Found.CommunityName })}>
			<BusinessImage MediaId={Found.LogoId ?? Found.CoverId} Category={Found.Category} Width={160} className="size-14 rounded-md" />
			<span className="min-w-0">
				<span className="block font-medium">{Found.Title}</span>
				{Found.Body && <span className="mt-0.5 block text-sm">{Found.Body}</span>}
				<span className="mt-0.5 block text-sm text-muted">{Found.BusinessName}</span>
			</span>
		</SponsoredFrame>
	);
}
