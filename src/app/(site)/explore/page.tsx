import { BadgeCheck, Building2, Landmark, Trees, Users } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { LangOf } from "@/features/feed/text";
import { PageMeta } from "@/features/site/metadata";
import { Onward, Press, Wide } from "@/features/site/parts";
import { PlaceSearch } from "@/features/site/place-search";
import { CommunityKinds } from "@/lib/catalog";
import { GetT } from "@/server/i18n";
import { ExploreCommunities } from "@/server/services/places";
import { LinkButton } from "@/ui/button";
import { Avatar, Tabs } from "@/ui/display";

const KindIcons = { neighborhood: Trees, building: Building2, group: Users, municipality: Landmark };

export async function generateMetadata(): Promise<Metadata> {
	const T = await GetT();
	return PageMeta(T("Explore communities"), T("Find open neighborhood communities by town, postal code, or district."), "/explore");
}

export default async function ExplorePage(Props: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
	const [T, Query] = await Promise.all([GetT(), Props.searchParams]);
	const Read = (Name: string) => (typeof Query[Name] === "string" ? Query[Name] : undefined);
	const { Place, Rows, HasMore, Page } = await ExploreCommunities({ PlaceId: Read("place"), Kind: Read("kind"), Page: Number(Read("page") ?? 1) });
	const Kind = Read("kind") && Read("kind")! in CommunityKinds ? Read("kind") : undefined;
	const HrefWith = (Values: Record<string, string | undefined>) => `/explore?${new URLSearchParams(Object.entries({ place: Place?.Id, kind: Kind, ...Values }).filter((Entry): Entry is [string, string] => Boolean(Entry[1])))}`;
	return (
		<>
			<Wide className="pt-[clamp(1.25rem,3vw,2.5rem)]">
				<div className="site-sign">
					<h1 className="site-h1 max-w-[11em]">{Place ? T("Communities near {place}", { place: Place.Name }) : T("Find your neighborhood")}</h1>
					<div className="site-sign-row"><p>{T("Open communities anyone can join. Private ones are not listed here. After you sign in, you can find them by name and ask to join, or use the code from the poster in your entrance.")}</p><div className="site-sign-field" data-place-search><PlaceSearch Label={T("Your town or neighborhood")} IsLabelHidden CanClear Value={Place && { Id: Place.Id, Name: Place.Name, Region: Place.Region, PostalCode: "" }} Kind={Kind} />{Place && <Link href={Kind ? `/explore?kind=${Kind}` : "/explore"} className="site-go text-[#f7f4ea]!">{T("Show all communities")}</Link>}</div></div>
				</div>
			</Wide>
			<Wide className="pb-10">
				<Tabs className="mt-8" Label={T("Kind of community")} Items={[{ Label: T("All kinds"), Href: HrefWith({ kind: undefined }), IsActive: !Kind }, ...Object.entries(CommunityKinds).map(([Value, Label]) => ({ Label: T(Label), Href: HrefWith({ kind: Value }), IsActive: Kind === Value }))]} />
				{Rows.length > 0 ? (
					<ul className="grid lg:grid-cols-2 lg:gap-x-12">
						{Rows.map((Row) => {
							const Icon = KindIcons[Row.Kind];
							return (
								<li key={Row.Id} className="border-b border-line">
									<Link href={`/explore/${Row.Slug}`} className="group flex h-full gap-4 py-6">
										{Row.LogoId ? <Avatar Name={Row.Name} Image={Row.LogoId} IsSquare Size="lg" /> : <span className="flex size-14 shrink-0 items-center justify-center rounded-[3px] bg-brand text-on-brand"><Icon className="size-6" aria-hidden /></span>}
										<span className="min-w-0">
											<span className="flex items-center gap-1.5 site-serif text-[1.375rem] group-hover:underline group-hover:underline-offset-4"><span className="truncate">{Row.Name}</span>{Row.IsOfficial && <BadgeCheck className="size-[18px] shrink-0 text-brand" role="img" aria-label={T("Verified official")} />}</span>
											<span lang={LangOf(Row.Description, T.Language)} className="mt-0.5 line-clamp-2 block text-base text-muted">{Row.Description}</span>
											<span className="mt-1.5 block text-sm text-muted">{[T(CommunityKinds[Row.Kind]), Row.PlaceName?.replace(/ \d+$/, ""), Row.Members >= 5 && T.Count(Row.Members, "{n} member", "{n} members")].filter(Boolean).join(" · ")}</span>
										</span>
									</Link>
								</li>
							);
						})}
					</ul>
				) : (
					<div className="grid gap-x-12 gap-y-5 py-16 lg:grid-cols-12">
						<h2 className="lg:col-span-6">{T("No open community here yet")}</h2>
						<div className="max-w-prose text-muted lg:col-span-6 lg:pt-2"><p>{T("Your building may still have a private one. Look for a poster in the entrance. If there is none, you can start the first.")}</p><div className="site-hero-act"><Press Href="/communities/new">{T("Start a community")}</Press><Onward Href="/how-it-works">{T("How it works")}</Onward></div></div>
					</div>
				)}
				{(Page > 1 || HasMore) && <nav aria-label={T("Pages")} className="mt-6 flex gap-2">{Page > 1 && <LinkButton href={HrefWith({ page: String(Page - 1) })}>{T("Previous")}</LinkButton>}{HasMore && <LinkButton href={HrefWith({ page: String(Page + 1) })}>{T("Next")}</LinkButton>}</nav>}
			</Wide>
		</>
	);
}
