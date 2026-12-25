import { HandHeart, Tag } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

import { HelpCategories, ListingTypes } from "@/lib/catalog";
import { GetT } from "@/server/i18n";
import type { LoadAround } from "@/server/services/feed";
import { Picture } from "@/ui/display";
import { FormatDate, FormatPrice } from "@/ui/time";

import { DateBlock } from "./attachment";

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

export async function AroundPanel(Props: { Data: Around }) {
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
							<span className="min-w-0"><span className="block truncate font-medium">{Item.Title}</span><span className="block truncate text-sm text-muted">{FormatDate(Item.StartsAt, T.Language, { weekday: "short", hour: "numeric", minute: "2-digit" })}{Item.MyStatus === "going" ? ` · ${T("You are going")}` : Item.Venue && ` · ${Item.Venue}`}</span></span>
						</Link>
					</li>
				))}
				{Data.Events.length === 0 && <li className="px-2 py-1 text-sm text-muted">{T("Nothing planned yet.")} <Link href="/events/new" className="font-medium text-brand-ink hover:underline">{T("Plan an event")}</Link></li>}
			</Section>
			{Data.Help.length > 0 && (
				<Section Title={T("Neighbors looking for help")} Href="/help" Label={T("See all")}>
					{Data.Help.map((Item) => (
						<li key={Item.Id}>
							<Link href={`/help/${Item.Id}`} className={Row}>
								<span className="min-w-0"><span className="line-clamp-2 leading-snug font-medium">{Item.Title}</span><span className="block truncate text-sm text-muted">{[Item.Name, Item.Timing || T(HelpCategories[Item.Category as "other"] ?? HelpCategories.other)].join(" · ")}</span></span>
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
								{Item.MediaId ? <Picture MediaId={Item.MediaId} Alt="" Width={160} className="size-11 shrink-0 rounded-md bg-sunken object-cover" /> : <span aria-hidden className="flex size-11 shrink-0 items-center justify-center rounded-md bg-clay-soft text-clay"><Tag className="size-5" /></span>}
								<span className="min-w-0"><span className="block truncate font-medium">{Item.Title}</span><span className="block text-sm text-muted">{PriceOf(Item, T)}</span></span>
							</Link>
						</li>
					))}
				</Section>
			)}
		</div>
	);
}

function PriceOf(Item: Around["Listings"][number], T: Awaited<ReturnType<typeof GetT>>) {
	return Item.Type === "free" ? T("Free") : Item.PriceCents !== null ? FormatPrice(Item.PriceCents, T.Language, Item.Currency) : T(ListingTypes[Item.Type]);
}

export async function AroundStrip(Props: { Data: Around }) {
	const T = await GetT();
	const { Data } = Props;
	if (Data.Events.length + Data.Help.length + Data.Listings.length === 0) return null;
	const Tile = "flex h-full w-60 items-center gap-3 rounded-lg border border-line bg-surface p-2.5 active:bg-hover";
	return (
		<section aria-label={T("Around you")} className="xl:hidden">
			<ul className="-mx-4 flex snap-x scroll-px-4 gap-2.5 overflow-x-auto px-4 pb-1 [scrollbar-width:none] sm:-mx-6 sm:scroll-px-6 sm:px-6 lg:-mx-8 lg:scroll-px-8 lg:px-8">
				{Data.Events.slice(0, 3).map((Item) => (
					<li key={Item.Id} className="snap-start"><Link href={`/events/${Item.Id}`} className={Tile}><DateBlock Value={Item.StartsAt} Language={T.Language} /><span className="min-w-0"><span className="block truncate font-medium">{Item.Title}</span><span className="block truncate text-sm text-muted">{FormatDate(Item.StartsAt, T.Language, { weekday: "short", hour: "numeric", minute: "2-digit" })}</span></span></Link></li>
				))}
				{Data.Help.slice(0, 2).map((Item) => (
					<li key={Item.Id} className="snap-start"><Link href={`/help/${Item.Id}`} className={Tile}><span aria-hidden className="flex size-12 shrink-0 items-center justify-center rounded-md bg-plum-soft text-plum"><HandHeart className="size-5" /></span><span className="min-w-0"><span className="block truncate font-medium">{Item.Title}</span><span className="block truncate text-sm text-muted">{T("{name} needs help", { name: Item.Name.split(" ")[0]! })}</span></span></Link></li>
				))}
				{Data.Listings.slice(0, 3).map((Item) => (
					<li key={Item.Id} className="snap-start"><Link href={`/market/${Item.Id}`} className={Tile}>{Item.MediaId ? <Picture MediaId={Item.MediaId} Alt="" Width={160} className="size-12 shrink-0 rounded-md bg-sunken object-cover" /> : <span aria-hidden className="flex size-12 shrink-0 items-center justify-center rounded-md bg-clay-soft text-clay"><Tag className="size-5" /></span>}<span className="min-w-0"><span className="block truncate font-medium">{Item.Title}</span><span className="block truncate text-sm text-muted">{PriceOf(Item, T)}</span></span></Link></li>
				))}
			</ul>
		</section>
	);
}
