import { CircleHelp, HandHeart } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

import { HelpCategories } from "@/lib/catalog";
import { GetT } from "@/server/i18n";
import type { LoadAround } from "@/server/services/feed";
import { FormatDate } from "@/ui/time";

import { DateBlock, ListingThumb } from "./attachment";
import { PriceLabel } from "./price";
import { LangOf } from "./text";

type Around = Awaited<ReturnType<typeof LoadAround>>;

function Section(Props: { Title: string; Href: string; Label: string; children: ReactNode }) {
	return (
		<section>
			<div className="mb-1 flex items-baseline justify-between gap-2">
				<h2 className="text-sm">{Props.Title}</h2>
				<Link href={Props.Href} className="text-sm font-medium text-brand-ink hover:underline" aria-label={`${Props.Label}: ${Props.Title}`}>{Props.Label}</Link>
			</div>
			<ul className="-mx-2">{Props.children}</ul>
		</section>
	);
}

export async function AroundPanel(Props: { Data: Around; Base?: string }) {
	const T = await GetT();
	const { Data } = Props;
	const Row = "flex items-center gap-3 rounded-md px-2 py-2 hover:bg-hover";
	return (
		<div className="space-y-7">
			<Section Title={T("Coming up")} Href="/events" Label={T("See all")}>
				{Data.Events.map((Item) => (
					<li key={Item.Id}>
						<Link href={`/events/${Item.Id}`} className={Row}>
							<DateBlock Value={Item.StartsAt} Language={T.Language} className="size-11" />
							<span className="min-w-0"><span lang={LangOf(Item.Title, T.Language)} className="block truncate font-medium">{Item.Title}</span><span className="block truncate text-sm text-muted">{FormatDate(Item.StartsAt, T.Language, { weekday: "short", hour: "numeric", minute: "2-digit" })}{Item.MyStatus === "going" ? ` · ${T("You are going")}` : Item.Venue && ` · ${Item.Venue}`}</span></span>
						</Link>
					</li>
				))}
				{Data.Events.length === 0 && <li className="px-2 py-1 text-sm text-muted">{T("Nothing planned yet.")} <Link href="/events/new" className="font-medium text-brand-ink hover:underline">{T("Plan an event")}</Link></li>}
			</Section>
			{Data.Questions.length > 0 && (
				<Section Title={T("Can you answer?")} Href={`${Props.Base ?? "/home"}?mode=latest&category=question`} Label={T("See all")}>
					{Data.Questions.map((Item) => (
						<li key={Item.Id}>
							<Link href={`/p/${Item.Id}#discussion`} className={Row}>
								<span className="min-w-0"><span lang={LangOf(Item.Title || Item.Body, T.Language)} className="line-clamp-2 leading-snug font-medium">{Item.Title || Item.Body}</span><span className="block truncate text-sm text-muted">{T("{name} is waiting for an answer", { name: Item.Name.split(" ")[0]! })}</span></span>
							</Link>
						</li>
					))}
				</Section>
			)}
			{Data.Help.length > 0 && (
				<Section Title={T("Neighbors who need help")} Href="/help" Label={T("See all")}>
					{Data.Help.map((Item) => (
						<li key={Item.Id}>
							<Link href={`/help/${Item.Id}`} className={Row}>
								<span className="min-w-0"><span lang={LangOf(Item.Title, T.Language)} className="line-clamp-2 leading-snug font-medium">{Item.Title}</span><span className="block truncate text-sm text-muted">{[Item.Name, Item.Timing || T(HelpCategories[Item.Category as "other"] ?? HelpCategories.other)].join(" · ")}</span></span>
							</Link>
						</li>
					))}
				</Section>
			)}
			{Data.Listings.length > 0 && (
				<Section Title={T("Fresh in the marketplace")} Href="/market" Label={T("See all")}>
					{Data.Listings.map((Item) => (
						<li key={Item.Id}>
							<Link href={`/market/${Item.Id}`} className={Row}>
								<ListingThumb MediaId={Item.MediaId} Category={Item.Category} className="size-11" />
								<span className="min-w-0"><span lang={LangOf(Item.Title, T.Language)} className="block truncate font-medium">{Item.Title}</span><span className="block text-sm text-muted">{PriceLabel(T, Item)}</span></span>
							</Link>
						</li>
					))}
				</Section>
			)}
		</div>
	);
}

