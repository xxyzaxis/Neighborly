import { CalendarClock, CalendarX2, Globe, HandHelping, History, Landmark, MapPin, Repeat, UserX, Users } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { cache } from "react";

import { OfficialNote } from "@/features/business/parts";
import { MapView } from "@/features/discover/map-view";
import { AttendeeList } from "@/features/events/attendees";
import { DateLeaf } from "@/features/events/date-leaf";
import { CalendarMenu, EventMenu, LocalTime, ShareButton, TakeOverButton } from "@/features/events/event-menus";
import { GoogleCalendarUrl } from "@/features/events/google";
import { InviteButton } from "@/features/events/invite";
import { RichText } from "@/features/feed/rich-text";
import { RsvpPanel } from "@/features/events/rsvp";
import { DayOf, FormatDay, FormatHours } from "@/features/events/when";
import { Discussion } from "@/features/feed/discussion";
import { SaveButton } from "@/features/feed/save-button";
import { LangOf } from "@/features/feed/text";
import { ContactButton } from "@/features/inbox/contact-button";
import { EventCategories } from "@/lib/catalog";
import { Env } from "@/server/env";
import { AppError } from "@/server/errors";
import { GetT } from "@/server/i18n";
import { GetEvent, GetPublicEvent } from "@/server/services/events";
import { RequirePageViewer } from "@/server/session";
import { Avatar, BackLink, Badge, Notice, Picture } from "@/ui/display";
import { InCommunity } from "@/ui/shell/place";

const Load = cache(async (Id: string) => {
	const Viewer = await RequirePageViewer();
	try {
		return await GetEvent(Viewer, Id);
	} catch (Caught) {
		if (!(Caught instanceof AppError)) throw Caught;
		if (await GetPublicEvent(Id)) redirect(`/e/${Id}`);
		notFound();
	}
});

export async function generateMetadata(Props: { params: Promise<{ Id: string }> }): Promise<Metadata> {
	return { title: (await Load((await Props.params).Id)).Title };
}

