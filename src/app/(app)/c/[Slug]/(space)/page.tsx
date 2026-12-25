import { ArrowUpRight, MessageSquareText } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { LoadCommunity } from "@/features/community/load";
import { PostCard } from "@/features/feed/post-card";
import { QuickCompose } from "@/features/feed/quick-compose";
import { LangOf } from "@/features/feed/text";
import { GetT } from "@/server/i18n";
import { ListMyCommunities } from "@/server/permissions";
import { ListUpcoming } from "@/server/services/communities";
import { ListFeed, ListHighlights } from "@/server/services/feed";
import { LinkButton } from "@/ui/button";
import { Empty, Notice } from "@/ui/display";
import { FormatDate } from "@/ui/time";

type PageProps = { params: Promise<{ Slug: string }>; searchParams: Promise<{ after?: string }> };

export async function generateMetadata(Props: PageProps): Promise<Metadata> {
	return { title: (await LoadCommunity((await Props.params).Slug)).Card.Name };
}

export default async function CommunityPage(Props: PageProps) {
	const [{ Slug }, { after: After }, T] = await Promise.all([Props.params, Props.searchParams, GetT()]);
	const { Viewer, Card, Member } = await LoadCommunity(Slug);
	if (!Member) return null;
	const Pinned = After ? [] : await ListHighlights(Viewer, Card.Id);
	const [Feed, Events, Mine] = await Promise.all([ListFeed(Viewer, { CommunityId: Card.Id, Mode: "latest", Cursor: typeof After === "string" ? After : null }, Pinned.map((Post) => Post.Id)), ListUpcoming(Viewer, Card.Id, 3), ListMyCommunities(Viewer.Id)]);
	const Posts = [...Pinned, ...Feed.Items];
	const IsNew = Member.JoinedAt.getTime() > Date.now() - 14 * 86_400_000;
	const Options = Mine.map((Item) => ({ Id: Item.Id, Name: Item.Name }));
	return (
		<div className="grid gap-x-10 gap-y-8 lg:grid-cols-[minmax(0,1fr)_264px]">
			<div className="min-w-0">
				{IsNew && Member.WelcomeMessage && !After && <Notice Tone="brand" className="mb-4" Action={Member.Rules ? <LinkButton Size="sm" href={`/c/${Slug}/about`}>{T("Read the rules")}</LinkButton> : undefined}><span lang={LangOf(Member.WelcomeMessage, T.Language)} className="whitespace-pre-line">{Member.WelcomeMessage}</span></Notice>}
				{!After && <QuickCompose Person={Viewer} Community={Card} className="mb-2" />}
				{Posts.length > 0 ? (
					<div className="divide-y divide-line">{Posts.map((Post) => <PostCard key={Post.Id} Post={Post} Communities={Options} />)}</div>
				) : (
					<Empty Icon={<MessageSquareText />} Title={T("Nothing here yet")} Text={T("Be the first to write something. A hello is enough.")} Action={<LinkButton Kind="primary" href={`/create?community=${Card.Id}`}>{T("Write a post")}</LinkButton>} />
				)}
				{Feed.Next && <div className="mt-6 flex justify-center"><LinkButton href={`/c/${Slug}?after=${encodeURIComponent(Feed.Next)}`}>{T("Older posts")}</LinkButton></div>}
			</div>
			<aside className="space-y-7 lg:border-l lg:border-line lg:pl-7">
				{Member.Shortcuts.length > 0 && (
					<section>
						<h2 className="text-sm font-semibold">{T("Shortcuts")}</h2>
						<ul className="mt-1.5">{Member.Shortcuts.map((Item) => <li key={Item.Label + Item.Url}>{Item.Url.startsWith("/") ? <Link href={Item.Url} className="flex min-h-9 items-center text-brand-ink hover:underline pointer-coarse:min-h-11">{Item.Label}</Link> : <a href={Item.Url} target="_blank" rel="noopener noreferrer nofollow" className="flex min-h-9 items-center gap-1.5 text-brand-ink hover:underline pointer-coarse:min-h-11">{Item.Label}<ArrowUpRight className="size-3.5 shrink-0" aria-hidden /><span className="sr-only">{T("opens another website")}</span></a>}</li>)}</ul>
					</section>
				)}
				{Events.length > 0 && (
					<section>
						<h2 className="text-sm font-semibold">{T("Coming up")}</h2>
						<ul className="mt-2 space-y-3">{Events.map((Item) => <li key={Item.Id}><Link href={`/events/${Item.Id}`} className="group block"><span className="block text-sm text-muted">{FormatDate(Item.StartsAt, T.Language, { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}</span><span lang={LangOf(Item.Title, T.Language)} className={Item.IsCancelled ? "text-muted line-through" : "font-medium group-hover:underline"}>{Item.Title}</span>{Item.IsCancelled && <span className="block text-sm font-medium text-danger">{T("Cancelled")}</span>}</Link></li>)}</ul>
					</section>
				)}
				{Card.Description && (
					<section>
						<h2 className="text-sm font-semibold">{T("About")}</h2>
						<p lang={LangOf(Card.Description, T.Language)} className="mt-1.5 line-clamp-6 text-sm whitespace-pre-line text-muted">{Card.Description}</p>
						<Link href={`/c/${Slug}/about`} className="mt-1 inline-flex min-h-9 items-center text-sm font-medium text-brand-ink hover:underline">{T("About and rules")}</Link>
					</section>
				)}
			</aside>
		</div>
	);
}
