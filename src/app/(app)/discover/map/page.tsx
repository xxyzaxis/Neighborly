import { CalendarDays, List, Map as MapIcon, MapPinOff, Store, Tag, TriangleAlert, Users } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { CategoryLabel } from "@/features/business/parts";
import { KindIcon } from "@/features/discover/kinds";
import { MapView, type MapPoint } from "@/features/discover/map-view";
import { LangOf } from "@/features/feed/text";
import { CommunityKinds, IssueCategories, IssueStatuses } from "@/lib/catalog";
import { GetT } from "@/server/i18n";
import { GetScope } from "@/server/permissions";
import { GetOrigin } from "@/server/services/businesses";
import { GetMapPoints, type MapFilter } from "@/server/services/discover";
import { RequirePageViewer } from "@/server/session";
import { LinkButton } from "@/ui/button";
import { Cx } from "@/ui/cx";
import { Empty, PageHeader } from "@/ui/display";
import { FormatDate } from "@/ui/time";

export async function generateMetadata(): Promise<Metadata> {
	return { title: (await GetT())("Map") };
}

export default async function MapPage(Props: { searchParams: Promise<{ show?: string; view?: string }> }) {
	const [Viewer, T, Asked] = await Promise.all([RequirePageViewer(), GetT(), Props.searchParams]);
	const Scope = await GetScope(Viewer.Id);
	const From = await GetOrigin(Viewer, Scope.Communities, Scope.Active);
	const Filters: { Key: MapFilter; Label: string; Icon?: typeof Tag }[] = [
		{ Key: "all", Label: T("Everything") },
		{ Key: "events", Label: T("Events"), Icon: CalendarDays },
		{ Key: "businesses", Label: T("Businesses"), Icon: Store },
		{ Key: "issues", Label: T("Issues"), Icon: TriangleAlert },
		{ Key: "market", Label: T("Marketplace"), Icon: Tag },
		{ Key: "communities", Label: T("Communities"), Icon: Users },
	];
	const Filter = Filters.find((Item) => Item.Key === Asked.show)?.Key ?? "all";
	const IsList = Asked.view === "list";
	const Rows = await GetMapPoints(Viewer, { Ids: Scope.Ids, Communities: Scope.Communities, From }, Filter);
	const Points = Rows.map(({ StartsAt, Category, Total, Status, ...Point }): MapPoint => {
		const Things = Total ? T.Count(Total, "{n} thing available", "{n} things available") : null;
		const Subtitle =
			Point.Kind === "event" ? [FormatDate(StartsAt!, T.Language, { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }), Point.Subtitle].filter(Boolean).join(", ")
			: Point.Kind === "business" ? T(CategoryLabel(Category!))
			: Point.Kind === "issue" ? `${T(IssueCategories[Category as keyof typeof IssueCategories] ?? "Other")}, ${T(IssueStatuses[Status as keyof typeof IssueStatuses])}`
			: Point.Kind === "listing" ? (Things ?? "")
			: [T(CommunityKinds[Category as keyof typeof CommunityKinds]), Things].filter(Boolean).join(", ");
		return { ...Point, Subtitle };
	});
	const HrefWith = (Show: string, View: string) => {
		const Query = new URLSearchParams([...(Show === "all" ? [] : [["show", Show]]), ...(View === "map" ? [] : [["view", View]])]).toString();
		return `/discover/map${Query && `?${Query}`}`;
	};
	const Switch = (View: "map" | "list", Label: string, Icon: typeof List) => {
		const IsOn = (View === "list") === IsList;
		return <Link href={HrefWith(Filter, View)} scroll={false} aria-current={IsOn ? "true" : undefined} className={Cx("inline-flex h-9 items-center gap-1.5 rounded-sm px-3 text-sm font-medium pointer-coarse:h-11", IsOn ? "bg-brand-soft text-brand-ink" : "text-muted hover:text-ink")}><Icon className="size-4" aria-hidden />{Label}</Link>;
	};
	return (
		<>
			<PageHeader Back={{ Href: "/discover", Label: T("Discover") }} Title={T("Map")} className="mb-4" Actions={<nav aria-label={T("Map or list")} className="flex rounded-md border border-line bg-surface p-0.5">{Switch("map", T("Map"), MapIcon)}{Switch("list", T("List"), List)}</nav>} />
			<nav aria-label={T("Filter")} className="-mx-4 mb-4 flex gap-2 overflow-x-auto px-4 [scrollbar-width:none] sm:mx-0 sm:px-0">
				{Filters.map((Item) => <Link key={Item.Key} href={HrefWith(Item.Key, IsList ? "list" : "map")} scroll={false} aria-current={Item.Key === Filter ? "true" : undefined} className={Cx("inline-flex h-9 shrink-0 items-center gap-1.5 rounded-md border px-3 text-sm font-medium pointer-coarse:h-11", Item.Key === Filter ? "border-brand bg-brand-soft text-brand-ink" : "border-line bg-surface hover:bg-hover")}>{Item.Icon && <Item.Icon className="size-4" aria-hidden />}{Item.Label}</Link>)}
			</nav>
			{!IsList && <MapView IsFull Points={Points} Center={Points.length === 0 && From ? { ...From, Zoom: 14 } : undefined} className="h-[calc(100dvh-19rem)] min-h-80 lg:h-[calc(100dvh-15rem)]" />}
			{IsList && (Points.length === 0 ? (
				<Empty Icon={<MapPinOff />} Title={T("Nothing to show here")} Text={T("Events and issues appear when someone adds a place to them.")} Action={<LinkButton href="/discover/map?view=list">{T("Show everything")}</LinkButton>} />
			) : (
				<ul className="divide-y divide-line border-t border-line">
					{Points.map((Point) => <li key={Point.Id}><Link href={Point.Href} className="group flex items-center gap-3 py-3"><KindIcon Kind={Point.Kind} /><span className="min-w-0"><span lang={LangOf(Point.Title, T.Language)} className="block truncate font-medium group-hover:underline group-hover:underline-offset-2">{Point.Title}</span><span className="block truncate text-sm text-muted">{Point.Subtitle}</span></span></Link></li>)}
				</ul>
			))}
			<p className="mt-2 text-sm text-muted" aria-live="polite">{!IsList && Points.length === 0 ? T("Nothing to show here yet.") : T("Homes are never shown. Community areas and marketplace areas are approximate.")}</p>
		</>
	);
}
