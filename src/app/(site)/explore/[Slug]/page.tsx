import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cache } from "react";

import { LangOf } from "@/features/feed/text";
import { JsonLd } from "@/features/site/json-ld";
import { PageMeta } from "@/features/site/metadata";
import { Wide } from "@/features/site/parts";
import { CommunityKinds } from "@/lib/catalog";
import { Env } from "@/server/env";
import { GetT } from "@/server/i18n";
import { GetPublicCommunity } from "@/server/services/places";
import { GetViewer } from "@/server/session";
import { LinkButton } from "@/ui/button";
import { Avatar, BackLink, Picture, VerifiedMark } from "@/ui/display";
import { FormatDate } from "@/ui/time";

const Load = cache(async (Slug: string) => (await GetPublicCommunity(Slug)) ?? notFound());

export async function generateMetadata(Props: { params: Promise<{ Slug: string }> }): Promise<Metadata> {
	const [Community, T] = await Promise.all([Load((await Props.params).Slug), GetT()]);
	return PageMeta(Community.Name, Community.Description || T("A community on Neighborly."), `/explore/${Community.Slug}`);
}

export default async function PublicCommunityPage(Props: { params: Promise<{ Slug: string }> }) {
	const [Community, T, Viewer] = await Promise.all([Load((await Props.params).Slug), GetT(), GetViewer()]);
	const Target = `/c/${Community.Slug}`;
	const Place = [Community.PlaceName?.replace(/ \d+$/, ""), Community.Region].filter((Part, Position, All) => Part && All.indexOf(Part) === Position).join(", ");
	return (
		<div data-accent={Community.Accent}>
			<JsonLd Data={{ "@type": "Organization", name: Community.Name, description: Community.Description, url: `${Env.APP_URL}/explore/${Community.Slug}`, ...(Place ? { areaServed: Place } : {}) }} />
			<Wide className="pt-8 pb-20">
				<BackLink Href="/explore" Label={T("Explore communities")} />
				{Community.CoverId && <Picture MediaId={Community.CoverId} Alt="" Width={1600} Sizes="(max-width: 700px) 80vw, 1200px" IsEager className="mt-2 aspect-[5/1] min-h-36 w-full rounded-lg bg-sunken object-cover" />}
				<div className="mt-6 grid gap-x-12 gap-y-10 lg:grid-cols-12">
					<div className="lg:col-span-7">
						<div className="flex items-start gap-4">
							<Avatar Name={Community.Name} Image={Community.LogoId} IsSquare Size="lg" />
							<div className="min-w-0"><h1 className="text-3xl tracking-[-0.025em] sm:text-4xl">{Community.Name}{Community.IsOfficial && <VerifiedMark Label={T("Verified official")} className="ml-2 align-middle!" />}</h1><p className="mt-1 text-muted">{[T(CommunityKinds[Community.Kind]), Place, Community.Members >= 5 && T.Count(Community.Members, "{n} member", "{n} members")].filter(Boolean).join(" · ")}</p></div>
						</div>
						{Community.Description && <p lang={LangOf(Community.Description, T.Language)} className="mt-6 max-w-prose text-lg whitespace-pre-line wrap-anywhere">{Community.Description}</p>}
						<div className="mt-7 flex flex-wrap items-center gap-3">
							<LinkButton href={Viewer ? Target : `/register?next=${encodeURIComponent(`${Target}?join=1`)}`} Kind="primary" Size="lg">{Viewer ? T("Open community") : T("Join {name}", { name: Community.Name })}</LinkButton>
							{!Viewer && <Link href={`/login?next=${encodeURIComponent(`${Target}?join=1`)}`} className="inline-flex min-h-11 items-center px-2 font-medium text-brand-ink underline-offset-4 hover:underline">{T("I have an account")}</Link>}
						</div>
						<p className="mt-3 text-sm text-muted">{T("Posts and members are visible only after you join.")}</p>
					</div>
					<div className="space-y-9 lg:col-span-5">
						{Community.Events.length > 0 && (
							<section>
								<h2 className="text-lg">{T("Public events")}</h2>
								<ul className="mt-2 divide-y divide-line border-y border-line">{Community.Events.map((Event) => <li key={Event.Id}><Link href={`/e/${Event.Id}`} className="group block py-3"><span className="text-sm text-brand-ink">{FormatDate(Event.StartsAt, T.Language, { weekday: "short", day: "numeric", month: "long", hour: "numeric", minute: "2-digit" })}</span><span lang={LangOf(Event.Title, T.Language)} className="block font-medium group-hover:underline">{Event.Title}</span>{Event.Venue && <span lang={LangOf(Event.Venue, T.Language)} className="block text-sm text-muted">{Event.Venue}</span>}</Link></li>)}</ul>
							</section>
						)}
						{Community.Rules && <section><h2 className="text-lg">{T("House rules")}</h2><ul className="mt-2 list-disc space-y-1 pl-5 text-muted">{Community.Rules.split("\n").filter(Boolean).map((Rule) => <li key={Rule}>{Rule}</li>)}</ul></section>}
					</div>
				</div>
			</Wide>
		</div>
	);
}
