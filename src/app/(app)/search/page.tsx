import { CalendarDays, DoorOpen, ExternalLink, FileText, HandHeart, ScrollText, SearchX, Tag } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";

import { KindIcon } from "@/features/community/labels";
import { DateBlock, ListingThumb } from "@/features/feed/attachment";
import { PriceLabel } from "@/features/feed/price";
import { MarkMatches, type Intent, type When } from "@/features/feed/query";
import { SearchControls } from "@/features/feed/search-controls";
import { Fold, LangOf } from "@/features/feed/text";
import type { SearchHit, SearchType } from "@/features/feed/types";
import type { Translate } from "@/i18n";
import { BusinessCategories, CommunityKinds, EventCategories, HelpCategories, ListingCategories, PostCategories } from "@/lib/catalog";
import { AppError } from "@/server/errors";
import { GetT } from "@/server/i18n";
import { ListMyCommunities } from "@/server/permissions";
import { SearchEverything } from "@/server/services/search";
import { RequirePageViewer } from "@/server/session";
import { LinkButton } from "@/ui/button";
import { Avatar, Empty, Picture, Tabs } from "@/ui/display";
import { FormatDate, FormatPrice } from "@/ui/time";

type Params = Partial<Record<"q" | "type" | "community" | "when" | "page", string>>;

export async function generateMetadata(): Promise<Metadata> {
	return { title: (await GetT())("Search") };
}

export default async function SearchPage(Props: { searchParams: Promise<Params> }) {
	const Viewer = await RequirePageViewer();
	const [T, Mine, Raw] = await Promise.all([GetT(), ListMyCommunities(Viewer.Id), Props.searchParams]);
	const Query = Object.fromEntries(Object.entries(Raw).filter(([, Value]) => typeof Value === "string")) as Params;
	const Text = (Query.q ?? "").slice(0, 200);
	const Page = Math.min(10, Math.max(1, Number(Query.page) || 1));
	const Outcome = await SearchEverything(Viewer, { Text, Type: (Query.type || null) as SearchType | null, CommunityId: Query.community || null, When: (Query.when || null) as When | null, Page }).catch((Caught) => {
		if (Caught instanceof AppError) return Caught;
		throw Caught;
	});
	const Failure = Outcome instanceof AppError ? Outcome : null;
	const Found = Outcome instanceof AppError ? { Parsed: { Terms: [], Intents: [], When: null }, Groups: [], IsNear: false } : Outcome;
	const HrefOf = (Changes: Params) => `/search?${new URLSearchParams(Object.entries({ q: Text, type: Query.type ?? "", community: Query.community ?? "", when: Query.when ?? "", ...Changes }).filter(([, Value]) => Value) as [string, string][])}`;
	const Labels: Record<SearchType, string> = { posts: T("Posts"), events: T("Events"), listings: T("Marketplace"), help: T("Help"), businesses: T("Businesses"), communities: T("Communities"), people: T("People"), pages: T("Community pages") };
	const Moments: Record<When, string> = { today: T("today"), tomorrow: T("tomorrow"), weekend: T("this weekend"), week: T("the next 7 days"), past_week: T("the past week"), past_month: T("the past month") };
	const Meanings: Record<Intent, string> = { events: T("events"), borrow: T("borrowing"), recommend: T("recommendations"), free: T("free things"), buy: T("things for sale"), help: T("help"), lost: T("lost and found"), issue: T("reported issues") };
	const Understood = [...Found.Parsed.Terms.map((Term) => Text.split(/[^\p{L}\p{N}]+/u).find((Word) => Fold(Word) === Term.Text) ?? Term.Text), ...Found.Parsed.Intents.map((Name) => Meanings[Name]), ...(Found.Parsed.MaxCents === undefined ? [] : [T("up to {price}", { price: FormatPrice(Found.Parsed.MaxCents, T.Language) })]), ...(Found.Parsed.When && !Query.when ? [Moments[Found.Parsed.When]] : [])];
	const HasQuery = Boolean(Text || Query.when || Query.type);
	const Total = Found.Groups.reduce((Sum, Group) => Sum + Group.Hits.length, 0);
	return (
		<div className="max-w-3xl">
			<h1 className="mb-4 text-2xl">{T("Search")}</h1>
			<SearchControls Text={Text} Type={Query.type ?? ""} CommunityId={Query.community ?? ""} When={Query.when ?? ""} Communities={Mine.map((Community) => ({ Id: Community.Id, Name: Community.Name }))} />
			{HasQuery ? (
				<>
					<Tabs className="mt-4" Label={T("Kind of result")} Items={[{ Label: T("Everything"), Href: HrefOf({ type: "" }), IsActive: !Query.type }, ...(Object.keys(Labels) as SearchType[]).map((Type) => ({ Label: Labels[Type], Href: HrefOf({ type: Type }), IsActive: Query.type === Type }))]} />
					{Understood.length > 1 && Total > 0 && !Found.Groups.some((Group) => Group.IsOver) && <p className="mt-4 text-sm text-muted">{T("Searching for: {list}", { list: Understood.join(", ") })}</p>}
					{Found.Groups.filter((Group) => Group.IsOver).map((Group) => <p key="over" className="mt-4 text-sm text-muted">{T("Nothing up to {limit}. The nearest costs {price}.", { limit: FormatPrice(Found.Parsed.MaxCents!, T.Language), price: FormatPrice(Group.Hits[0]!.PriceCents!, T.Language) })}</p>)}
					{Found.IsNear && Total > 0 && <p className="mt-4 text-sm text-muted">{T("No exact match. These are spelled similarly.")}</p>}
					{Failure ? <Empty Icon={<SearchX />} Title={T(Failure.message)} Text={T("Your search is still here. Try it again in a minute.")} /> : Total === 0 ? (
						<Empty
							Icon={<SearchX />}
							Title={Text ? T("Nothing found for “{text}”", { text: Text }) : T("Nothing found")}
							Text={Text ? T("Try fewer words or another filter. Or ask: somebody nearby may know.") : T("Try another filter.")}
							Action={<>{Text && <LinkButton Kind="primary" href="/create?kind=question">{T("Ask your neighbors")}</LinkButton>}{(Query.type || Query.when || Query.community) && <LinkButton href={HrefOf({ type: "", when: "", community: "" })}>{T("Clear filters")}</LinkButton>}</>}
						/>
					) : (
						<div className="mt-5 space-y-8">
							{Found.Groups.map((Group) => (
								<section key={Group.Type} aria-label={Labels[Group.Type]}>
									{!Query.type && <div className="flex items-baseline justify-between"><h2 className="text-lg">{Labels[Group.Type]}</h2>{Group.HasMore && <Link href={HrefOf({ type: Group.Type })} className="inline-flex min-h-6 items-center text-sm font-medium text-brand-ink hover:underline">{T("See all")}<span className="sr-only">: {Labels[Group.Type]}</span></Link>}</div>}
									{Group.IsLater && <p className="mt-1 text-sm text-muted">{T("Nothing for {time}. This is what comes next.", { time: Moments[(Query.when as When | undefined) ?? Found.Parsed.When ?? "week"] ?? T("the next 7 days") })}</p>}
									<ul className="divide-y divide-line">{Group.Hits.map((Hit) => <li key={Hit.Id}><Result Hit={Hit} T={T} /></li>)}</ul>
								</section>
							))}
							{Query.type && (Page > 1 || Found.Groups[0]?.HasMore) && (
								<nav aria-label={T("Pages")} className="flex justify-between">
									{Page > 1 ? <LinkButton href={HrefOf({ page: String(Page - 1) })}>{T("Previous")}</LinkButton> : <span />}
									{Found.Groups[0]?.HasMore && <LinkButton href={HrefOf({ page: String(Page + 1) })}>{T("Next")}</LinkButton>}
								</nav>
							)}
						</div>
					)}
				</>
			) : <Ideas T={T} />}
		</div>
	);
}

