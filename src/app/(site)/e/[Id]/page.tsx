import { CalendarClock, CalendarX2, HandHelping, Landmark, MapPin, Users } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cache } from "react";

import { OfficialNote } from "@/features/business/parts";
import { JoinButton } from "@/features/community/join-button";
import { DateLeaf } from "@/features/events/date-leaf";
import { CalendarMenu, LocalTime, ShareButton } from "@/features/events/event-menus";
import { GoogleCalendarUrl } from "@/features/events/google";
import { RichText } from "@/features/feed/rich-text";
import { DayOf, FormatDay, FormatHours } from "@/features/events/when";
import { LangOf } from "@/features/feed/text";
import { EventCategories } from "@/lib/catalog";
import { Env } from "@/server/env";
import { GetT } from "@/server/i18n";
import { FindMembership } from "@/server/permissions";
import { GetPublicEvent } from "@/server/services/events";
import { GetViewer } from "@/server/session";
import { LinkButton } from "@/ui/button";
import { Badge, MediaUrl, Notice, Picture } from "@/ui/display";

const Load = cache(GetPublicEvent);

export async function generateMetadata(Props: { params: Promise<{ Id: string }> }): Promise<Metadata> {
	const [Event, T] = await Promise.all([Load((await Props.params).Id), GetT()]);
	if (!Event) return {};
	const Summary = `${FormatDay(DayOf(Event), T.Language, { weekday: "long", day: "numeric", month: "long" })}, ${FormatHours(Event, T.Language)}. ${Event.Venue}`;
	return { title: Event.Title, description: Summary, alternates: { canonical: `/e/${Event.Id}` }, openGraph: { title: Event.Title, description: Summary, url: `/e/${Event.Id}`, siteName: "Neighborly", ...(Event.CoverId ? { images: [MediaUrl(Event.CoverId, 960)] } : {}) }, robots: Event.CancelledAt || Event.EndsAt < new Date() ? { index: false } : undefined };
}

export default async function PublicEventPage(Props: { params: Promise<{ Id: string }> }) {
	const [Event, T, Viewer] = await Promise.all([Load((await Props.params).Id), GetT(), GetViewer()]);
	if (!Event) notFound();
	const Seat = Viewer ? (await FindMembership(Viewer.Id, Event.CommunityId))?.Membership : undefined;
	const IsMember = Seat?.Status === "active";
	const Next = `?next=${encodeURIComponent(`/e/${Event.Id}?join=1`)}`;
	const Invitation = Event.CommunityPrivacy === "private" ? T("Ask to join {name}", { name: Event.CommunityName }) : T("Join {community} to take part", { community: Event.CommunityName });
	const IsOver = Event.EndsAt <= new Date();
	const Left = Event.Capacity === null ? null : Math.max(0, Event.Capacity - Event.Going);
	return (
		<div className="mx-auto w-full max-w-3xl px-4 py-8 sm:px-6 sm:py-12">
			{Event.CoverId && <Picture MediaId={Event.CoverId} Alt="" IsEager Sizes="(max-width: 768px) 100vw, 720px" className="mb-7 aspect-[16/9] w-full rounded-lg bg-sunken object-cover" />}
			<header className="flex flex-col gap-4 sm:flex-row sm:gap-9">
				<div className="shrink-0"><DateLeaf Day={DayOf(Event)} Language={T.Language} Size="lg" IsQuiet={IsOver || Event.CancelledAt !== null} /></div>
				<div className="min-w-0 flex-1">
					<p className="flex flex-wrap gap-1.5">
						{Event.IsOfficial && <Badge Tone="sky"><Landmark aria-hidden />{T("Official")}</Badge>}
						<Badge>{T(EventCategories[Event.Category as keyof typeof EventCategories] ?? "Event")}</Badge>
						{Event.NeedsVolunteers && !IsOver && <Badge Tone="clay"><HandHelping aria-hidden />{T("Volunteers needed")}</Badge>}
					</p>
					{!Event.IsOfficial && <OfficialNote Texts={[Event.Title, ...Event.Description.split("\n")]} T={T} className="mt-2" />}
						<h1 lang={LangOf(Event.Title, T.Language)} className="mt-2 text-2xl wrap-anywhere sm:text-3xl">{Event.Title}</h1>
					<p className="mt-1 text-muted">{T("Hosted by {community}", { community: Event.CommunityName })}</p>
					<dl className="mt-5 space-y-3">
						<div className="flex gap-3"><dt><CalendarClock className="mt-0.5 size-[18px] text-muted" aria-label={T("When")} /></dt><dd className="font-medium">{FormatHours(Event, T.Language)}<LocalTime StartsAt={Event.StartsAt.toISOString()} TimeZone={Event.TimeZone} /></dd></div>
						<div className="flex gap-3"><dt><MapPin className="mt-0.5 size-[18px] text-muted" aria-label={T("Where")} /></dt><dd lang={LangOf(Event.Venue, T.Language)} className="font-medium wrap-anywhere">{Event.Venue}</dd></div>
						<div className="flex gap-3"><dt><Users className="mt-0.5 size-[18px] text-muted" aria-label={T("Attendance")} /></dt><dd>{T.Count(Event.Going, "{n} going", "{n} are going")}{Left !== null && `, ${Left > 0 ? T.Count(Left, "{n} place left", "{n} places left") : T("No places left")}`}</dd></div>
					</dl>
				</div>
			</header>
			{Event.CancelledAt ? <Notice Tone="danger" Icon={<CalendarX2 aria-hidden />} Title={T("This event is cancelled")} className="mt-7" /> : IsOver ? <Notice Title={T("This event is over")} className="mt-7" /> : (
				<div className="mt-7 flex flex-wrap items-center gap-2 border-y border-line py-4">
					{IsMember ? <LinkButton Kind="primary" href={`/events/${Event.Id}`}>{T("Answer the invitation")}</LinkButton> : !Viewer && Event.CommunityPrivacy !== "invite" ? <><LinkButton Kind="primary" href={`/register${Next}`}>{Invitation}</LinkButton><Link href={`/login${Next}`} className="inline-flex min-h-11 items-center px-2 font-medium text-brand-ink underline-offset-4 hover:underline">{T("I have an account")}</Link></>
						: Event.CommunityPrivacy === "invite" && !Seat ? <p className="w-full text-muted">{T("Only members of {community} can answer here. They come in with an invitation.", { community: Event.CommunityName })}</p>
						: Seat?.Status === "banned" ? <LinkButton href="/settings/appeals">{T("See the reason")}</LinkButton>
						: <JoinButton CommunityId={Event.CommunityId} Slug={Event.CommunitySlug} Name={Event.CommunityName} Kind={Event.CommunityKind} IsPublic={Event.CommunityPrivacy === "public"} Status={Seat?.Status ?? null} AwaitsEmail={Seat?.AwaitsEmail} IsLead Label={Invitation} To={`/events/${Event.Id}`} />}
					<div><CalendarMenu EventId={Event.Id} GoogleUrl={GoogleCalendarUrl(Event, `${Env.APP_URL}/e/${Event.Id}`)} /></div>
					<ShareButton Title={Event.Title} Path={`/e/${Event.Id}`} IsPublic CommunityName={Event.CommunityName} />
				</div>
			)}
			{Event.Description && <section aria-label={T("About this event")} className="mt-7"><RichText Text={Event.Description} className="max-w-prose" /></section>}
		</div>
	);
}
