import { TreeDeciduous } from "lucide-react";
import type { Metadata } from "next";

import { FirstSteps } from "@/features/community/first-steps";
import { RequestsLine } from "@/features/community/requests-line";
import { WaitingNotice } from "@/features/community/waiting-notice";
import { AroundPanel, AroundStrip } from "@/features/feed/around";
import { Highlights } from "@/features/feed/highlights";
import { QuickCompose } from "@/features/feed/quick-compose";
import { FeedSection, ReadFeedQuery } from "@/features/feed/section";
import { GetT } from "@/server/i18n";
import { GetScope } from "@/server/permissions";
import { ListHighlights, LoadAround, LoadArrival } from "@/server/services/feed";
import { RequirePageViewer } from "@/server/session";
import { LinkButton } from "@/ui/button";
import { Empty, Notice } from "@/ui/display";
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
				<WaitingNotice Viewer={Viewer} />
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
	const [Found, Around, Arrival] = await Promise.all([ListHighlights(Viewer, CommunityId, true), LoadAround(Viewer, CommunityId), LoadArrival(Viewer, CommunityId)]);
	const Top = Found.filter((Item) => !(Arrival && Item.IsPinned && Item.Priority === "normal" && Item.Community.Id === Arrival.Id));
	const Hello = !Arrival ? "" : Arrival.HelloId ? `/p/${Arrival.HelloId}#discussion` : `/create?intro=1&community=${Arrival.Id}`;
	const Hour = Number(FormatDate(new Date(), "en", { hour: "numeric", hourCycle: "h23" }));
	const Summary = [
		Around.WeekEvents > 0 && T.Count(Around.WeekEvents, "{n} event in the next 7 days", "{n} events in the next 7 days"),
		Around.OpenHelp > 0 && T.Count(Around.OpenHelp, "{n} neighbor needs help", "{n} neighbors need help"),
	].filter(Boolean);
	const HasCommunity = !Active && Scope.Communities.length > 1;
	return (
		<div className="xl:grid xl:grid-cols-[minmax(0,1fr)_280px] xl:gap-12">
			<div className="min-w-0 space-y-4 sm:space-y-5">
				<header>
					<p className="text-sm text-muted first-letter:uppercase max-sm:hidden">{FormatDate(new Date(), T.Language, { weekday: "long", day: "numeric", month: "long" })}</p>
					<h1 className="text-2xl">{Hour < 4 || Hour >= 18 ? T("Good evening") : Hour < 11 ? T("Good morning") : T("Good afternoon")}</h1>
					<p className="mt-0.5 text-muted sm:mt-1">{Summary.length > 0 ? Summary.join(", ") : Active ? T("What is happening in {name}", { name: Active.Name }) : T("What is happening around you")}</p>
				</header>
				<Highlights Items={Top} HasCommunity={HasCommunity} />
				<RequestsLine Viewer={Viewer} CommunityIds={CommunityId ? [CommunityId] : Scope.Ids} />
				<FirstSteps Viewer={Viewer} CommunityIds={CommunityId ? [CommunityId] : Scope.Ids} />
				{Arrival && (
					<Notice Tone="brand" Title={T("You are now part of {name}", { name: Arrival.Name })} Action={<LinkButton Size="sm" href={Hello} className="max-sm:hidden">{T("Introduce yourself")}</LinkButton>}>
						<p className="max-sm:line-clamp-3">{Arrival.WelcomeMessage || T("Say hello in a short post, or look around first.")}</p>
						<LinkButton Size="sm" href={Hello} className="mt-2.5 sm:hidden">{T("Introduce yourself")}</LinkButton>
					</Notice>
				)}
				<QuickCompose Person={Viewer} Community={Active} />
				<FeedSection Viewer={Viewer} CommunityId={CommunityId} Mode={Mode} Category={Category} Base="/home" SkipIds={Top.map((Item) => Item.Id)} HasSponsored Around={(ShownIds) => <AroundStrip Data={Around} ShownIds={ShownIds} />} />
			</div>
			<aside aria-label={T("Around you")} className="hidden xl:block"><div className="sticky top-8 max-h-[calc(100dvh-4rem)] overflow-y-auto pb-4 [scrollbar-width:none]"><AroundPanel Data={Around} /></div></aside>
		</div>
	);
}
