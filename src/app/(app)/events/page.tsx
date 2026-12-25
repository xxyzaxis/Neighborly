import { CalendarDays, CalendarPlus, DoorOpen, SearchX } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { DateLeaf } from "@/features/events/date-leaf";
import { EventRow, LeadEvent } from "@/features/events/event-row";
import { EventFilters } from "@/features/events/filters";
import { MiniMonth, MonthDays, MonthView } from "@/features/events/month";
import { SubscribeButton } from "@/features/events/subscribe";
import { DayOf, FormatDay, FormatHours } from "@/features/events/when";
import { LangOf } from "@/features/feed/text";
import { AddDays, FromWall, Today } from "@/lib/zoned";
import { GetT } from "@/server/i18n";
import { GetScope } from "@/server/permissions";
import { GetOrigin } from "@/server/services/businesses";
import { GetCalendar, GetFeedUrl, ListEvents, ListLeftEvents, ListNearbyEvents, type ListedEvent } from "@/server/services/events";
import { ListFacilities } from "@/server/services/facilities";
import { RequirePageViewer } from "@/server/session";
import { LinkButton } from "@/ui/button";
import { Empty, PageHeader, Tabs } from "@/ui/display";

export async function generateMetadata(): Promise<Metadata> {
	return { title: (await GetT())("Events") };
}

