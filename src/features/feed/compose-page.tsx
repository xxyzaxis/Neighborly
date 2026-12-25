import { Users } from "lucide-react";
import { notFound } from "next/navigation";

import { AppError } from "@/server/errors";
import { GetT } from "@/server/i18n";
import { GetScope, HasRole } from "@/server/permissions";
import { GetCommunityPlan } from "@/server/plans";
import { IsAssistAvailable } from "@/server/services/assist";
import { ListEntrances } from "@/server/services/members";
import { CountCopies, CountWithoutEntrance, GetPost, ListPostingLimits } from "@/server/services/posts";
import { RequirePageViewer } from "@/server/session";
import { LinkButton } from "@/ui/button";
import { Empty, PageHeader } from "@/ui/display";

import { Composer, type ComposeKind, type SharedContent } from "./composer";

export async function ComposePage(Props: { Params: { kind?: string; community?: string; edit?: string; intro?: string }; Shared?: SharedContent }) {
	const { Params } = Props;
	const Viewer = await RequirePageViewer();
	const [T, Scope] = await Promise.all([GetT(), GetScope(Viewer.Id)]);
	if (Scope.Communities.length === 0 && !Params.edit) return <Empty Icon={<Users />} Title={T("Join a community first")} Text={T("Posts go to the members of a community. Join your building, your street, or a group, and come back here.")} Action={<LinkButton Kind="primary" href="/communities">{T("Find or start a community")}</LinkButton>} />;
	const Editing = typeof Params.edit === "string" ? await GetPost(Viewer, Params.edit).catch((Caught) => {
		if (Caught instanceof AppError) return null;
		throw Caught;
	}) : null;
	if (Params.edit && !Editing?.View.CanEdit) notFound();
	const Copies = Editing?.View.IsOfficial ? await CountCopies(Viewer, Editing.View.Id) : 0;
	const Limits = await ListPostingLimits(Viewer);
	const Communities = await Promise.all(Scope.Communities.map(async (Item) => {
		const IsStaff = HasRole(Item.Role, "moderator");
		const { Entitlements } = await GetCommunityPlan(Item.Id);
		return { Id: Item.Id, Name: Item.Name, Slug: Item.Slug, Kind: Item.Kind, IsStaff, Limit: Limits.get(Item.Id) ?? null, IsScheduling: IsStaff && Entitlements.ScheduledAnnouncements, Entrances: IsStaff ? await ListEntrances(Viewer, Item.Id) : [], WithoutEntrance: IsStaff ? await CountWithoutEntrance(Viewer, Item.Id) : 0, IsLinked: HasRole(Item.Role, "admin") && Entitlements.LinkedCommunities };
	}));
	const Linked = Communities.filter((Item) => Item.IsLinked);
	const Wanted: ComposeKind = ["question", "recommendation", "poll", "announcement"].includes(Params.kind ?? "") ? (Params.kind as ComposeKind) : "post";
	const Asked = Communities.find((Item) => Item.Id === Params.community || Item.Slug === Params.community);
	const Preferred = Asked ?? Communities.find((Item) => Item.Id === Scope.Active?.Id) ?? Communities.find((Item) => !Item.Limit) ?? Communities[0]!;
	const Target = Wanted === "announcement" && !Preferred.IsStaff ? Communities.find((Item) => Item.IsStaff) : Preferred;
	if (Wanted === "announcement" && !Target && !Editing) {
		return <Empty Icon={<Users />} Title={T("Announcements come from administrators")} Text={T("Only the people who run a community can publish official announcements. You can still write a post that everyone sees.")} Action={<LinkButton Kind="primary" href="/create">{T("Write a post")}</LinkButton>} />;
	}
	const Shared = Props.Shared ?? (Params.intro && !Editing ? { Title: T("Hello from a new neighbor"), Body: T("Hi, I am {name}. I have lived here since …\nI could help a neighbor with …", { name: Viewer.Name.split(" ")[0]! }), Files: 0 } : undefined);
	const Kind: ComposeKind = Editing ? (Editing.View.IsOfficial ? "announcement" : Editing.View.Category === "question" || Editing.View.Category === "recommendation" || Editing.View.Category === "poll" ? Editing.View.Category : "post") : Wanted;
	return (
		<div className="@container max-w-2xl">
			<PageHeader Title={Editing ? (Editing.View.IsOfficial ? T("Change the announcement") : T("Edit post")) : T("Share with neighbors")} Back={Editing ? { Href: `/p/${Editing.View.Id}`, Label: T("Back to the post") } : undefined} />
			<Composer key={`${Editing?.View.Id}-${Wanted}`} Viewer={{ Id: Viewer.Id, Name: Viewer.Name, Image: Viewer.Image }} Communities={Communities} Kind={Kind} CommunityId={Editing?.View.Community.Id ?? Target!.Id} Editing={Editing?.View ?? null} Copies={Copies} HasAssist={IsAssistAvailable()} Shared={Shared} IsCommunityAsked={Boolean(Asked)} ManyHref={Linked.length > 1 ? `/c/${Linked[0]!.Slug}/manage/announcements/new?all=1` : null} />
		</div>
	);
}