function Marked(Props: { Text: string; Words: string[] }) {
	return MarkMatches(Props.Text, Props.Words).map((Piece, Position) => (Piece.IsMatch ? <mark key={Position} className="rounded-sm bg-brand-soft px-0.5 font-medium text-brand-ink">{Piece.Text}</mark> : Piece.Text));
}

function Result(Props: { Hit: SearchHit; T: Translate }) {
	const { Hit, T } = Props;
	const Kind = Hit.Type === "events" ? EventCategories[Hit.Category as "gathering"] : Hit.Type === "posts" ? PostCategories[Hit.Category as "general"] : Hit.Type === "listings" ? ListingCategories[Hit.Topic as "other"] : Hit.Type === "help" ? HelpCategories[Hit.Category as "other"] : Hit.Type === "businesses" ? BusinessCategories[Hit.Category as "other"] : Hit.Type === "communities" ? CommunityKinds[Hit.Category as "group"] : null;
	const Facts = [
		Hit.Type === "events" && Hit.At ? FormatDate(Hit.At, T.Language, { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }) : null,
		Hit.Type === "listings" ? PriceLabel(T, { Type: Hit.Category as "sale", PriceCents: Hit.PriceCents }) : null,
		Hit.MoreDates ? T.Count(Hit.MoreDates, "{n} more date", "{n} more dates") : null,
		Kind ? T(Kind) : null,
		Hit.Type === "people" ? T("Also in {community}", { community: Hit.Meta }) : Hit.Meta,
		(Hit.Type === "posts" || Hit.Type === "help") && Hit.At ? FormatDate(Hit.At, T.Language, { day: "numeric", month: "short", year: "numeric" }) : null,
	].filter(Boolean);
	const Shown = `${Hit.Title} ${Hit.Text}`;
	const Words = Hit.Matched.map((Word) => MarkMatches(Shown, [Word]).find((Piece) => Piece.IsMatch)?.Text ?? Word).map((Word) => (T.Language === "sk" ? `„${Word}“` : `“${Word}”`)).join(", ");
	const Why = Hit.IsNear ? T("Similar spelling") : Hit.MatchedIn === "topic" && Kind ? T("In the category {name}", { name: T(Kind) }) : Hit.Matched.length === 0 ? (Hit.MatchedIn === "date" ? T("Matches the date") : null) : Hit.MatchedIn === "title" ? (Hit.Type === "people" ? null : T("{words} in the title", { words: Words })) : T("{words} in the text", { words: Words });
	const IsOutside = Hit.Href.startsWith("http");
	const Boxed = (Icon: ReactNode, Tone: string) => <span aria-hidden className={`flex size-12 shrink-0 items-center justify-center rounded-md [&_svg]:size-5 ${Tone}`}>{Icon}</span>;
	const Lead = Hit.Type === "events" && Hit.At ? <DateBlock Value={Hit.At} Language={T.Language} /> : Hit.Type === "people" ? <Avatar Name={Hit.Title} Image={Hit.Image} /> : Hit.Type === "listings" ? <ListingThumb MediaId={Hit.MediaId} Category={Hit.Topic} className="size-12" /> : Hit.MediaId ? <Picture MediaId={Hit.MediaId} Alt="" Width={160} className="size-12 shrink-0 rounded-md bg-sunken object-cover" /> : Hit.Type === "help" ? Boxed(<HandHeart />, "bg-plum-soft text-plum") : Hit.Type === "communities" ? Boxed(<KindIcon Kind={Hit.Category as "group"} />, "bg-brand-soft text-brand-ink") : Hit.Type === "businesses" ? <Avatar Name={Hit.Title} IsSquare className="size-12" /> : Hit.Type === "pages" ? Boxed(IsOutside ? <ExternalLink /> : Hit.Category === "space" ? <DoorOpen /> : Hit.Category === "rule" ? <ScrollText /> : <FileText />, "bg-sunken text-muted") : null;
	return (
		<Link href={Hit.Href} {...(IsOutside ? { target: "_blank", rel: "noopener nofollow ugc" } : {})} className="-mx-2 flex gap-3.5 rounded-md px-2 py-3.5 hover:bg-hover">
			{Lead}
			<span className="min-w-0 flex-1">
				<span lang={LangOf(Hit.Title || Hit.Text, T.Language)} className="block font-semibold wrap-anywhere"><Marked Text={Hit.Title || Hit.Text.slice(0, 80)} Words={Hit.Matched} /></span>
				<span className="mt-0.5 block text-sm text-muted">{Facts.join(" · ")}</span>
				{Hit.Title && Hit.Text && Hit.Type !== "people" && <span lang={LangOf(Hit.Text, T.Language)} className="mt-1 line-clamp-2 text-sm wrap-anywhere"><Marked Text={Hit.Text} Words={Hit.Matched} /></span>}
				{Why && <span className="mt-1 block text-xs text-muted">{Why}</span>}
			</span>
		</Link>
	);
}

