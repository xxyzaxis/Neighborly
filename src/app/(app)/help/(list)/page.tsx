import { Clock, HandHeart, MapPin, MessageCircle, Plus } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { SearchBox } from "@/features/market/filters";
import { HelpIcons } from "@/features/market/icons";
import { MakeHref } from "@/features/market/labels";
import { First } from "@/features/market/load";
import type { Translate } from "@/i18n";
import { HelpCategories, HelpStatuses } from "@/lib/catalog";
import { GetT } from "@/server/i18n";
import { GetScope } from "@/server/permissions";
import { ListHelp, ListMyHelp, ListThanks, type HelpCard } from "@/server/services/help";
import { RequirePageViewer } from "@/server/session";
import { LinkButton } from "@/ui/button";
import { Cx } from "@/ui/cx";
import { Avatar, Badge, Empty, Tabs } from "@/ui/display";
import { Ago } from "@/ui/time";

export async function generateMetadata(): Promise<Metadata> {
	return { title: (await GetT())("Neighbors helping neighbors") };
}

function Ask(Props: { T: Translate; Item: HelpCard; ShowCommunity: boolean }) {
	const { T, Item } = Props;
	const IsBusy = Item.Status === "in_progress";
	return (
		<li className={Cx("group relative flex gap-3.5 py-5 sm:gap-4", IsBusy && "opacity-75")}>
			<Avatar Name={Item.AuthorName} Image={Item.AuthorImage} Size="md" className="sm:size-11" />
			<div className="min-w-0 flex-1">
				<p className="text-sm text-muted"><span className="font-medium text-ink">{Item.AuthorName}</span> {Item.Direction === "offer" ? T("is happy to help") : T("could use a hand")} · <Ago Value={Item.CreatedAt} Language={T.Language} />{Props.ShowCommunity && <> · {Item.CommunityName}</>}</p>
				<h2 className="mt-0.5 text-lg"><Link href={`/help/${Item.Id}`} className="after:absolute after:inset-0 group-hover:underline group-hover:underline-offset-4">{Item.Title}</Link></h2>
				{Item.Description && <p className="mt-1 line-clamp-2 max-w-prose break-words text-ink/85">{Item.Description}</p>}
				<p className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted [&_svg]:size-3.5">
					{Item.Timing && <span className="inline-flex items-center gap-1.5"><Clock aria-hidden />{Item.Timing}</span>}
					{Item.Area && <span className="inline-flex items-center gap-1.5"><MapPin aria-hidden />{Item.Area}</span>}
					{IsBusy ? <Badge Tone="brand">{T("Someone is on it")}</Badge> : Item.ResponseCount > 0 ? <span className="inline-flex items-center gap-1.5 text-brand-ink"><MessageCircle aria-hidden />{T.Count(Item.ResponseCount, "{n} neighbor answered", "{n} neighbors answered")}</span> : <span>{Item.Direction === "offer" ? T("Nobody has asked yet") : T("Be the first to answer")}</span>}
				</p>
			</div>
		</li>
	);
}

