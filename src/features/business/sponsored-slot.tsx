import { LangOf } from "@/features/feed/text";
import { GetT } from "@/server/i18n";
import { PickNews } from "@/server/services/businesses";
import { PickSponsorship } from "@/server/services/sponsorships";
import { GetViewer } from "@/server/session";
import { Ago } from "@/ui/time";

import { BusinessImage, FormatDistance, OfficialNote } from "./parts";
import { SponsoredFrame } from "./sponsored-frame";

export async function SponsoredSlot(Props: { CommunityIds: string[] }) {
	const Viewer = await GetViewer();
	const Found = Viewer && (await PickSponsorship(Viewer, Props.CommunityIds));
	if (!Found) return null;
	const T = await GetT();
	return (
		<SponsoredFrame Id={Found.Id} Href={`/directory/${Found.Slug}`} Why={T("A local business paid to be shown to members of {community}. It is not chosen based on you or your activity.", { community: Found.CommunityName })}>
			<BusinessImage MediaId={Found.MediaId} Category={Found.Category} Width={160} className="size-14 rounded-md" />
			<span className="min-w-0">
				<span lang={LangOf(Found.Title, T.Language)} className="block font-medium">{Found.Title}</span>
				<OfficialNote Texts={[Found.Title, Found.Body]} T={T} className="my-1" />
				{Found.Body && <span lang={LangOf(Found.Body, T.Language)} className="mt-0.5 block text-sm">{Found.Body}</span>}
				<span className="mt-0.5 block text-sm text-muted">{Found.BusinessName}</span>
			</span>
		</SponsoredFrame>
	);
}

export async function NewsSlot(Props: { From: { Lat: number; Lng: number } | null; className?: string }) {
	const Viewer = await GetViewer();
	const Found = Viewer && (await PickNews(Viewer, Props.From));
	if (!Found) return null;
	const T = await GetT();
	return (
		<div className={Props.className}>
			<SponsoredFrame Id={Found.Id} NewsFrom={{ Id: Found.BusinessId, Name: Found.Name }} Href={`/directory/${Found.Slug}`} Why={T("{name} is near you and pays for Business Pro, which includes news for people nearby. It is not chosen based on you or your activity, and you see such news a few times a day at most.", { name: Found.Name })}>
				<BusinessImage MediaId={Found.LogoId ?? Found.CoverId} Category={Found.Category} Width={160} className="size-14 rounded-md" />
				<span className="min-w-0">
					<span className="block font-medium">{Found.Name}</span>
					<OfficialNote Texts={[Found.Body]} T={T} className="my-1" />
					<span lang={LangOf(Found.Body, T.Language)} className="mt-0.5 line-clamp-3 text-sm">{Found.Body}</span>
					<span className="mt-0.5 block text-sm text-muted"><Ago Value={Found.CreatedAt} Language={T.Language} />, {FormatDistance(Found.Km, T)}</span>
				</span>
			</SponsoredFrame>
		</div>
	);
}
