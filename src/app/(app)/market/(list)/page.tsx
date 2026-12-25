import { Ellipsis, Handshake, Plus, ShoppingBasket, Tag } from "lucide-react";
import type { Metadata } from "next";

import { SponsoredSlot } from "@/features/business/sponsored-slot";
import { FilterRail, MarketToolbar, SearchBox } from "@/features/market/filters";
import { MakeHref } from "@/features/market/labels";
import { ListingLine, ListingTile } from "@/features/market/listing-tile";
import { First } from "@/features/market/load";
import { ListingTypes } from "@/lib/catalog";
import { GetT } from "@/server/i18n";
import { GetScope } from "@/server/permissions";
import { ListListings } from "@/server/services/listings";
import { RequirePageViewer } from "@/server/session";
import { LinkButton } from "@/ui/button";
import { Empty, Tabs } from "@/ui/display";
import { Menu } from "@/ui/menu";

export async function generateMetadata(): Promise<Metadata> {
	return { title: (await GetT())("Marketplace") };
}

export default async function MarketPage(Props: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
	const [Viewer, T, Raw] = await Promise.all([RequirePageViewer(), GetT(), Props.searchParams]);
	const Query = Object.fromEntries(Object.entries(Raw).map(([Name, Value]) => [Name, First(Value)]));
	const Scope = await GetScope(Viewer.Id);
	const HasOthers = Scope.Active !== null && Scope.Communities.length > 1;
	const CommunityIds = Query.near === "1" ? Scope.Communities.map((Community) => Community.Id) : Scope.Ids;
	const Cents = (Value: string | undefined) => (Value && Number.isFinite(Number(Value)) ? Math.round(Number(Value) * 100) : undefined);
	const Page = Math.max(1, Number.parseInt(Query.page ?? "1", 10) || 1);
	const Found = await ListListings(Viewer, { CommunityIds, Type: Query.type as "sale", Category: Query.category as "tools", Condition: Query.condition as "good", MinCents: Cents(Query.min), MaxCents: Cents(Query.max), Query: Query.q || undefined, Sort: Query.sort as "recent", IsSavedOnly: Query.saved === "1", Page });
	const IsFiltered = ["type", "category", "condition", "min", "max", "q", "saved"].some((Name) => Query[Name]);
	const At = (Values: Record<string, string | undefined>) => MakeHref("/market", { ...Query, page: undefined, ...Values });
	const ShowCommunity = CommunityIds.length > 1;
	return (
		<>
			<header className="mb-3 flex flex-wrap items-end justify-between gap-x-4 gap-y-2 sm:mb-5">
				<div className="min-w-0">
					<h1 className="truncate text-2xl">{T("Marketplace")}</h1>
					<p className="mt-1 text-muted max-sm:hidden">{T("Things that can stay in the neighborhood.")}</p>
				</div>
				<div className="flex max-w-full items-center gap-1 sm:shrink-0 sm:gap-2">
					<LinkButton href="/market/loans" Kind="ghost" Icon={<Handshake />} className="max-sm:hidden">{T("Loans")}</LinkButton>
					<LinkButton href="/market/mine" Kind="ghost" className="max-sm:hidden">{T("My listings")}</LinkButton>
					<LinkButton href="/market/new" Kind="primary" Icon={<Plus />}>{T("Add a listing")}</LinkButton>
					<div className="sm:hidden"><Menu Label={T("More from the marketplace")} Trigger={<Ellipsis />} Items={[{ Label: T("My listings"), Icon: <Tag />, Href: "/market/mine" }, { Label: T("Loans"), Icon: <Handshake />, Href: "/market/loans" }]} /></div>
				</div>
			</header>
			<div className="flex flex-col gap-1 sm:flex-row sm:items-end sm:gap-6">
				<Tabs Label={T("Kind of listing")} className="order-2 min-w-0 flex-1 sm:order-1" Items={[{ Label: T("All"), Href: At({ type: undefined }), IsActive: !Query.type }, ...Object.entries(ListingTypes).map(([Key, Label]) => ({ Label: T(Label), Href: At({ type: Key }), IsActive: Query.type === Key }))]} />
				<SearchBox Label={T("Search listings")} className="order-1 sm:order-2 sm:mb-1.5 sm:w-64" />
			</div>
			<div className="flex gap-10 sm:mt-4">
				<FilterRail HasOthers={HasOthers} />
				<div className="min-w-0 flex-1">
					<h2 className="sr-only">{T("Listings")}</h2>
					<MarketToolbar Total={Found.Total} HasOthers={HasOthers} />
					{Found.Items.length === 0 ? (
						IsFiltered ? (
							<Empty Icon={<ShoppingBasket />} Title={T("Nothing matches yet")} Text={T("Try fewer filters, or tell neighbors what you are looking for.")} Action={<><LinkButton href="/market">{T("Clear filters")}</LinkButton><LinkButton href="/market/new?type=wanted" Kind="primary">{T("Post what you need")}</LinkButton></>} />
						) : (
							<Empty Icon={<ShoppingBasket />} Title={T("The first listing could be yours")} Text={T("Sell, lend, or give away something you no longer need. It takes about a minute.")} Action={<LinkButton href="/market/new" Kind="primary">{T("Add a listing")}</LinkButton>} />
						)
					) : Query.view === "list" ? (
						<div className="divide-y divide-line border-y border-line">{Found.Items.map((Item) => <ListingLine key={Item.Id} T={T} Item={Item} ShowCommunity={ShowCommunity} />)}</div>
					) : (
						<div className="grid grid-cols-2 gap-x-3 gap-y-6 sm:grid-cols-3 sm:gap-x-5 sm:gap-y-8">{Found.Items.map((Item, Position) => <ListingTile key={Item.Id} T={T} Item={Item} ShowCommunity={ShowCommunity} IsEager={Position < 4} />)}</div>
					)}
					{(Page > 1 || Found.HasMore) && (
						<nav aria-label={T("Pages")} className="mt-8 flex items-center justify-between">
							{Page > 1 ? <LinkButton href={At({ page: Page > 2 ? String(Page - 1) : undefined })}>{T("Newer")}</LinkButton> : <span />}
							{Found.HasMore && <LinkButton href={At({ page: String(Page + 1) })}>{T("Older")}</LinkButton>}
						</nav>
					)}
					<div className="mt-10"><SponsoredSlot CommunityIds={Scope.Ids} /></div>
				</div>
			</div>
		</>
	);
}