function Ideas(Props: { T: Translate }) {
	const { T } = Props;
	const Examples = [T("events this weekend"), T("borrow a ladder"), T("recommend a plumber"), T("free furniture"), T("lost cat"), T("help with moving")];
	return (
		<div className="mt-8 grid gap-8 sm:grid-cols-2">
			<section>
				<h2 className="text-sm">{T("Ask the way you would ask a neighbor")}</h2>
				<ul className="mt-2 -ml-2">{Examples.map((Example) => <li key={Example}><Link href={`/search?q=${encodeURIComponent(Example)}`} className="flex min-h-10 items-center rounded-md px-2 text-brand-ink hover:bg-hover pointer-coarse:min-h-11">{Example}</Link></li>)}</ul>
			</section>
			<section>
				<h2 className="text-sm">{T("Or look around")}</h2>
				<ul className="mt-2 -ml-2">
					{[{ Href: "/events", Icon: <CalendarDays />, Label: T("Events") }, { Href: "/market", Icon: <Tag />, Label: T("Marketplace") }, { Href: "/help", Icon: <HandHeart />, Label: T("Help") }].map((Item) => <li key={Item.Href}><Link href={Item.Href} className="flex min-h-10 items-center gap-2.5 rounded-md px-2 hover:bg-hover pointer-coarse:min-h-11 [&_svg]:size-[18px] [&_svg]:text-muted">{Item.Icon}{Item.Label}</Link></li>)}
				</ul>
				<p className="mt-3 text-sm text-muted">{T("Search covers your communities, public events and communities, and local businesses. Private messages are never searched here.")}</p>
			</section>
		</div>
	);
}