export default async function EventPage(Props: { params: Promise<{ Id: string }> }) {
	const { Id } = await Props.params;
	const [Viewer, T, Event] = await Promise.all([RequirePageViewer(), GetT(), Load(Id)]);
	const Day = DayOf(Event);
	const IsOver = Event.EndsAt <= new Date();
	const IsOpen = !IsOver && !Event.CancelledAt;
	const { Left } = Event;
	const IsFull = Left === 0;
	const IsMine = Event.Organizer?.Id === Viewer.Id;
	const Path = Event.Visibility === "public" ? `/e/${Id}` : `/events/${Id}`;
	return (
		<article>
			<InCommunity Id={Event.CommunityId} />
			<div className="flex items-start justify-between gap-3">
				<BackLink Href="/events" Label={T("Events")} />
				<EventMenu EventId={Id} CommunityId={Event.CommunityId} PostId={Event.PostId} CanManage={Event.CanManage} CanCancel={Event.CanCancel} IsStaff={Event.IsStaff} IsMine={IsMine} IsHighlighted={Event.IsPromoted} IsSeries={Event.Dates.length > 0} IsOpen={IsOpen} />
			</div>
			{!Event.IsMember && <Notice Tone="amber" className="mb-5" Title={T("You are no longer a member of {community}", { community: Event.Community.Name })}>{Event.CanCancel ? T("You still see this event because you organized it. You can cancel it. Everyone who answered is told.") : T("You still see this event because you answered it. You can take your answer back.")}</Notice>}
			{Event.IsOrganizerGone && Event.IsMember && IsOpen && (Event.IsStaff || !Event.IsOfficial) && <Notice Tone="amber" className="mb-5" Icon={<UserX aria-hidden />} Title={T("The organizer is no longer in {community}", { community: Event.Community.Name })} Action={Event.IsStaff && <TakeOverButton EventId={Id} Title={Event.Title} />}>{Event.IsStaff ? T("The event stays planned. Take it over, or cancel it from the menu.") : T("The event stays planned for now. An administrator can take it over or cancel it.")}</Notice>}
			{Event.CoverId && <Picture MediaId={Event.CoverId} Alt="" IsEager Width={1600} Sizes="(max-width: 700px) 80vw, (max-width: 1120px) 100vw, 1056px" className="mb-6 aspect-[16/9] max-h-[380px] w-full rounded-lg bg-sunken object-cover sm:aspect-[21/9]" />}
			<div className="gap-x-12 lg:grid lg:grid-cols-[minmax(0,1fr)_320px]">
				<header className="flex flex-col gap-4 border-b border-line pb-6 sm:max-lg:flex-row sm:max-lg:gap-8 lg:col-start-1 xl:flex-row xl:gap-8">
					<div className="shrink-0 max-sm:[&_time]:flex lg:max-xl:[&_time]:flex max-sm:[&_time]:flex-wrap lg:max-xl:[&_time]:flex-wrap max-sm:[&_time]:items-baseline lg:max-xl:[&_time]:items-baseline max-sm:[&_time]:gap-x-2 lg:max-xl:[&_time]:gap-x-2 max-sm:[&_time>span]:p-0 lg:max-xl:[&_time>span]:p-0 max-sm:[&_time>span:nth-child(2)]:order-first lg:max-xl:[&_time>span:nth-child(2)]:order-first max-sm:[&_time>span:nth-child(2)]:text-[56px] lg:max-xl:[&_time>span:nth-child(2)]:text-[56px]"><DateLeaf Day={Day} Language={T.Language} Size="lg" IsQuiet={!IsOpen} /></div>
					<div className="min-w-0 flex-1">
						<p className="flex flex-wrap items-center gap-1.5">
							{Event.CancelledAt && <Badge Tone="danger">{T("Cancelled")}</Badge>}
							{IsOver && !Event.CancelledAt && <Badge>{T("Over")}</Badge>}
							{Event.IsOfficial && <Badge Tone="sky"><Landmark aria-hidden />{T("Official")}</Badge>}
							<Badge>{T(EventCategories[Event.Category as keyof typeof EventCategories] ?? "Event")}</Badge>
							{Event.NeedsVolunteers && IsOpen && <Badge Tone="clay"><HandHelping aria-hidden />{T("Volunteers needed")}</Badge>}
							{Event.Visibility === "public" && <Badge><Globe aria-hidden />{T("Public")}</Badge>}
						</p>
						{!Event.IsOfficial && <OfficialNote Texts={[Event.Title, ...Event.Description.split("\n")]} T={T} className="mt-2" />}
						<h1 lang={LangOf(Event.Title, T.Language)} className="mt-2 text-2xl wrap-anywhere sm:text-3xl">{Event.Title}</h1>
						<p className="mt-1 text-muted"><Link href={`/c/${Event.Community.Slug}`} className="hover:text-ink hover:underline">{Event.Community.Name}</Link></p>
						<dl className="mt-4 space-y-3">
							<div className="flex gap-3"><dt><CalendarClock className="mt-0.5 size-[18px] text-muted" aria-label={T("When")} /></dt><dd><p className="font-medium">{FormatHours(Event, T.Language)}</p>{Event.TimeZone !== "Europe/Bratislava" && <p className="text-sm text-muted">{T("Time zone: {zone}", { zone: Event.TimeZone.replaceAll("_", " ") })}</p>}<LocalTime StartsAt={Event.StartsAt.toISOString()} TimeZone={Event.TimeZone} /></dd></div>
							<div className="flex gap-3"><dt><MapPin className="mt-0.5 size-[18px] text-muted" aria-label={T("Where")} /></dt><dd lang={LangOf(Event.Venue, T.Language)} className="font-medium wrap-anywhere">{Event.Venue}</dd></div>
							{Event.SeriesId && <div className="flex gap-3"><dt><Repeat className="mt-0.5 size-[18px] text-muted" aria-label={T("Repeats")} /></dt><dd>{Event.Recurrence === "monthly" ? T("Every month") : Event.Recurrence === "biweekly" ? T("Every two weeks") : T("Every week")}</dd></div>}
						</dl>
					</div>
				</header>
				<aside className="mt-6 lg:col-start-2 lg:row-span-3 lg:row-start-1 lg:mt-0">
					<div className="space-y-4 lg:sticky lg:top-8">
						{Event.CancelledAt ? (
							<Notice Tone="danger" Icon={<CalendarX2 aria-hidden />} Title={T("This event is cancelled")}>{T("You do not need to do anything.")}</Notice>
						) : IsOver ? (
							<Notice Icon={<History aria-hidden />} Title={T("This event is over")}>{T.Count(Event.Counts.Going, "{n} neighbor was going.", "{n} neighbors were going.")}</Notice>
						) : (
							<section aria-label={T("Your answer")} className="rounded-lg border border-line bg-surface p-4">
								<RsvpPanel EventId={Id} Status={Event.MyStatus} Position={Event.MyPosition} AllowMaybe={Event.AllowMaybe} IsFull={IsFull} IsMember={Event.IsMember} />
								{Event.MyStatus === "waitlist" && <p className="mt-2.5 text-sm text-muted">{T("If a place opens up, you get it automatically and we let you know.")}</p>}
								<div className="mt-4 border-t border-line pt-3">
									<p className="flex items-center gap-2 text-sm"><Users className="size-4 text-muted" aria-hidden /><span className="font-medium">{T.Count(Event.Counts.Going, "{n} going", "{n} are going")}</span>{Event.Counts.Maybe > 0 && <span className="text-muted">{T("{n} maybe", { n: Event.Counts.Maybe })}</span>}</p>
									{Event.Capacity !== null && (
										<>
											<div aria-hidden className="mt-2.5 h-1.5 overflow-hidden rounded-full bg-sunken"><div className="h-full rounded-full bg-brand" style={{ width: `${Math.min(100, ((Event.Capacity - Left!) / Event.Capacity) * 100)}%` }} /></div>
											<p className="mt-1.5 text-sm text-muted">{Left! > 0 ? T.Count(Left!, "{n} place left of {total}", "{n} places left of {total}", { total: Event.Capacity }) : Event.Counts.Waitlist > 0 ? T.Count(Event.Counts.Waitlist, "No places left, {n} person waiting", "No places left, {n} people waiting") : T("No places left")}</p>
										</>
									)}
									{Event.CanSeeNames ? <div className="mt-1"><AttendeeList EventId={Id} People={Event.People} Going={Event.Counts.Going} Maybe={Event.Counts.Maybe} /></div> : <p className="mt-2 text-sm text-muted">{Event.IsMember ? T("Only the organizer sees who is coming.") : T("Only members see who is coming.")}</p>}
								</div>
							</section>
						)}
						{IsOpen && <CalendarMenu EventId={Id} GoogleUrl={GoogleCalendarUrl(Event, `${Env.APP_URL}${Path}`)} />}
						<div className="flex flex-wrap gap-2 [&>*]:flex-1">
							{IsOpen && Event.IsMember && <InviteButton EventId={Id} CommunityName={Event.Community.Name} />}
							<ShareButton Title={Event.Title} Path={Path} IsPublic={Event.Visibility === "public"} CommunityName={Event.Community.Name} />
							<SaveButton Target={{ EventId: Id }} IsSaved={Event.IsSaved} />
						</div>
						<section className="flex flex-wrap items-center gap-3 border-t border-line pt-4">
							{Event.IsOfficial || !Event.Organizer ? <Avatar Name={Event.Community.Name} IsSquare /> : <Avatar Name={Event.Organizer.Name} Image={Event.Organizer.Image} />}
							<div className="min-w-0 flex-1">
								<p className="truncate font-medium">{Event.IsOfficial || !Event.Organizer ? Event.Community.Name : <Link href={`/u/${Event.Organizer.Id}`} className="hover:underline">{Event.Organizer.Name}</Link>}</p>
								<p className="truncate text-sm text-muted">{Event.IsOfficial ? T("Official organizer") : T("Organizer")}</p>
							</div>
							{Event.Organizer && !IsMine && !Event.IsOrganizerGone && <ContactButton UserId={Event.Organizer.Id} Context={{ EventId: Id }} Label={T("Send message")} className="w-full" />}
						</section>
					</div>
				</aside>
				<div className="mt-7 lg:col-start-1">
					{Event.Description && <section aria-label={T("About this event")}><RichText Lang={LangOf(`${Event.Title} ${Event.Description}`, T.Language)} Text={Event.Description} className="max-w-prose" /></section>}
					{Event.Lat !== null && Event.Lng !== null && (
						<section className="mt-8">
							<h2 className="mb-2.5 text-lg">{T("Where to find it")}</h2>
							<MapView Points={[{ Id, Kind: "event", Lat: Event.Lat, Lng: Event.Lng, Title: Event.Title, Subtitle: Event.Venue, Href: `/events/${Id}`, IsApproximate: true }]} Center={{ Lat: Event.Lat, Lng: Event.Lng, Zoom: 15 }} className="h-64 overflow-hidden rounded-lg border border-line" />
							<p className="mt-2 text-sm text-muted">{T("The spot on the map is approximate.")}</p>
						</section>
					)}
					{Event.Dates.length > 0 && (
						<section className="mt-8">
							<h2 className="mb-2.5 text-lg">{T("Other dates")}</h2>
							<ul className="flex flex-wrap gap-2">{Event.Dates.map((Item) => <li key={Item.Id}><Link href={`/events/${Item.Id}`} className="inline-flex h-10 items-center rounded-md border border-line bg-surface px-3 text-sm font-medium hover:bg-hover pointer-coarse:h-11">{FormatDay(DayOf({ ...Item, EndsAt: Item.StartsAt }), T.Language, { weekday: "short", day: "numeric", month: "short" })}</Link></li>)}</ul>
						</section>
					)}
				</div>
				{Event.PostId && <div className="mt-9 lg:col-start-1"><Discussion PostId={Event.PostId} /></div>}
			</div>
		</article>
	);
}
