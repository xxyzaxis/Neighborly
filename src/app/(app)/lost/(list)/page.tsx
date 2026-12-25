import { PawPrint, Plus } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { LangOf } from "@/features/feed/text";
import { SearchBox } from "@/features/market/filters";
import { MakeHref } from "@/features/market/labels";
import { First } from "@/features/market/load";
import type { Translate } from "@/i18n";
import { GetT } from "@/server/i18n";
import { GetScope } from "@/server/permissions";
import { ListLost, type LostRow } from "@/server/services/lost";
import { RequirePageViewer } from "@/server/session";
import { LinkButton } from "@/ui/button";
import { Cx } from "@/ui/cx";
import { Empty, MediaUrl, PageHeader, Picture, Tabs } from "@/ui/display";
import { FormatDate } from "@/ui/time";

export async function generateMetadata(): Promise<Metadata> {
	return { title: (await GetT())("Lost & found") };
}

function Mark(Props: { T: Translate; Kind: string }) {
	return <span className={Cx("inline-block rounded-sm px-1.5 py-0.5 text-xs font-semibold", Props.Kind === "lost" ? "bg-clay-soft text-clay" : "bg-brand-soft text-brand-ink")}>{Props.Kind === "lost" ? Props.T("Lost") : Props.T("Found")}</span>;
}

function Poster(Props: { T: Translate; Item: LostRow }) {
	const { T, Item } = Props;
	return (
		<article className="group relative">
			<div className="aspect-[4/5] overflow-hidden rounded-lg bg-sunken">
				{Item.CoverId ? <Picture MediaId={Item.CoverId} Alt="" Sizes="(max-width: 640px) 75vw, 340px" className="size-full object-cover" /> : <span className="flex size-full items-center justify-center text-line-strong"><PawPrint className="size-12 stroke-[1.3]" aria-hidden /></span>}
			</div>
			<div className="mt-3">
				<p className="text-sm text-muted"><Mark T={T} Kind={Item.Kind} /> <span className="ml-1">{FormatDate(Item.SeenAt ?? Item.CreatedAt, T.Language, { weekday: "short", day: "numeric", month: "short" })}</span></p>
				<h3 className="mt-1 text-lg"><Link lang={LangOf(Item.Title, T.Language)} href={`/lost/${Item.Id}`} className="after:absolute after:inset-0 after:rounded-lg group-hover:underline group-hover:underline-offset-2">{Item.Title}</Link></h3>
				<p lang={LangOf(Item.Area, T.Language)} className="text-muted">{Item.Area}</p>
			</div>
		</article>
	);
}