export default async function HelpPage(Props: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
	const [Viewer, T, Raw] = await Promise.all([RequirePageViewer(), GetT(), Props.searchParams]);
	const Query = Object.fromEntries(Object.entries(Raw).map(([Name, Value]) => [Name, First(Value)]));
	const Scope = await GetScope(Viewer.Id);
	const Direction = Query.show === "offers" ? "offer" : "request";
	const Page = Math.max(1, Number.parseInt(Query.page ?? "1", 10) || 1);
	const [Found, Mine, Thanks] = await Promise.all([ListHelp(Viewer, { CommunityIds: Scope.Ids, Direction, Category: Query.category as "other", Query: Query.q || undefined, Page }), ListMyHelp(Viewer), ListThanks(Viewer, Scope.Ids)]);
	const At = (Values: Record<string, string | undefined>) => MakeHref("/help", { ...Query, page: undefined, ...Values });
	const IsFiltered = Boolean(Query.category || Query.q);
	return (
		<div className="grid gap-x-12 gap-y-10 lg:grid-cols-[minmax(0,1fr)_290px]">
			<div className="min-w-0">
				<header>
					<h1 className="max-w-lg text-2xl sm:text-3xl">{T("Neighbors helping neighbors")}</h1>
					<p className="mt-2 max-w-prose text-muted">{T("Ask for a hand or offer one. No fees, no ratings, just people who live nearby.")}</p>
					<div className="mt-4 flex flex-wrap gap-2">
						<LinkButton href="/help/new" Kind="primary" Icon={<Plus />}>{T("Ask for help")}</LinkButton>
						<LinkButton href="/help/new?kind=offer" Icon={<HandHeart />}>{T("Offer help")}</LinkButton>
					</div>
				</header>
				<Tabs Label={T("Requests and offers")} className="mt-7" Items={[{ Label: T("Could use a hand"), Href: At({ show: undefined }), IsActive: Direction === "request" }, { Label: T("Happy to help"), Href: At({ show: "offers" }), IsActive: Direction === "offer" }]} />
				<nav aria-label={T("Kind of help")} className="-mx-4 flex gap-1 overflow-x-auto px-4 pt-3 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:px-0">
					{Object.entries(HelpCategories).map(([Key, Label]) => {
						const Icon = HelpIcons[Key as keyof typeof HelpCategories];
						const IsOn = Query.category === Key;
						return <Link key={Key} href={At({ category: IsOn ? undefined : Key })} scroll={false} aria-current={IsOn ? "true" : undefined} className={Cx("flex h-8 shrink-0 items-center gap-1.5 rounded-sm px-2 text-sm whitespace-nowrap pointer-coarse:h-11", IsOn ? "bg-brand-soft font-medium text-brand-ink" : "text-muted hover:bg-hover hover:text-ink")}><Icon className="size-3.5" aria-hidden />{T(Label)}</Link>;
					})}
				</nav>
				<SearchBox Label={Direction === "offer" ? T("Search offers") : T("Search requests")} className="mt-3 sm:max-w-xs" />
				{Found.Items.length === 0 ? (
					<Empty Icon={<HandHeart />} Title={IsFiltered ? T("Nothing like that right now") : Direction === "offer" ? T("Nobody has offered yet") : T("Everyone seems to be fine")} Text={IsFiltered ? T("Try another kind of help, or ask for it yourself.") : Direction === "offer" ? T("An hour, a skill, or a strong pair of arms. Someone nearby would be glad.") : T("If something is on your mind, ask. It is easier than it feels.")} Action={IsFiltered ? <LinkButton href={At({ category: undefined, q: undefined })}>{T("Clear filters")}</LinkButton> : <LinkButton href={Direction === "offer" ? "/help/new?kind=offer" : "/help/new"}>{Direction === "offer" ? T("Offer help") : T("Ask for help")}</LinkButton>} />
				) : (
					<ul className="mt-1 divide-y divide-line">{Found.Items.map((Item) => <Ask key={Item.Id} T={T} Item={Item} ShowCommunity={Scope.Ids.length > 1} />)}</ul>
				)}
				{(Page > 1 || Found.HasMore) && <nav aria-label={T("Pages")} className="mt-4 flex justify-between">{Page > 1 ? <LinkButton href={At({ page: Page > 2 ? String(Page - 1) : undefined })}>{T("Newer")}</LinkButton> : <span />}{Found.HasMore && <LinkButton href={At({ page: String(Page + 1) })}>{T("Older")}</LinkButton>}</nav>}
			</div>
			<aside className="space-y-9 lg:pt-2">
				{Mine.length > 0 && (
					<section>
						<h2 className="text-base">{T("You are part of")}</h2>
						<ul className="mt-2 divide-y divide-line border-y border-line">{Mine.map((Item) => <li key={Item.Id}><Link href={`/help/${Item.Id}`} className="group block py-3"><span className="block font-medium group-hover:underline group-hover:underline-offset-2">{Item.Title}</span><span className="text-sm text-muted">{Item.IsMine ? T("Yours") : Item.HelperId === Viewer.Id ? T("You are helping") : T("You answered")} · {T(HelpStatuses[Item.Status])}</span></Link></li>)}</ul>
					</section>
				)}
				{Thanks.Notes.length > 0 && (
					<section>
						<h2 className="text-base">{T("Said with thanks")}</h2>
						{Thanks.Finished > 1 && <p className="mt-0.5 text-sm text-muted">{T.Count(Thanks.Finished, "{n} time neighbors helped out in the last three months", "{n} times neighbors helped out in the last three months")}</p>}
						<ul className="mt-4 space-y-5">
							{Thanks.Notes.map((Note) => (
								<li key={Note.Id}>
									<Link href={`/help/${Note.Id}`} className="group block">
										<blockquote className="line-clamp-4 border-l-2 border-clay pl-3 leading-relaxed break-words">{Note.Note}</blockquote>
										<p className="mt-1.5 pl-3.5 text-sm text-muted group-hover:text-ink">{T("{author} to {helper}", { author: Note.AuthorName.split(" ")[0]!, helper: Note.HelperName })}</p>
									</Link>
								</li>
							))}
						</ul>
					</section>
				)}
				<p className="border-t border-line pt-4 text-sm text-muted">{T("In an emergency call 112. Meet new people in shared spaces first, and never lend money or give out card details.")}</p>
			</aside>
		</div>
	);
}
