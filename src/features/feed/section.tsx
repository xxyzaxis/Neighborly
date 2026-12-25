import { BellRing, CalendarPlus, CircleHelp, Compass, Megaphone, MessageSquareText, Sprout } from "lucide-react";
import { Suspense, type ReactNode } from "react";

import { SponsoredSlot } from "@/features/business/sponsored-slot";
import { PostCategories, type PostCategory } from "@/lib/catalog";
import { GetT } from "@/server/i18n";
import { ListMyCommunities } from "@/server/permissions";
import { ListFeed } from "@/server/services/feed";
import type { Viewer } from "@/server/session";
import { LinkButton } from "@/ui/button";
import { Empty, Tabs } from "@/ui/display";

import { CategoryFilter } from "./category-filter";
import { FeedList } from "./feed-list";
import { CanAdvertise } from "./ranking";
import type { FeedMode } from "./types";

const Modes = { for_you: "For you", latest: "Latest", announcements: "Announcements", following: "Following" } as const;

export function ReadFeedQuery(Params: { mode?: string | string[]; category?: string | string[] }) {
	return {
		Mode: (typeof Params.mode === "string" && Params.mode in Modes ? Params.mode : "for_you") as FeedMode,
		Category: (typeof Params.category === "string" && Params.category in PostCategories ? Params.category : null) as PostCategory | null,
	};
}

export async function FeedSection(Props: { Viewer: Viewer; CommunityId: string | null; Mode: FeedMode; Category: PostCategory | null; Base: string; SkipIds?: string[]; HasSponsored?: boolean; Around?: (ShownIds: string[]) => ReactNode }) {
	const [T, Mine] = await Promise.all([GetT(), ListMyCommunities(Props.Viewer.Id)]);
	const SkipIds = Props.Mode === "for_you" || Props.Mode === "latest" ? (Props.SkipIds ?? []) : [];
	const Query = { CommunityId: Props.CommunityId, Mode: Props.Mode, Category: Props.Category };
	const Page = await ListFeed(Props.Viewer, Query, SkipIds);
	const Around = Props.Around?.([...SkipIds, ...Page.Items.flatMap((Item) => [Item.Id, Item.Attachment?.Id ?? ""])]);
	const Labels = { for_you: T("For you"), latest: T("Latest"), announcements: T("Announcements"), following: T("Following") };
	const HrefOf = (Mode: string) => {
		const Text = new URLSearchParams([...(Mode === "for_you" ? [] : [["mode", Mode]]), ...(Props.Category ? [["category", Props.Category]] : [])]).toString();
		return Text ? `${Props.Base}?${Text}` : Props.Base;
	};
	return (
		<section aria-label={T("Posts")}>
			<div className="flex items-end border-b border-line">
				<Tabs className="mr-0! min-w-0 flex-1 border-b-0 pr-2!" Label={T("Choose what to see")} Items={(Object.keys(Modes) as FeedMode[]).map((Mode) => ({ Label: Labels[Mode], Href: HrefOf(Mode), IsActive: Mode === Props.Mode }))} />
				<div className="shrink-0 pb-1"><CategoryFilter Base={Props.Base} Mode={Props.Mode} Category={Props.Category} /></div>
			</div>
			{Page.Items.length > 0 ? (
				<FeedList
					key={`${Props.CommunityId}-${Props.Mode}-${Props.Category}`}
					Initial={Page}
					Query={Query}
					SkipIds={SkipIds}
					Communities={Mine.map((Community) => ({ Id: Community.Id, Name: Community.Name }))}
					HasCommunity={!Props.CommunityId && Mine.length > 1}
					Sponsored={Props.HasSponsored && CanAdvertise(Props.Mode, Props.Category) && Page.Items.length > 5 ? <Suspense><SponsoredSlot CommunityIds={Props.CommunityId ? [Props.CommunityId] : Mine.map((Community) => Community.Id)} /></Suspense> : undefined}
					Around={Props.Mode === "for_you" && !Props.Category ? Around : undefined}
				/>
			) : <>{Props.Mode === "for_you" && !Props.Category && Around}<FeedEmpty Mode={Props.Mode} Category={Props.Category} Base={Props.Base} HasHighlights={(Props.SkipIds ?? []).length > 0} /></>}
		</section>
	);
}

async function FeedEmpty(Props: { Mode: FeedMode; Category: PostCategory | null; Base: string; HasHighlights: boolean }) {
	const T = await GetT();
	const Show = (Icon: ReactNode, Title: string, Text: string, Action: ReactNode) => <Empty Icon={Icon} Title={Title} Text={Text} Action={Action} />;
	if (Props.Category) return Show(<Compass />, T("Nothing in this category yet"), T("Look at everything, or be the first to post here."), <><LinkButton href={Props.Base}>{T("Show all posts")}</LinkButton><LinkButton Kind="primary" href="/create">{T("Write a post")}</LinkButton></>);
	if (Props.Mode === "following") return Show(<BellRing />, T("You are not following anything yet"), T("Follow a person or a discussion from the menu on any post. New replies will collect here."), <LinkButton href={Props.Base}>{T("Look at recent posts")}</LinkButton>);
	if (Props.Mode === "announcements") return Show(<Megaphone />, T("No official announcements"), T("When the people who run your community announce something, it is kept here."), <LinkButton href={Props.Base}>{T("Look at recent posts")}</LinkButton>);
	return Show(<Sprout />, Props.HasHighlights ? T("Nothing else is new") : T("It is quiet here so far"), T("Communities start with one small post. Say hello, ask something you have been wondering about, or invite people to something simple."), (
		<>
			<LinkButton Kind="primary" href="/create" Icon={<MessageSquareText />}>{T("Say hello")}</LinkButton>
			<LinkButton href="/create?kind=question" Icon={<CircleHelp />}>{T("Ask a question")}</LinkButton>
			<LinkButton href="/events/new" Icon={<CalendarPlus />}>{T("Plan an event")}</LinkButton>
		</>
	));
}