export default async function LostPage(Props: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
	const [Viewer, T, Raw] = await Promise.all([RequirePageViewer(), GetT(), Props.searchParams]);
	const Query = Object.fromEntries(Object.entries(Raw).map(([Name, Value]) => [Name, First(Value)]));
	const Scope = await GetScope(Viewer.Id);
	const Shared = { CommunityIds: Scope.Ids, Kind: Query.show as "lost", Query: Query.q || undefined };
	const [Pets, Items, Reunited] = await Promise.all([ListLost(Viewer, { ...Shared, Subject: "pet" }), ListLost(Viewer, { ...Shared, Subject: "item" }), ListLost(Viewer, { CommunityIds: Scope.Ids, IsResolved: true, Limit: 6 })]);
	const At = (Show?: string) => MakeHref("/lost", { ...Query, show: Show });
	return (
		<>
			<PageHeader Title={T("Lost & found")} Actions={<><LinkButton href="/lost/new?kind=found">{T("I found something")}</LinkButton><LinkButton href="/lost/new" Kind="primary" Icon={<Plus />}>{T("I lost something")}</LinkButton></>} />
			<div className="mb-6 flex flex-col-reverse gap-x-6 gap-y-2 sm:flex-row sm:items-end">
				<Tabs Label={T("Lost & found")} className="min-w-0 flex-1" Items={[{ Label: T("Everything"), Href: At(), IsActive: !Query.show }, { Label: T("Lost"), Href: At("lost"), IsActive: Query.show === "lost" }, { Label: T("Found"), Href: At("found"), IsActive: Query.show === "found" }]} />
				<SearchBox Label={T("Search lost and found")} className="sm:mb-1.5 sm:w-64" />
			</div>
			{Pets.length + Items.length === 0 && (Query.q || Query.show ? <Empty Icon={<PawPrint />} Title={T("Nothing matches")} Text={T("Post it anyway. Whoever has it may look here tomorrow.")} Action={<LinkButton href="/lost">{T("Show everything")}</LinkButton>} /> : <Empty Icon={<PawPrint />} Title={T("Nothing is missing")} Text={T("Lost keys, a runaway cat, a glove on a fence. Post it here and neighbors will keep an eye out.")} />)}
			{Pets.length > 0 && (
				<section aria-labelledby="pets">
					<h2 id="pets" className="mb-3 text-lg">{T("Pets")}</h2>
					<ul className="-mx-4 flex snap-x scroll-px-4 gap-4 overflow-x-auto px-4 pb-1 [scrollbar-width:none] sm:mx-0 sm:grid sm:grid-cols-3 sm:gap-6 sm:overflow-visible sm:px-0">{Pets.map((Item) => <li key={Item.Id} className="w-[72vw] shrink-0 snap-start sm:w-auto"><Poster T={T} Item={Item} /></li>)}</ul>
				</section>
			)}
			{Items.length > 0 && (
				<section aria-labelledby="things" className={Cx(Pets.length > 0 && "mt-10")}>
					<h2 id="things" className="mb-1 text-lg">{T("Things")}</h2>
					<ul className="divide-y divide-line border-y border-line">
						{Items.map((Item) => (
							<li key={Item.Id} className="group relative grid grid-cols-[56px_minmax(0,1fr)] items-center gap-x-4 py-3 sm:grid-cols-[56px_minmax(0,1.4fr)_minmax(0,1fr)_90px]">
								{Item.CoverId ? <img src={MediaUrl(Item.CoverId, 160)} alt="" loading="lazy" className="size-14 rounded-md bg-sunken object-cover" /> : <span aria-hidden className="flex size-14 items-center justify-center rounded-md bg-sunken text-lg font-semibold text-line-strong">?</span>}
								<div className="min-w-0"><p className="text-sm"><Mark T={T} Kind={Item.Kind} /></p><h3 className="mt-0.5 truncate text-base font-medium"><Link lang={LangOf(Item.Title, T.Language)} href={`/lost/${Item.Id}`} className="after:absolute after:inset-0 group-hover:underline group-hover:underline-offset-2">{Item.Title}</Link></h3><p lang={LangOf(Item.Area, T.Language)} className="truncate text-sm text-muted sm:hidden">{Item.Area} · {FormatDate(Item.SeenAt ?? Item.CreatedAt, T.Language, { day: "numeric", month: "short" })}</p></div>
								<p lang={LangOf(Item.Area, T.Language)} className="hidden truncate text-muted sm:block">{Item.Area}</p>
								<p className="hidden text-right text-sm text-muted sm:block">{FormatDate(Item.SeenAt ?? Item.CreatedAt, T.Language, { day: "numeric", month: "short" })}</p>
							</li>
						))}
					</ul>
				</section>
			)}
			{Reunited.length > 0 && !Query.q && (
				<section aria-labelledby="reunited" className="mt-10">
					<h2 id="reunited" className="text-lg">{T("Back where they belong")}</h2>
					<ul className="mt-2 grid grid-cols-[minmax(0,1fr)] gap-x-8 sm:grid-cols-2">{Reunited.map((Item) => <li key={Item.Id} className="flex items-baseline gap-3 border-b border-line py-2.5"><Link lang={LangOf(Item.Title, T.Language)} href={`/lost/${Item.Id}`} className="min-w-0 flex-1 truncate hover:underline hover:underline-offset-2">{Item.Title}</Link><span className="shrink-0 text-sm text-muted">{FormatDate(Item.ResolvedAt!, T.Language, { day: "numeric", month: "short" })}</span></li>)}</ul>
				</section>
			)}
		</>
	);
}
