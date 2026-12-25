import { CalendarPlus, CircleHelp, ImagePlus, TreeDeciduous } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { AroundPanel, AroundStrip } from "@/features/feed/around";
import { Highlights } from "@/features/feed/highlights";
import { FeedSection, ReadFeedQuery } from "@/features/feed/section";
import { GetT } from "@/server/i18n";
import { GetScope } from "@/server/permissions";
import { ListHighlights, LoadAround, LoadArrival } from "@/server/services/feed";
import { RequirePageViewer } from "@/server/session";
import { LinkButton } from "@/ui/button";
import { Avatar, Empty, Notice } from "@/ui/display";
import { FormatDate } from "@/ui/time";

export async function generateMetadata(): Promise<Metadata> {
	return { title: (await GetT())("Home") };
}

export default async function HomePage(Props: { searchParams: Promise<{ mode?: string; category?: string }> }) {
	const Viewer = await RequirePageViewer();
	const [T, Scope, Params] = await Promise.all([GetT(), GetScope(Viewer.Id), Props.searchParams]);
	if (Scope.Communities.length === 0) {
		return (
			<div className="mx-auto max-w-xl pt-8">
				<Empty
					Icon={<TreeDeciduous />}
					Title={T("Find the people around you")}
					Text={T("Neighborly comes alive in a community: your building, your street, or a group nearby. Join one and this page shows what is happening there.")}
					Action={<><LinkButton Kind="primary" href="/communities">{T("Find or start a community")}</LinkButton><LinkButton href="/events">{T("Public events nearby")}</LinkButton></>}
				/>
				<p className="border-t border-line pt-4 text-center text-sm text-muted">{T("Got a code from a neighbor or a poster? Enter it on the communities page.")}</p>
			</div>
		);
	}
	const Active = Scope.Active;
	const CommunityId = Active?.Id ?? null;
	const { Mode, Category } = ReadFeedQuery(Params);
	const [Top, Around, Arrival] = await Promise.all([ListHighlights(Viewer, CommunityId), LoadAround(Viewer, CommunityId), LoadArrival(Viewer, CommunityId)]);
	const Hour = Number(FormatDate(new Date(), "en", { hour: "numeric", hourCycle: "h23" }));
	const Summary = [
		Around.WeekEvents > 0 && T.Count(Around.WeekEvents, "{n} event in the next 7 days", "{n} events in the next 7 days"),
		Around.OpenHelp > 0 && T.Count(Around.OpenHelp, "{n} neighbor looking for help", "{n} neighbors looking for help"),
	].filter(Boolean);
	const HasCommunity = !Active && Scope.Communities.length > 1;
	return (
		<div className="xl:grid xl:grid-cols-[minmax(0,1fr)_280px] xl:gap-12">
			<div className="min-w-0 space-y-5">
				<header>
					<p className="text-sm text-muted first-letter:uppercase">{FormatDate(new Date(), T.Language, { weekday: "long", day: "numeric", month: "long" })}</p>
					<h1 className="text-2xl">{Hour < 4 || Hour >= 18 ? T("Good evening") : Hour < 11 ? T("Good morning") : T("Good afternoon")}</h1>
					<p className="mt-1 text-muted">{Summary.length > 0 ? Summary.join(", ") : Active ? T("What is happening in {name}", { name: Active.Name }) : T("What is happening around you")}</p>
				</header>
				<Highlights Items={Top} HasCommunity={HasCommunity} />
				{Arrival && (
					<Notice Tone="brand" Title={T("Welcome to {name}", { name: Arrival.Name })} Action={<LinkButton Size="sm" href="/create" className="max-sm:hidden">{T("Introduce yourself")}</LinkButton>}>
						<p>{Arrival.WelcomeMessage || T("Say hello in a short post, or look around first.")}</p>
						<LinkButton Size="sm" href="/create" className="mt-2.5 sm:hidden">{T("Introduce yourself")}</LinkButton>
					</Notice>
				)}
				<AroundStrip Data={Around} />
				<div className="flex items-center gap-2 rounded-lg border border-line bg-surface p-2 pl-3">
					<Avatar Name={Viewer.Name} Image={Viewer.Image} Size="sm" />
					<Link href="/create" className="flex h-10 min-w-0 flex-1 items-center rounded-md px-2 text-muted hover:text-ink pointer-coarse:h-11"><span className="truncate">{Active ? T("Share something with {name}", { name: Active.Name }) : T("Share something with your neighbors")}</span></Link>
					<Link href="/create?photos=1" aria-label={T("Post with photos")} title={T("Post with photos")} className="flex size-10 items-center justify-center rounded-md text-muted hover:bg-hover hover:text-ink pointer-coarse:size-11"><ImagePlus className="size-5" aria-hidden /></Link>
					<Link href="/create?kind=question" aria-label={T("Ask a question")} title={T("Ask a question")} className="flex size-10 items-center justify-center rounded-md text-muted hover:bg-hover hover:text-ink pointer-coarse:size-11"><CircleHelp className="size-5" aria-hidden /></Link>
					<Link href="/events/new" aria-label={T("Plan an event")} title={T("Plan an event")} className="hidden size-10 items-center justify-center rounded-md text-muted hover:bg-hover hover:text-ink sm:flex pointer-coarse:size-11"><CalendarPlus className="size-5" aria-hidden /></Link>
				</div>
				<FeedSection Viewer={Viewer} CommunityId={CommunityId} Mode={Mode} Category={Category} Base="/home" SkipIds={Top.map((Item) => Item.Id)} HasSponsored />
			</div>
			<aside aria-label={T("Around you")} className="hidden xl:block"><div className="sticky top-8 max-h-[calc(100dvh-4rem)] overflow-y-auto pb-4 [scrollbar-width:none]"><AroundPanel Data={Around} /></div></aside>
		</div>
	);
}
