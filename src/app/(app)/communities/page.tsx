import { BellOff, Compass, KeyRound, Plus, SlidersHorizontal } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { CommunityRow } from "@/features/community/community-row";
import { JoinButton } from "@/features/community/join-button";
import { KindIcon } from "@/features/community/labels";
import { ReadPage } from "@/features/community/load";
import { CommunitySearch } from "@/features/community/search";
import { CommunityKinds, Roles } from "@/lib/catalog";
import { GetT } from "@/server/i18n";
import { FindCommunities, ListMine } from "@/server/services/communities";
import { RequirePageViewer } from "@/server/session";
import { LinkButton } from "@/ui/button";
import { Avatar, Badge, Empty, PageHeader } from "@/ui/display";

export async function generateMetadata(): Promise<Metadata> {
	return { title: (await GetT())("Communities") };
}

export default async function CommunitiesPage(Props: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
	const [Viewer, T, Search] = await Promise.all([RequirePageViewer(), GetT(), Props.searchParams]);
	const Read = (Key: string) => (typeof Search[Key] === "string" ? (Search[Key] as string) : "");
	const Page = ReadPage(Search.page);
	const [Mine, Found] = await Promise.all([ListMine(Viewer), FindCommunities(Viewer, { Query: Read("q"), Kind: Read("kind"), PlaceId: Read("place") || undefined, Page })]);
	const Older = new URLSearchParams({ ...(Read("q") && { q: Read("q") }), ...(Read("kind") && { kind: Read("kind") }), ...(Read("place") && { place: Read("place") }) });
	const PageHref = (Next: number) => `/communities?${new URLSearchParams([...Older, ["page", String(Next)]])}#find`;
	return (
		<div className="max-w-[820px]">
			<PageHeader Title={T("Communities")} Actions={<><LinkButton href="/join" Icon={<KeyRound />}>{T("Enter a code")}</LinkButton><LinkButton href="/communities/new" Kind="primary" Icon={<Plus />}>{T("Start a community")}</LinkButton></>} />
			{Mine.length > 0 && (
				<section aria-labelledby="mine" className="mb-10">
					<h2 id="mine" className="text-lg">{T("Yours")}</h2>
					<ul className="mt-1 divide-y divide-line border-b border-line">
						{Mine.map((Item) => (
							<li key={Item.Id} className="flex items-center gap-3.5 py-3">
								{Item.LogoId ? <Avatar Name={Item.Name} Image={Item.LogoId} IsSquare /> : <span className="flex size-10 shrink-0 items-center justify-center rounded-md bg-brand-soft text-brand-ink"><KindIcon Kind={Item.Kind} className="size-[18px]" /></span>}
								<div className="min-w-0 flex-1">
									<p className="flex flex-wrap items-center gap-x-2 gap-y-0.5"><Link href={`/c/${Item.Slug}`} className="font-semibold wrap-anywhere hover:underline">{Item.Name}</Link>{Item.Role !== "member" && <Badge>{T(Roles[Item.Role])}</Badge>}{Item.IsMuted && <BellOff className="size-3.5 text-muted" role="img" aria-label={T("Muted")} />}</p>
									<p className="text-sm text-muted">{[T(CommunityKinds[Item.Kind]), T.Count(Item.Members, "{n} member", "{n} members"), Item.RecentPosts > 0 ? T.Count(Item.RecentPosts, "{n} post this week", "{n} posts this week") : ""].filter(Boolean).join(" · ")}</p>
								</div>
								{Item.Status === "pending" ? <JoinButton CommunityId={Item.Id} Slug={Item.Slug} Name={Item.Name} Kind={Item.Kind} IsPublic={Item.Privacy === "public"} Status="pending" AwaitsEmail={Item.AwaitsEmail} /> : Item.Role !== "member" && <LinkButton Size="sm" Kind="ghost" href={`/c/${Item.Slug}/manage`} Icon={<SlidersHorizontal />} aria-label={T("Manage {name}", { name: Item.Name })}>{Item.Waiting > 0 ? T.Count(Item.Waiting, "{n} request", "{n} requests") : T("Manage")}</LinkButton>}
							</li>
						))}
					</ul>
				</section>
			)}
			<section aria-labelledby="find">
				<h2 id="find" className="mb-3 scroll-mt-20 text-lg">{Mine.length > 0 ? T("Find another") : T("Find your community")}</h2>
				<CommunitySearch key={Read("place")} Query={Read("q")} Kind={Read("kind")} Place={Found.Place} />
				{Found.Rows.length > 0 ? (
					<ul className="mt-3 divide-y divide-line">{Found.Rows.map((Item) => <CommunityRow key={Item.Id} Community={Item} />)}</ul>
				) : (
					<Empty Icon={<Compass />} Title={Read("q") ? T("Nothing matches {query}", { query: Read("q") }) : Found.Place ? T("Nothing new nearby yet") : T("Where do you live?")} Text={Read("q") ? T("Communities that work by invitation do not appear here. If you have a code, enter it. Otherwise start your own.") : Found.Place ? T("You can be the one who starts it. It takes a few minutes, and we help with the rules and the first posts.") : T("Choose a place above to see the communities around it.")} Action={Found.Place || Read("q") ? <LinkButton href="/communities/new" Icon={<Plus />}>{T("Start a community")}</LinkButton> : undefined} />
				)}
				{(Page > 0 || Found.HasMore) && <nav aria-label={T("Pages")} className="mt-4 flex justify-between">{Page > 0 ? <LinkButton href={PageHref(Page - 1)}>{T("Previous")}</LinkButton> : <span />}{Found.HasMore && <LinkButton href={PageHref(Page + 1)}>{T("Next")}</LinkButton>}</nav>}
			</section>
		</div>
	);
}
