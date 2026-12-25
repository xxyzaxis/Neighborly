import { Users } from "lucide-react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { Composer, type ComposeKind } from "@/features/feed/composer";
import { AppError } from "@/server/errors";
import { GetT } from "@/server/i18n";
import { GetScope, HasRole } from "@/server/permissions";
import { GetCommunityPlan } from "@/server/plans";
import { IsAssistAvailable } from "@/server/services/assist";
import { GetPost } from "@/server/services/posts";
import { RequirePageViewer } from "@/server/session";
import { LinkButton } from "@/ui/button";
import { Empty, PageHeader } from "@/ui/display";

export async function generateMetadata(): Promise<Metadata> {
	return { title: (await GetT())("Write a post") };
}

export default async function CreatePage(Props: { searchParams: Promise<{ kind?: string; community?: string; edit?: string }> }) {
	const Viewer = await RequirePageViewer();
	const [T, Scope, Params] = await Promise.all([GetT(), GetScope(Viewer.Id), Props.searchParams]);
	if (Scope.Communities.length === 0) return <Empty Icon={<Users />} Title={T("Join a community first")} Text={T("Posts go to the members of a community. Join your building, your street, or a group, and come back here.")} Action={<LinkButton Kind="primary" href="/communities">{T("Find or start a community")}</LinkButton>} />;
	const Editing = typeof Params.edit === "string" ? await GetPost(Viewer, Params.edit).catch((Caught) => {
		if (Caught instanceof AppError) return null;
		throw Caught;
	}) : null;
	if (Params.edit && !Editing?.View.CanEdit) notFound();
	const Communities = await Promise.all(Scope.Communities.map(async (Item) => {
		const IsStaff = HasRole(Item.Role, "moderator");
		return { Id: Item.Id, Name: Item.Name, Slug: Item.Slug, Kind: Item.Kind, IsStaff, IsScheduling: IsStaff && (await GetCommunityPlan(Item.Id)).Entitlements.ScheduledAnnouncements };
	}));
	const Wanted: ComposeKind = ["question", "recommendation", "poll", "announcement"].includes(Params.kind ?? "") ? (Params.kind as ComposeKind) : "post";
	const Asked = Communities.find((Item) => Item.Id === Params.community || Item.Slug === Params.community);
	const Preferred = Asked ?? Communities.find((Item) => Item.Id === Scope.Active?.Id) ?? Communities[0]!;
	const Target = Wanted === "announcement" && !Preferred.IsStaff ? Communities.find((Item) => Item.IsStaff) : Preferred;
	if (Wanted === "announcement" && !Target && !Editing) {
		return <Empty Icon={<Users />} Title={T("Announcements come from administrators")} Text={T("Only the people who run a community can publish official announcements. You can still write a post that everyone sees.")} Action={<LinkButton Kind="primary" href="/create">{T("Write a post")}</LinkButton>} />;
	}
	const Kind: ComposeKind = Editing ? (Editing.View.IsOfficial ? "announcement" : Editing.View.Category === "question" || Editing.View.Category === "recommendation" || Editing.View.Category === "poll" ? Editing.View.Category : "post") : Wanted;
	return (
		<div className="mx-auto max-w-2xl">
			<PageHeader Title={Editing ? T("Edit post") : T("Share with neighbors")} Back={Editing ? { Href: `/p/${Editing.View.Id}`, Label: T("Back to the post") } : undefined} />
			<Composer key={`${Editing?.View.Id}-${Wanted}`} Viewer={{ Id: Viewer.Id, Name: Viewer.Name, Image: Viewer.Image }} Communities={Communities} Kind={Kind} CommunityId={Editing?.View.Community.Id ?? Target!.Id} Editing={Editing?.View ?? null} HasAssist={IsAssistAvailable()} />
		</div>
	);
}