export async function AroundStrip(Props: { Data: Around; ShownIds: string[] }) {
	const T = await GetT();
	const Fresh = <Item extends { Id: string }>(Items: Item[]) => Items.filter((Item) => !Props.ShownIds.includes(Item.Id));
	const Data = { Questions: Fresh(Props.Data.Questions), Events: Fresh(Props.Data.Events), Help: Fresh(Props.Data.Help), Listings: Fresh(Props.Data.Listings) };
	if (Data.Questions.length + Data.Events.length + Data.Help.length + Data.Listings.length === 0) return null;
	const Tile = "flex h-full w-[min(15rem,78vw)] items-center gap-3 rounded-lg border border-line bg-surface p-2.5 active:bg-hover";
	return (
		<section aria-label={T("Around you")} className="py-5 xl:hidden">
			<ul className="-mx-4 flex snap-x scroll-px-4 gap-2.5 overflow-x-auto px-4 pb-1 [scrollbar-width:none] sm:-mx-6 sm:scroll-px-6 sm:px-6 lg:-mx-8 lg:scroll-px-8 lg:px-8">
				{Data.Questions.slice(0, 2).map((Item) => (
					<li key={Item.Id} className="snap-start"><Link href={`/p/${Item.Id}#discussion`} className={Tile}><span aria-hidden className="flex size-12 shrink-0 items-center justify-center rounded-md bg-sky-soft text-sky"><CircleHelp className="size-5" /></span><span className="min-w-0"><span lang={LangOf(Item.Title || Item.Body, T.Language)} className="block truncate font-medium">{Item.Title || Item.Body}</span><span className="block truncate text-sm text-muted">{T("Can you answer?")}</span></span></Link></li>
				))}
				{Data.Events.slice(0, 3).map((Item) => (
					<li key={Item.Id} className="snap-start"><Link href={`/events/${Item.Id}`} className={Tile}><DateBlock Value={Item.StartsAt} Language={T.Language} /><span className="min-w-0"><span lang={LangOf(Item.Title, T.Language)} className="block truncate font-medium">{Item.Title}</span><span className="block truncate text-sm text-muted">{FormatDate(Item.StartsAt, T.Language, { weekday: "short", hour: "numeric", minute: "2-digit" })}</span></span></Link></li>
				))}
				{Data.Help.slice(0, 2).map((Item) => (
					<li key={Item.Id} className="snap-start"><Link href={`/help/${Item.Id}`} className={Tile}><span aria-hidden className="flex size-12 shrink-0 items-center justify-center rounded-md bg-plum-soft text-plum"><HandHeart className="size-5" /></span><span className="min-w-0"><span lang={LangOf(Item.Title, T.Language)} className="block truncate font-medium">{Item.Title}</span><span className="block truncate text-sm text-muted">{T("{name} needs help", { name: Item.Name.split(" ")[0]! })}</span></span></Link></li>
				))}
				{Data.Listings.slice(0, 3).map((Item) => (
					<li key={Item.Id} className="snap-start"><Link href={`/market/${Item.Id}`} className={Tile}><ListingThumb MediaId={Item.MediaId} Category={Item.Category} className="size-12" /><span className="min-w-0"><span lang={LangOf(Item.Title, T.Language)} className="block truncate font-medium">{Item.Title}</span><span className="block truncate text-sm text-muted">{PriceLabel(T, Item)}</span></span></Link></li>
				))}
			</ul>
		</section>
	);
}
