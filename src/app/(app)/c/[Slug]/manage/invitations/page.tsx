import { Mail } from "lucide-react";
import type { Metadata } from "next";

import { EmailPanel, InvitationList, NewInvitation } from "@/features/community/invitation-list";
import { LoadManaged, ReadPage } from "@/features/community/load";
import { Pager } from "@/features/community/pager";
import { GetT } from "@/server/i18n";
import { ListInvitations } from "@/server/services/invitations";
import { Empty, PageHeader } from "@/ui/display";

type PageProps = { params: Promise<{ Slug: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

export async function generateMetadata(Props: PageProps): Promise<Metadata> {
	return { title: `${(await GetT())("Invitations")}, ${(await LoadManaged((await Props.params).Slug)).Community.Name}` };
}

export default async function InvitationsPage(Props: PageProps) {
	const [{ Slug }, Search, T] = await Promise.all([Props.params, Props.searchParams, GetT()]);
	const { Viewer, Community } = await LoadManaged(Slug);
	const Page = ReadPage(Search.page);
	const { Rows, HasMore } = await ListInvitations(Viewer, Community.Id, Page);
	return (
		<>
			<PageHeader Title={T("Invitations")} Description={T("Links, codes, and posters bring people in without an approval. Members also have a personal link of their own.")} Actions={<><EmailPanel CommunityId={Community.Id} CanImport={Community.IsAdmin && Community.Entitlements.MemberImport} /><NewInvitation CommunityId={Community.Id} Slug={Slug} Name={Community.Name} /></>} />
			{Rows.length > 0 ? <InvitationList Rows={Rows} Slug={Slug} Name={Community.Name} /> : <Empty Icon={<Mail />} Title={T("No invitations yet")} Text={T("A poster by the entrance is what works best for buildings. Create a link and print it.")} />}
			<Pager Path={`/c/${Slug}/manage/invitations`} Search={Search} Page={Page} HasMore={HasMore} />
		</>
	);
}
