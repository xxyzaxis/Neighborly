import { UserPlus, Users } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { LoadCommunity, LoadManaged, ReadPage } from "@/features/community/load";
import { MemberRows } from "@/features/community/member-rows";
import { Pager } from "@/features/community/pager";
import { QueryField } from "@/features/community/query-field";
import { RequestList } from "@/features/community/request-list";
import { SoleAdminNote } from "@/features/community/sole-admin";
import { GetT } from "@/server/i18n";
import { ListManagedMembers, type MemberView } from "@/server/services/members";
import { LinkButton } from "@/ui/button";
import { Empty, PageHeader, Tabs } from "@/ui/display";

type PageProps = { params: Promise<{ Slug: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

export async function generateMetadata(Props: PageProps): Promise<Metadata> {
	return { title: `${(await GetT())("Members")}, ${(await LoadManaged((await Props.params).Slug)).Community.Name}` };
}

export default async function ManageMembersPage(Props: PageProps) {
	const [{ Slug }, Search, T] = await Promise.all([Props.params, Props.searchParams, GetT()]);
	const { Viewer, Community } = await LoadManaged(Slug);
	const View = (["newest", "requests", "unconfirmed", "staff", "unverified", "restricted", "banned"].includes(String(Search.view)) ? Search.view : "active") as MemberView;
	const Query = typeof Search.q === "string" ? Search.q : "";
	const Page = ReadPage(Search.page);
	const Path = `/c/${Slug}/manage/members`;
	const InvitationId = typeof Search.code === "string" ? Search.code : undefined;
	const [Data, { Member }] = await Promise.all([ListManagedMembers(Viewer, Community.Id, { View, Query, Page, InvitationId }), LoadCommunity(Slug)]);
	const Views: { Key: MemberView; Label: string; Count: number }[] = [
		{ Key: "active", Label: T("Everyone"), Count: Data.Counts.Active },
		{ Key: "requests", Label: T("Requests"), Count: Data.Counts.Requests },
		...(Data.Counts.Unconfirmed > 0 || View === "unconfirmed" ? [{ Key: "unconfirmed" as const, Label: T("Email not confirmed"), Count: Data.Counts.Unconfirmed }] : []),
		{ Key: "newest", Label: T("Newest"), Count: 0 },
		{ Key: "staff", Label: T("Team"), Count: Data.Counts.Staff },
		{ Key: "unverified", Label: T("Not verified"), Count: Data.Counts.Unverified },
		...(Data.Counts.Restricted > 0 || View === "restricted" ? [{ Key: "restricted" as const, Label: T("Restricted"), Count: Data.Counts.Restricted }] : []),
		...(Data.Counts.Banned > 0 || View === "banned" ? [{ Key: "banned" as const, Label: T("Banned people"), Count: Data.Counts.Banned }] : []),
	];
	const { Entitlements } = Community;
	return (
		<>
			<PageHeader Title={T("Members")} Description={View === "staff" ? T("Your plan includes {admins} administrators, counting owners, and {moderators} moderators.", { admins: Entitlements.Admins, moderators: Entitlements.Moderators }) : undefined} Actions={<LinkButton href={`/c/${Slug}/manage/invitations`} Icon={<UserPlus />}>{T("Invite people")}</LinkButton>} />
			<Tabs Label={T("Members")} Items={Views.map((Item) => ({ Label: Item.Label, Count: Item.Count || undefined, Href: Item.Key === "active" ? Path : `${Path}?view=${Item.Key}`, IsActive: View === Item.Key }))} />
			{InvitationId && <p className="mt-4 text-sm">{Data.Rows[0]?.CameWith ? T("People who came with the code {name}.", { name: Data.Rows[0].CameWith }) : T("Nobody has come with this code yet.")} <Link href={Path} className="font-medium text-brand-ink underline underline-offset-2">{T("Show everyone")}</Link></p>}
			<QueryField key={View} Label={T("Search by name, flat, or entrance")} className="my-4 max-w-sm" />
			{View === "staff" && Data.Rows.filter((Row) => Row.Role === "admin" || Row.Role === "owner").length === 1 && !Query && <SoleAdminNote className="mb-4" />}
			{Data.Rows.length === 0 ? (
				<Empty Icon={<Users />} Title={Query ? T("Nobody by that name") : View === "requests" ? T("No open requests") : T("Nobody here")} Text={Query ? T("Check the spelling, or try only the first name.") : View === "requests" ? T("People who ask to join appear here, with the note they wrote for you.") : T("This list fills up on its own.")} />
			) : View === "requests" || View === "unconfirmed" ? (
				<RequestList CommunityId={Community.Id} HasBulk={View === "requests"} IsUnconfirmed={View === "unconfirmed"} Requests={Data.Rows.map((Row) => ({ Id: Row.Id, Name: Row.Name, Image: Row.Image, Note: Row.RequestNote, Flat: Row.Flat, Entrance: Row.Entrance, Former: Row.Former, CameWith: Row.CameWith, CreatedAt: Row.JoinedAt }))} />
			) : (
				<MemberRows CommunityId={Community.Id} Rows={Data.Rows} MyId={Viewer.Id} MyRole={Community.Role} Rules={(Member?.Rules ?? "").split("\n").map((Line) => Line.trim()).filter(Boolean)} />
			)}
			<Pager Path={Path} Search={Search} Page={Page} HasMore={Data.HasMore} />
		</>
	);
}
