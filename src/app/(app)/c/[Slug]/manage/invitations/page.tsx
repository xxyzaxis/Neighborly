import { Mail } from "lucide-react";
import type { Metadata } from "next";

import { EmailPanel, InvitationList, NewInvitation } from "@/features/community/invitation-list";
import { LoadManaged, ReadPage } from "@/features/community/load";
import { Pager } from "@/features/community/pager";
import { QueryField } from "@/features/community/query-field";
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
	const Query = typeof Search.q === "string" ? Search.q : "";
	const { Rows, HasMore } = await ListInvitations(Viewer, Community.Id, Page, Query);
	const NeedsApproval = Community.Privacy === "private";
	return (
		<>
			<PageHeader Title={T("Invitations")} Description={NeedsApproval ? T("People who use a link or a code wait for your approval, unless you decide otherwise for that code. Members also have a personal link of their own.") : T("Links, codes, and posters bring people in right away. Members also have a personal link of their own.")} Actions={<><EmailPanel CommunityId={Community.Id} CanImport={Community.IsAdmin && Community.Entitlements.MemberImport} /><NewInvitation CommunityId={Community.Id} Slug={Slug} Name={Community.Name} NeedsApproval={NeedsApproval} /></>} />
			{(Query || Rows.length > 8) && <QueryField Label={T("Search by name, email, or code")} className="mb-4 max-w-sm" />}
			{Rows.length > 0 ? <InvitationList Rows={Rows} Slug={Slug} Name={Community.Name} NeedsApproval={NeedsApproval} /> : Query ? <Empty Icon={<Mail />} Title={T("Nothing matches {query}", { query: Query })} Text={T("Try a part of the address or the name you gave the invitation.")} /> : <Empty Icon={<Mail />} Title={T("No invitations yet")} Text={T("A poster by the entrance is what works best for buildings. Create a link and print it.")} />}
			<Pager Path={`/c/${Slug}/manage/invitations`} Search={Search} Page={Page} HasMore={HasMore} />
		</>
	);
}
