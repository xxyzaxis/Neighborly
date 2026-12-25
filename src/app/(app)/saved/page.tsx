import { Bookmark, CalendarDays, Star, Store } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";

import { DateBlock, ListingThumb } from "@/features/feed/attachment";
import { PriceLabel } from "@/features/feed/price";
import { SaveButton } from "@/features/feed/save-button";
import { LangOf } from "@/features/feed/text";
import { PostHref, type PostView, type SaveTarget } from "@/features/feed/types";
import { BusinessCategories, ListingStatuses, PostCategories } from "@/lib/catalog";
import { GetT } from "@/server/i18n";
import { ListLeftBehind, ListSaved } from "@/server/services/saved";
import { RequirePageViewer } from "@/server/session";
import { LinkButton } from "@/ui/button";
import { Avatar, Badge, Empty, PageHeader } from "@/ui/display";
import { FormatDate } from "@/ui/time";

export async function generateMetadata(): Promise<Metadata> {
	return { title: (await GetT())("Saved") };
}

export default async function SavedPage() {
	const Viewer = await RequirePageViewer();
	const [T, Saved, Left] = await Promise.all([GetT(), ListSaved(Viewer), ListLeftBehind(Viewer)]);
	const LeftTotal = Left.Posts.length + Left.Comments.length;
	const Coming = Saved.Events.filter((Item) => !Item.IsPast);
	const Past = Saved.Events.filter((Item) => Item.IsPast);
	const Total = Saved.Events.length + Saved.Listings.length + Saved.Businesses.length + Saved.Posts.length + Saved.Following.length;
	const PostRow = (Item: PostView, IsSaved: boolean) => (
		<Row key={Item.Id} Href={PostHref(Item)} Title={Item.Title || Item.Attachment?.Kind !== "poll" && Item.Attachment?.Title || Item.Body.slice(0, 90)} Facts={[T(PostCategories[Item.Category]), Item.IsOfficial ? Item.Community.Name : Item.Author?.Name, T.Count(Item.CommentCount, "{n} comment", "{n} comments")]} Target={IsSaved ? { PostId: Item.Id } : undefined} />
	);
	return (
		<div className="max-w-3xl">
			<PageHeader Title={T("Saved")} Description={T("The places, dates, and conversations you want to keep. Only you see this page.")} />
			{Total === 0 ? (
				<Empty Icon={<Bookmark />} Title={T("Nothing saved yet")} Text={T("Use the bookmark on a post, an event, a listing, or a business, and it waits for you here.")} Action={<><LinkButton Kind="primary" href="/home">{T("Look at recent posts")}</LinkButton><LinkButton href="/directory">{T("Browse local businesses")}</LinkButton></>} />
			) : (
				<div className="space-y-9">
					{Coming.length > 0 && (
						<Group Title={T("Coming up")}>
							{Coming.map((Item) => <Row key={Item.Id} Href={`/events/${Item.Id}`} Lead={<DateBlock Value={Item.StartsAt} Language={T.Language} />} Title={Item.Title} Facts={[FormatDate(Item.StartsAt, T.Language, { weekday: "long", hour: "numeric", minute: "2-digit" }), Item.Venue]} State={Item.IsCancelled && <Badge Tone="danger">{T("Cancelled")}</Badge>} Target={{ EventId: Item.Id }} />)}
						</Group>
					)}
					{Saved.Businesses.length > 0 && (
						<Group Title={T("Places and people you trust")}>
							{Saved.Businesses.map((Item) => <Row key={Item.Id} Href={`/directory/${Item.Slug}`} Lead={Item.LogoId ? <Avatar Name={Item.Name} Image={Item.LogoId} IsSquare className="size-12" /> : <Icon><Store /></Icon>} Title={Item.Name} Facts={[T(BusinessCategories[Item.Category as "other"] ?? BusinessCategories.other), Item.Address || Item.ServiceArea]} State={Item.RatingCount > 0 && <span className="inline-flex items-center gap-1 text-sm"><Star className="size-3.5 fill-amber text-amber" aria-hidden /><span className="sr-only">{T("Rating")}</span>{(Item.RatingSum / Item.RatingCount).toFixed(1)} <span className="text-muted">({Item.RatingCount})</span></span>} Target={{ BusinessId: Item.Id }} />)}
						</Group>
					)}
					{Saved.Listings.length > 0 && (
						<Group Title={T("From the marketplace")}>
							{Saved.Listings.map((Item) => <Row key={Item.Id} Href={`/market/${Item.Id}`} Lead={<ListingThumb MediaId={Item.MediaId} Category={Item.Category} className="size-12" />} Title={Item.Title} Facts={[PriceLabel(T, Item)]} State={Item.Status !== "available" && <Badge>{T(ListingStatuses[Item.Status])}</Badge>} Target={{ ListingId: Item.Id }} />)}
						</Group>
					)}
					{Saved.Posts.length > 0 && <Group Title={T("Posts to come back to")}>{Saved.Posts.map((Item) => PostRow(Item, true))}</Group>}
					{Saved.Following.length > 0 && <Group Title={T("Discussions you follow")}>{Saved.Following.map((Item) => PostRow(Item, false))}</Group>}
					{Past.length > 0 && <Group Title={T("Past events")}>{Past.map((Item) => <Row key={Item.Id} Href={`/events/${Item.Id}`} Lead={<Icon><CalendarDays /></Icon>} Title={Item.Title} Facts={[FormatDate(Item.StartsAt, T.Language), Item.Venue]} Target={{ EventId: Item.Id }} />)}</Group>}
				</div>
			)}
			{LeftTotal > 0 && <p className="mt-9 border-t border-line pt-4 text-sm text-muted">{T("Something you wrote is still in a community you left.")} <Link href="/p/left" className="font-medium text-brand-ink hover:underline">{T("See and delete it")}</Link></p>}
		</div>
	);
}

function Icon(Props: { children: ReactNode }) {
	return <span aria-hidden className="flex size-12 shrink-0 items-center justify-center rounded-md bg-sunken text-muted [&_svg]:size-5">{Props.children}</span>;
}

function Group(Props: { Title: string; children: ReactNode }) {
	return (
		<section>
			<h2 className="border-b border-line pb-2 text-lg">{Props.Title}</h2>
			<ul className="divide-y divide-line">{Props.children}</ul>
		</section>
	);
}

async function Row(Props: { Href: string; Lead?: ReactNode; Title: string; Facts: (string | null | undefined)[]; State?: ReactNode; Target?: SaveTarget }) {
	const T = await GetT();
	return (
		<li className="flex items-center gap-2">
			<Link href={Props.Href} className="group flex min-w-0 flex-1 items-center gap-3.5 py-3">
				{Props.Lead}
				<span className="min-w-0 flex-1">
					<span lang={LangOf(Props.Title, T.Language)} className="line-clamp-2 leading-snug font-medium wrap-anywhere group-hover:underline">{Props.Title}</span>
					<span className="mt-0.5 block truncate text-sm text-muted">{Props.Facts.filter(Boolean).join(" · ")}</span>
				</span>
				{Props.State}
			</Link>
			{Props.Target && <SaveButton Target={Props.Target} IsSaved IsIconOnly />}
		</li>
	);
}
