import { Clock, Map as MapIcon, Plus, SearchX, Search as SearchIcon, Store } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { BusinessItem, CategoryIcons, type CategoryKey } from "@/features/business/parts";
import { NewsSlot } from "@/features/business/sponsored-slot";
import { BusinessCategories } from "@/lib/catalog";
import { GetT } from "@/server/i18n";
import { GetScope } from "@/server/permissions";
import { GetOrigin, ListBusinesses, ListMyBusinesses } from "@/server/services/businesses";
import { RequirePageViewer } from "@/server/session";
import { Button, LinkButton } from "@/ui/button";
import { Cx } from "@/ui/cx";
import { Empty, Notice, PageHeader } from "@/ui/display";
import { Input } from "@/ui/form";

type Query = { category?: string; q?: string; open?: string; rating?: string; sort?: string; page?: string };

export async function generateMetadata(): Promise<Metadata> {
	return { title: (await GetT())("Directory") };
}

export default async function DirectoryPage(Props: { searchParams: Promise<Query> }) {
	const [Viewer, T, Asked] = await Promise.all([RequirePageViewer(), GetT(), Props.searchParams]);
	const Scope = await GetScope(Viewer.Id);
	const From = await GetOrigin(Viewer, Scope.Communities, Scope.Active);
	const Category = Asked.category && Asked.category in BusinessCategories ? (Asked.category as CategoryKey) : undefined;
	const Page = Math.max(1, Math.min(50, Math.trunc(Number(Asked.page)) || 1));
	const [Result, Mine] = await Promise.all([
		ListBusinesses(Viewer, { Category, Query: Asked.q?.slice(0, 80), IsOpen: Asked.open === "1", MinRating: Asked.rating === "4" ? 4 : undefined, Sort: Asked.sort === "rating" || Asked.sort === "name" ? Asked.sort : "near", Page }, From),
		ListMyBusinesses(Viewer),
	]);
	const HrefWith = (Changes: Query) => {
		const Next = Object.entries({ ...Asked, page: undefined, ...Changes }).filter((Entry): Entry is [string, string] => typeof Entry[1] === "string" && Entry[1] !== "");
		return `/directory${Next.length > 0 ? `?${new URLSearchParams(Next)}` : ""}`;
	};
	const Total = Object.values(Result.Counts).reduce((Sum, Amount) => Sum + Amount, 0);
	const Shown = [...(Result.Featured ? [Result.Featured] : []), ...Result.Items];
	const IsFiltered = Boolean(Asked.q || Asked.open || Asked.rating || Category);
	const Chip = (Label: string, Href: string, IsOn: boolean, Icon?: React.ReactNode) => <Link key={Label} href={Href} scroll={false} aria-current={IsOn ? "true" : undefined} className={Cx("inline-flex h-9 shrink-0 items-center gap-1.5 rounded-md border px-3 text-sm font-medium pointer-coarse:h-11 [&_svg]:size-4", IsOn ? "border-brand bg-brand-soft text-brand-ink" : "border-line bg-surface hover:bg-hover")}>{Icon}{Label}</Link>;
	return (
		<>
			<PageHeader Title={T("Directory")} Description={From ? T("Shops, trades, and services near you, reviewed by neighbors.") : T("Shops, trades, and services, reviewed by neighbors.")} Actions={<><LinkButton href="/discover/map?show=businesses" Icon={<MapIcon />}>{T("Map")}</LinkButton><LinkButton href="/directory/new" Icon={<Plus />}>{T("Suggest a business")}</LinkButton></>} />
			{(Mine.Owned.length > 0 || Mine.Claims.length > 0) && (
				<section aria-label={T("Your businesses")} className="mb-5 flex flex-wrap items-center gap-x-4 gap-y-1 rounded-lg bg-sunken px-4 py-2.5 text-sm">
					<span className="font-medium">{T("Your businesses")}</span>
					{Mine.Owned.map((Item) => <Link key={Item.Id} href={`/directory/${Item.Slug}/manage`} className="inline-flex min-h-8 items-center gap-1.5 font-medium text-brand-ink underline-offset-2 hover:underline pointer-coarse:min-h-11"><Store className="size-4" aria-hidden />{Item.Name}</Link>)}
					{Mine.Claims.map((Item) => <Link key={Item.Id} href={`/directory/${Item.Slug}/claim`} className="inline-flex min-h-8 items-center text-muted underline-offset-2 hover:underline pointer-coarse:min-h-11">{Item.Name}: {Item.Status === "pending" ? T("request is being checked") : T("request not approved")}</Link>)}
				</section>
			)}
			<div className="grid gap-x-10 lg:grid-cols-[220px_minmax(0,1fr)]">
				<nav aria-label={T("Categories")} className="-mx-4 mb-4 overflow-x-auto px-4 [scrollbar-width:none] sm:mx-0 sm:px-0 lg:mb-0 lg:overflow-visible">
					<ul className="flex gap-2 lg:sticky lg:top-6 lg:flex-col lg:gap-0.5">
						{([undefined, ...Object.keys(BusinessCategories)] as (CategoryKey | undefined)[]).filter((Key) => !Key || Key === Category || Result.Counts[Key]).map((Key) => {
							const Icon = Key ? CategoryIcons[Key] : Store;
							const Amount = Key ? (Result.Counts[Key] ?? 0) : Total;
							return (
								<li key={Key ?? "all"} className="shrink-0">
									<Link href={HrefWith({ category: Key ?? "" })} scroll={false} aria-current={Key === Category ? "true" : undefined} className={Cx("flex h-10 items-center gap-2.5 rounded-md px-3 text-sm font-medium whitespace-nowrap pointer-coarse:h-11 max-lg:border", Key === Category ? "bg-brand-soft text-brand-ink max-lg:border-brand" : "text-muted hover:bg-hover hover:text-ink max-lg:border-line max-lg:bg-surface")}>
										<Icon className="size-4" aria-hidden /><span className="flex-1">{Key ? T(BusinessCategories[Key]) : T("All categories")}</span><span className="text-xs tabular-nums">{Amount}</span>
									</Link>
								</li>
							);
						})}
					</ul>
				</nav>
				<div className="min-w-0">
					<form role="search" action="/directory" className="flex gap-2">
						{Category && <input type="hidden" name="category" value={Category} />}
						{Asked.open === "1" && <input type="hidden" name="open" value="1" />}
						{Asked.rating === "4" && <input type="hidden" name="rating" value="4" />}
						{Asked.sort && <input type="hidden" name="sort" value={Asked.sort} />}
						<Input key={Asked.q} type="search" name="q" defaultValue={Asked.q} maxLength={80} aria-label={T("Search businesses and services")} placeholder={T("Bike repair, haircut, bakery")} />
						<Button type="submit" Icon={<SearchIcon />}><span className="max-sm:sr-only">{T("Search")}</span></Button>
					</form>
					<div className="-mx-4 mt-3 flex items-center gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:px-0">
						{Chip(T("Open now"), HrefWith({ open: Asked.open === "1" ? "" : "1" }), Asked.open === "1", <Clock aria-hidden />)}
						{Chip(T("Rated 4 or higher"), HrefWith({ rating: Asked.rating === "4" ? "" : "4" }), Asked.rating === "4")}
						<span aria-hidden className="mx-1 h-5 border-l border-line" />
						{From && Chip(T("Nearest"), HrefWith({ sort: "" }), !Asked.sort || Asked.sort === "near")}
						{Chip(T("Best rated"), HrefWith({ sort: "rating" }), Asked.sort === "rating" || (!From && Asked.sort !== "name"))}
						{Chip(T("Name"), HrefWith({ sort: "name" }), Asked.sort === "name")}
					</div>
					{!From && <Notice className="mt-3" Title={T("Choose your place to see what is near you")} Action={<LinkButton Size="sm" href="/settings/profile">{T("Choose your place")}</LinkButton>}>{T("Until then the list shows businesses from everywhere.")}</Notice>}
					{Page === 1 && !IsFiltered && <NewsSlot From={From} className="mt-3" />}
					{Shown.length > 0 ? (
						<ul className="mt-2 divide-y divide-line">{Shown.map((Item) => <li key={Item.Id}><BusinessItem Item={Item} T={T} IsFeatured={Item.Id === Result.Featured?.Id} /></li>)}</ul>
					) : IsFiltered ? (
						<Empty Icon={<SearchX />} Title={T("Nothing matches")} Text={T("Try fewer filters or another word. If you know a place that belongs here, add it.")} Action={<><LinkButton href="/directory">{T("Clear filters")}</LinkButton><LinkButton href="/directory/new" Kind="primary">{T("Suggest a business")}</LinkButton></>} />
					) : (
						<Empty Icon={<Store />} Title={T("No businesses here yet")} Text={T("Add the first one: the bakery you like, or the plumber who came on time.")} Action={<LinkButton href="/directory/new" Kind="primary">{T("Suggest a business")}</LinkButton>} />
					)}
					{(Result.HasMore || Page > 1) && (
						<nav aria-label={T("Pages")} className="mt-4 flex justify-between border-t border-line pt-4">
							{Page > 1 ? <LinkButton href={HrefWith({ page: String(Page - 1) })}>{T("Previous")}</LinkButton> : <span />}
							{Result.HasMore && <LinkButton href={HrefWith({ page: String(Page + 1) })}>{T("Next")}</LinkButton>}
						</nav>
					)}
				</div>
			</div>
		</>
	);
}