export default async function EventsPage(Props: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
	const Viewer = await RequirePageViewer();
	const [T, Scope, Raw] = await Promise.all([GetT(), GetScope(Viewer.Id), Props.searchParams]);
	const Query = Object.fromEntries(Object.entries(Raw).filter((Pair): Pair is [string, string] => typeof Pair[1] === "string"));
	const View = Query.view === "calendar" || Query.view === "past" ? Query.view : "upcoming";
	const MakeLink = (Changes: Record<string, string | null>) => {
		const Next = new URLSearchParams(Query);
		for (const [Name, Value] of Object.entries(Changes)) if (Value) Next.set(Name, Value);
		else Next.delete(Name);
		return `/events?${Next}`;
	};
	const Chosen = Scope.Ids.includes(Query.community ?? "") ? [Query.community!] : Scope.Ids;
	const Filter = { CommunityIds: Chosen, Category: Query.category, IsMine: Query.going === "1", NeedsVolunteers: Query.volunteers === "1" };
	const HasFilter = Boolean(Query.category || Query.community || Filter.IsMine || Filter.NeedsVolunteers);
	const HasCommunity = Chosen.length > 1;
	const Month = /^20\d\d-(0[1-9]|1[0-2])$/.test(Query.month ?? "") ? Query.month! : Today().slice(0, 7);
	const Days = MonthDays(View === "calendar" ? Month : Today().slice(0, 7));
	const Range = { From: FromWall(Days[0]!, "00:00", "Europe/Bratislava"), To: FromWall(AddDays(Days.at(-1)!, 1), "00:00", "Europe/Bratislava") };
	const IsPlain = View === "upcoming" && !HasFilter && !Query.after;
	const From = await GetOrigin(Viewer, Scope.Communities, Scope.Active);
	const [Calendar, Listing, Mine, FeedUrl, { Facilities }, Around, LeftBehind] = await Promise.all([
		GetCalendar(Viewer, { ...(View === "calendar" ? Filter : { CommunityIds: Scope.Ids }), ...Range }),
		View === "calendar" ? { Events: [], After: null } : ListEvents(Viewer, { ...Filter, IsPast: View === "past", After: Query.after, IsCollapsed: View === "upcoming" && !Filter.IsMine }),
		ListEvents(Viewer, { CommunityIds: Scope.Ids, IsMine: true, Limit: 4 }),
		GetFeedUrl(Viewer),
		ListFacilities(Viewer, Scope.Ids),
		IsPlain ? ListNearbyEvents(Viewer, From) : [],
		IsPlain ? ListLeftEvents(Viewer) : [],
	]);
	if (Query.after && Listing.Events.length === 0) redirect(MakeLink({ after: null }));
	const Lead = IsPlain ? Listing.Events.find((Event) => Event.IsPromoted && !Event.IsCancelled) : undefined;
	const GroupByDay = (Events: ListedEvent[]) => {
		const Groups = new Map<string, ListedEvent[]>();
		for (const Event of Events) {
			const Day = View === "upcoming" && DayOf(Event) < Today(Event.TimeZone) ? Today(Event.TimeZone) : DayOf(Event);
			Groups.set(Day, [...(Groups.get(Day) ?? []), Event]);
		}
		return [...Groups];
	};
	const Groups = GroupByDay(Listing.Events.filter((Event) => Event.Id !== Lead?.Id));
	const HasOwn = Groups.length > 0 || Lead !== undefined;
	const Nearby = Around.filter((Event) => !LeftBehind.some((Item) => Item.Id === Event.Id));
	const Now = Today();
	const Agenda = (Days: [string, ListedEvent[]][], ShowsCommunity: boolean) => (
		<div className="divide-y divide-line">
			{Days.map(([Day, Events]) => (
				<section key={Day} aria-label={FormatDay(Day, T.Language, { dateStyle: "full" })} className="grid grid-cols-[52px_minmax(0,1fr)] gap-3 py-2 first:pt-0 sm:grid-cols-[76px_minmax(0,1fr)] sm:gap-5">
					<div className="pt-3.5"><div className="sticky top-20"><DateLeaf Day={Day} Language={T.Language} IsQuiet={View === "past"} Label={Day === Now ? T("Today") : Day === AddDays(Now, 1) ? T("Tomorrow") : undefined} /></div></div>
					<ul className="min-w-0 divide-y divide-line">{Events.map((Event) => <li key={Event.Id}><EventRow Event={Event} HasCommunity={ShowsCommunity} IsCollapsed={View === "upcoming" && !Filter.IsMine} /></li>)}</ul>
				</section>
			))}
		</div>
	);
	const Extras = (
		<>
			{Facilities.length > 0 && <LinkButton href="/facilities" Icon={<DoorOpen aria-hidden />}>{T("Book a shared space")}</LinkButton>}
			<SubscribeButton Url={FeedUrl} />
		</>
	);
	return (
		<>
			<PageHeader Title={T("Events")} Actions={<LinkButton Kind="primary" href="/events/new" Icon={<CalendarPlus aria-hidden />}>{T("Plan an event")}</LinkButton>} />
			<Tabs
				Label={T("Event views")}
				Items={[
					{ Label: T("Upcoming"), Href: MakeLink({ view: null, after: null, month: null, day: null }), IsActive: View === "upcoming" },
					{ Label: T("Calendar"), Href: MakeLink({ view: "calendar", after: null }), IsActive: View === "calendar" },
					{ Label: T("Past"), Href: MakeLink({ view: "past", after: null, month: null, day: null }), IsActive: View === "past" },
				]}
			/>
			<div className="my-4"><EventFilters Communities={Scope.Active ? [] : Scope.Communities.map((Community) => ({ Id: Community.Id, Name: Community.Name }))} /></div>
			{View === "calendar" ? (
				<>
					<MonthView Calendar={Calendar} Month={Month} Day={Days.includes(Query.day ?? "") ? Query.day! : null} Link={MakeLink} HasCommunity={HasCommunity} />
					<div className="mt-8 flex flex-wrap gap-2 border-t border-line pt-5">{Extras}</div>
				</>
			) : (
				<div className="gap-12 xl:grid xl:grid-cols-[minmax(0,1fr)_248px]">
					<div className="min-w-0">
						{Lead && <LeadEvent Event={Lead} />}
						{!HasOwn ? (
							HasFilter ? (
								<Empty Icon={<SearchX />} Title={T("No events match these filters")} Text={T("Try another category or clear the filters.")} Action={<LinkButton href={View === "past" ? "/events?view=past" : "/events"}>{T("Clear filters")}</LinkButton>} />
							) : View === "past" ? (
								<Empty Icon={<CalendarDays />} Title={T("No past events yet")} Text={T("Events move here once they are over.")} />
							) : Nearby.length > 0 ? null : (
								<Empty Icon={<CalendarDays />} Title={T("Nothing planned yet")} Text={T("A coffee in the courtyard is enough to start. Pick a time and a place, and neighbors can say they are coming.")} Action={<LinkButton Kind="primary" href="/events/new">{T("Plan an event")}</LinkButton>} />
							)
						) : (
							Agenda(Groups, HasCommunity)
						)}
						{(Listing.After || Query.after) && (
							<nav aria-label={T("More events")} className="flex justify-between gap-2 border-t border-line pt-5">
								{Query.after ? <LinkButton href={MakeLink({ after: null })}>{T("Back to the start")}</LinkButton> : <span />}
								{Listing.After && <LinkButton href={MakeLink({ after: Listing.After })}>{View === "past" ? T("Earlier events") : T("Later events")}</LinkButton>}
							</nav>
						)}
						{LeftBehind.length > 0 && (
							<section className={HasOwn ? "mt-9" : "mb-9"}>
								<h2 className="border-b border-line pb-2 text-lg">{T("From communities you left")}</h2>
								<p className="mt-2 text-sm text-muted">{T("Events you organized or answered. Open one to cancel it or take your answer back.")}</p>
								{Agenda(GroupByDay(LeftBehind), true)}
							</section>
						)}
						{IsPlain && (Nearby.length > 0 || !From) && (
							<section className={HasOwn ? "mt-9" : undefined}>
								<h2 className="border-b border-line pb-2 text-lg">{From ? T("Public events nearby") : T("Public events")}</h2>
								<p className="mt-2 text-sm text-muted">{From ? T("Open to everyone. To answer, join the community that hosts the event.") : <>{T("Choose your place to see only what is close to you.")} <Link href="/settings/profile" className="font-medium text-brand-ink underline underline-offset-2">{T("Choose your place")}</Link></>}</p>
								{Agenda(GroupByDay(Nearby), true)}
							</section>
						)}
						<div className="mt-6 flex flex-wrap gap-2 border-t border-line pt-5 xl:hidden">{Extras}</div>
					</div>
					<aside className="hidden space-y-8 pt-2 xl:block">
						<MiniMonth Month={Now.slice(0, 7)} Marked={new Set([...Calendar.Events.map(DayOf), ...Calendar.Bookings.map((Booking) => DayOf({ ...Booking, TimeZone: "Europe/Bratislava" }))])} />
						{Mine.Events.length > 0 && (
							<section>
								<h2 className="text-base">{T("Your plans")}</h2>
								<ul className="mt-1 divide-y divide-line">
									{Mine.Events.map((Event) => (
										<li key={Event.Id}>
											<Link href={`/events/${Event.Id}`} className="-mx-2 block rounded-md px-2 py-2.5 hover:bg-hover">
												<span lang={LangOf(Event.Title, T.Language)} className={Event.IsCancelled ? "block truncate font-medium line-through" : "block truncate font-medium"}>{Event.Title}</span>
												<span className="block text-sm text-muted">{FormatDay(DayOf(Event), T.Language, { weekday: "short", day: "numeric", month: "short" })}, {FormatHours(Event, T.Language)}</span>
											</Link>
										</li>
									))}
								</ul>
							</section>
						)}
						<div className="flex flex-col gap-2">{Extras}</div>
					</aside>
				</div>
			)}
		</>
	);
}
