import { BookOpen, Building, CalendarDays, ChevronRight, ExternalLink, HandHeart, Landmark, Map as MapIcon, PawPrint, Store, Tag, TriangleAlert, Users } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";

import { BusinessImage, CategoryLabel, FormatDistance, OpenText, RatingText } from "@/features/business/parts";
import { NewsSlot, SponsoredSlot } from "@/features/business/sponsored-slot";
import { LangOf } from "@/features/feed/text";
import { ListingIcons } from "@/features/market/icons";
import { PriceText } from "@/features/market/labels";
import { CommunityKinds, ListingTypes } from "@/lib/catalog";
import { GetT } from "@/server/i18n";
import { GetScope } from "@/server/permissions";
import { GetOrigin } from "@/server/services/businesses";
import { GetDiscover } from "@/server/services/discover";
import { RequirePageViewer } from "@/server/session";
import { LinkButton } from "@/ui/button";
import { Avatar, PageHeader, Picture, VerifiedMark } from "@/ui/display";
import { Ago, FormatDate } from "@/ui/time";

export async function generateMetadata(): Promise<Metadata> {
	return { title: (await GetT())("Discover") };
}

function Section(Props: { Title: string; Href?: string; Label?: string; children: ReactNode }) {
	return (
		<section>
			<div className="mb-2 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
				<h2 className="text-lg">{Props.Title}</h2>
				{Props.Href && <Link href={Props.Href} className="-my-2 inline-flex min-h-9 shrink-0 items-center text-sm font-medium text-brand-ink hover:underline hover:underline-offset-2 pointer-coarse:min-h-11">{Props.Label}</Link>}
			</div>
			{Props.children}
		</section>
	);
}

function NoPhoto(Props: { Category: string; Label: string }) {
	const Icon = ListingIcons[Props.Category as keyof typeof ListingIcons] ?? ListingIcons.other;
	return <span aria-hidden className="flex aspect-[4/3] flex-col items-center justify-center gap-1.5 rounded-md bg-sunken text-line-strong"><Icon className="size-7 stroke-[1.3]" /><span className="text-sm font-medium text-muted">{Props.Label}</span></span>;
}

