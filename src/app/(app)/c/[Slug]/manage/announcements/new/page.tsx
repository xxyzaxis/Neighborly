import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { AnnounceManyForm } from "@/features/community/announce-many";
import { LoadManaged } from "@/features/community/load";
import { UpgradeNote } from "@/features/community/upgrade-note";
import { GetT } from "@/server/i18n";
import { ListPublishable } from "@/server/services/communities";
import { PageHeader } from "@/ui/display";

export async function generateMetadata(): Promise<Metadata> {
	return { title: (await GetT())("Announcement to several communities") };
}

export default async function AnnounceManyPage(Props: { params: Promise<{ Slug: string }>; searchParams: Promise<{ all?: string }> }) {
	const [{ Slug }, Search, T] = await Promise.all([Props.params, Props.searchParams, GetT()]);
	const { Viewer, Community } = await LoadManaged(Slug);
	if (!Community.IsAdmin) notFound();
	const Back = `/c/${Slug}/manage/announcements`;
	const Communities = await ListPublishable(Viewer);
	const Linked = Communities.filter((Item) => Item.IsLinked);
	return (
		<>
			<PageHeader Back={{ Href: Back, Label: T("Announcements") }} Title={T("Announcement to several communities")} Description={T("Write it once and publish it everywhere you are an administrator.")} />
			{!Community.Entitlements.LinkedCommunities ? <UpgradeNote Slug={Slug} Title={T("Part of the Organization plan")} Text={T("Property managers and associations write a notice once and publish it in all their buildings.")} /> : <AnnounceManyForm Viewer={{ Id: Viewer.Id, Name: Viewer.Name, Image: Viewer.Image }} Back={Back} CurrentId={Community.Id} IsEverywhere={Search.all === "1"} Communities={Linked.map(({ Id, Name, Members }) => ({ Id, Name, Members }))} />}
			{Community.Entitlements.LinkedCommunities && Linked.length < Communities.length && <p className="mt-5 max-w-prose text-sm text-muted">{T("Missing a community? It has to be linked to an organization with this plan.")}</p>}
		</>
	);
}