export default async function DiscoverPage() {
	const [Viewer, T] = await Promise.all([RequirePageViewer(), GetT()]);
	const Scope = await GetScope(Viewer.Id);
	const From = await GetOrigin(Viewer, Scope.Communities, Scope.Active);
	const Found = await GetDiscover(Viewer, { Ids: Scope.Ids, Communities: Scope.Communities, From });
	const { Counts } = Found;
	const Sections = [
		{ Label: T("Marketplace"), Hint: Counts.Listings > 0 ? T.Count(Counts.Listings, "{n} thing available", "{n} things available") : T("Sell, give, or lend"), Href: "/market", Icon: Tag },
		{ Label: T("Help"), Hint: Counts.Help > 0 ? T.Count(Counts.Help, "{n} open request", "{n} open requests") : T("Ask for or offer help"), Href: "/help", Icon: HandHeart },
		{ Label: T("Events"), Hint: Found.Upcoming[0] ? T("Next: {date}", { date: FormatDate(Found.Upcoming[0].StartsAt, T.Language, { weekday: "short", day: "numeric", month: "short" }) }) : T("See what is planned"), Href: "/events", Icon: CalendarDays },
		{ Label: T("Directory"), Hint: T("Shops and services"), Href: "/directory", Icon: Store },
		{ Label: T("Communities"), Hint: T("Find or start one"), Href: "/communities", Icon: Users },
		{ Label: T("Lost & found"), Hint: Counts.Lost > 0 ? T.Count(Counts.Lost, "{n} open notice", "{n} open notices") : T("Pets, keys, bags"), Href: "/lost", Icon: PawPrint },
		{ Label: T("Issues"), Hint: Counts.Issues > 0 ? T.Count(Counts.Issues, "{n} being handled", "{n} being handled") : T("Report something broken"), Href: "/issues", Icon: TriangleAlert },
		{ Label: T("Shared spaces"), Hint: T("Book a room or laundry"), Href: "/facilities", Icon: Building },
	];
	return (
		<>
			<PageHeader Title={T("Discover")} Description={T("What is around you, and who to do it with.")} Actions={<LinkButton href="/discover/map" Icon={<MapIcon />}>{T("Open the map")}</LinkButton>} />
			<nav aria-label={T("Sections")}>
				<ul className="grid grid-cols-2 gap-x-3 gap-y-0.5 border-y border-line py-2 lg:grid-cols-4">
					{Sections.map((Item) => (
						<li key={Item.Href}>
							<Link href={Item.Href} className="-mx-2 flex min-h-14 items-center gap-3 rounded-md px-2 py-1.5 hover:bg-hover">
								<Item.Icon className="size-5 shrink-0 text-brand" strokeWidth={1.75} aria-hidden />
								<span className="min-w-0"><span className="line-clamp-2 font-medium">{Item.Label}</span><span className="line-clamp-2 text-sm text-muted">{Item.Hint}</span></span>
							</Link>
						</li>
					))}
				</ul>
			</nav>
			<div className="mt-8 grid grid-cols-[minmax(0,1fr)] gap-x-12 gap-y-10 lg:grid-cols-[minmax(0,1fr)_320px]">
				<div className="min-w-0 space-y-10">
					<Section Title={T("Things to do")} Href="/events" Label={T("All events")}>
						{Found.Upcoming.length === 0 ? (
							<p className="border-t border-line py-4 text-muted">{T("Nothing is planned yet. A walk, a coffee in the courtyard, or a swap is enough to start.")} <Link href="/events/new" className="font-medium text-brand-ink underline underline-offset-2">{T("Plan an event")}</Link></p>
						) : (
							<ul className="divide-y divide-line border-t border-line">
								{Found.Upcoming.map((Item) => (
									<li key={Item.Id}>
										<Link href={`/events/${Item.Id}`} className="group flex items-center gap-4 py-3">
											<span className="w-11 shrink-0 text-center"><span className="block text-xs font-medium text-clay uppercase">{FormatDate(Item.StartsAt, T.Language, { month: "short" })}</span><span className="block text-xl leading-tight font-semibold tabular-nums">{FormatDate(Item.StartsAt, T.Language, { day: "numeric" }).replace(".", "")}</span></span>
											<span className="min-w-0 flex-1">
												<span lang={LangOf(Item.Title, T.Language)} className="line-clamp-2 font-medium group-hover:underline group-hover:underline-offset-2">{Item.Title}</span>
												<span className="block truncate text-sm text-muted">{FormatDate(Item.StartsAt, T.Language, { weekday: "long", hour: "numeric", minute: "2-digit" })}{Item.Venue && `, ${Item.Venue}`}</span>
												<span className="block truncate text-sm text-muted">{Item.CommunityName}{Item.Going > 0 && `, ${T.Count(Item.Going, "{n} going", "{n} going")}`}</span>
											</span>
											{Item.CoverId && <Picture MediaId={Item.CoverId} Alt="" Width={480} className="h-16 w-24 shrink-0 rounded-md bg-sunken object-cover" />}
										</Link>
									</li>
								))}
							</ul>
						)}
					</Section>
					{Found.Market.length > 0 && (
						<Section Title={T("From the marketplace")} Href="/market" Label={T("All listings")}>
							<ul className="grid grid-cols-2 gap-x-3 min-[400px]:grid-cols-3 gap-y-4 sm:gap-x-4">
								{Found.Market.map((Item) => (
									<li key={Item.Id} className="min-w-0">
										<Link href={`/market/${Item.Id}`} className="group block">
											{Item.MediaId ? <Picture MediaId={Item.MediaId} Alt="" Width={480} className="aspect-[4/3] w-full rounded-md bg-sunken object-cover" /> : <NoPhoto Category={Item.Category} Label={T(ListingTypes[Item.Type])} />}
											<span lang={LangOf(Item.Title, T.Language)} className="mt-1.5 block truncate text-sm font-medium group-hover:underline">{Item.Title}</span>
											<span className="block truncate text-sm text-muted">{Item.Type === "wanted" && Item.PriceCents !== null && `${T("Wanted")}. `}{PriceText(T, Item)}</span>
										</Link>
									</li>
								))}
							</ul>
						</Section>
					)}
					<Section Title={From ? T("Services near you") : T("Shops and services")} Href="/directory" Label={T("Open the directory")}>
						{!From && <p className="mb-2 text-sm text-muted">{T("Choose your place to see only what is close to you.")} <Link href="/settings/profile" className="font-medium text-brand-ink underline underline-offset-2">{T("Choose your place")}</Link></p>}
						<NewsSlot From={From} className="mb-3" />
						{Found.Places.length === 0 ? (
							<p className="border-t border-line py-4 text-muted">{T("No businesses here yet. Add the bakery you like or the plumber who came on time.")} <Link href="/directory/new" className="font-medium text-brand-ink underline underline-offset-2">{T("Suggest a business")}</Link></p>
						) : (
							<ul className="divide-y divide-line border-t border-line">
								{Found.Places.map((Item) => (
									<li key={Item.Id}>
										<Link href={`/directory/${Item.Slug}`} className="group flex items-center gap-4 py-3">
											<BusinessImage MediaId={Item.CoverId ?? Item.LogoId} Category={Item.Category} Width={160} className="size-14 rounded-md" />
											<span className="min-w-0 flex-1">
												<span className="block truncate font-medium group-hover:underline group-hover:underline-offset-2">{Item.Name}</span>
												<span className="flex flex-wrap items-center gap-x-2 text-sm"><span className="text-muted">{T(CategoryLabel(Item.Category))}</span><OpenText Hours={Item.Hours} Exceptions={Item.HourExceptions} T={T} />{Item.Km !== null && <span className="text-muted">{FormatDistance(Item.Km, T)}</span>}</span>
											</span>
											<RatingText Sum={Item.RatingSum} Count={Item.RatingCount} T={T} className="text-sm" />
										</Link>
									</li>
								))}
							</ul>
						)}
					</Section>
				</div>
				<div className="space-y-10">
					{Found.ToJoin.length > 0 && (
						<Section Title={T("Communities to join")} Href="/communities" Label={T("See all")}>
							<ul className="divide-y divide-line border-t border-line">
								{Found.ToJoin.map((Item) => (
									<li key={Item.Id}>
										<Link href={`/c/${Item.Slug}`} className="group flex gap-3 py-3">
											<Avatar Name={Item.Name} Image={Item.LogoId} IsSquare />
											<span className="min-w-0">
												<span className="block font-medium group-hover:underline group-hover:underline-offset-2">{Item.Name}{Item.IsVerified && <> <VerifiedMark Label={T("Official organization")} /></>}</span>
												<span className="block text-sm text-muted">{T(CommunityKinds[Item.Kind])}, {T.Count(Item.Members, "{n} member", "{n} members")}</span>
												{Item.Description && <span lang={LangOf(Item.Description, T.Language)} className="mt-0.5 line-clamp-2 text-sm">{Item.Description}</span>}
											</span>
										</Link>
									</li>
								))}
							</ul>
						</Section>
					)}
					<SponsoredSlot CommunityIds={Scope.Ids} />
					{Found.Help.length > 0 && (
						<Section Title={T("Neighbors and help")} Href="/help" Label={T("See all")}>
							<ul className="divide-y divide-line border-t border-line">
								{Found.Help.map((Item) => <li key={Item.Id}><Link href={`/help/${Item.Id}`} className="group flex items-center gap-3 py-3"><HandHeart className="size-[18px] shrink-0 text-brand" aria-hidden /><span className="min-w-0 flex-1"><span lang={LangOf(Item.Title, T.Language)} className="line-clamp-2 font-medium group-hover:underline group-hover:underline-offset-2">{Item.Title}</span><span className="block truncate text-sm text-muted">{[Item.Direction === "offer" ? T("Offers help") : T("Needs help"), Item.Timing].filter(Boolean).join(", ")}</span></span></Link></li>)}
							</ul>
						</Section>
					)}
					<Section Title={T("Community information")}>
						<ul className="divide-y divide-line border-t border-line">
							{Found.News.map((Item) => <li key={Item.Id}><Link href={`/p/${Item.Id}`} className="group flex gap-3 py-3"><Landmark className="mt-0.5 size-[18px] shrink-0 text-sky" aria-hidden /><span className="min-w-0"><span className="line-clamp-2 font-medium group-hover:underline group-hover:underline-offset-2">{Item.Title || Item.Body}</span><span className="block truncate text-sm text-muted">{Item.CommunityName}, <Ago Value={Item.PublishAt} Language={T.Language} /></span></span></Link></li>)}
							{Found.Shortcuts.map((Item) => <li key={Item.Url + Item.Label}><a href={Item.Url} target="_blank" rel="noopener nofollow ugc" className="flex min-h-11 items-center gap-3 py-2 font-medium hover:text-brand-ink"><ExternalLink className="size-[18px] shrink-0 text-muted" aria-hidden /><span className="min-w-0 truncate">{Item.Label}</span><span className="sr-only">{T("opens in a new window")}</span></a></li>)}
							{Scope.Communities.filter((Item) => Scope.Ids.includes(Item.Id)).slice(0, 3).map((Item) => <li key={Item.Id}><Link href={`/c/${Item.Slug}`} className="flex min-h-11 items-center gap-3 py-2 font-medium hover:text-brand-ink"><BookOpen className="size-[18px] shrink-0 text-muted" aria-hidden /><span className="min-w-0 flex-1 truncate">{T("Rules and contacts: {name}", { name: Item.Name })}</span><ChevronRight className="size-4 text-muted" aria-hidden /></Link></li>)}
							{Scope.Ids.length === 0 && <li className="py-4 text-muted">{T("Official notices and useful links appear here once you join a community.")}</li>}
						</ul>
					</Section>
				</div>
			</div>
		</>
	);
}
