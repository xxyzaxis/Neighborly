import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";

import { EventForm } from "@/features/events/event-form";
import { EventCategories } from "@/lib/catalog";
import { Today, ToWall } from "@/lib/zoned";
import { AppError } from "@/server/errors";
import { GetT } from "@/server/i18n";
import { GetEvent, ListEventHosts } from "@/server/services/events";
import { RequirePageViewer } from "@/server/session";
import { PageHeader } from "@/ui/display";

export async function generateMetadata(): Promise<Metadata> {
	return { title: (await GetT())("Edit event") };
}

export default async function EditEventPage(Props: { params: Promise<{ Id: string }> }) {
	const { Id } = await Props.params;
	const [Viewer, T] = await Promise.all([RequirePageViewer(), GetT()]);
	const [Event, Hosts] = await Promise.all([
		GetEvent(Viewer, Id).catch((Caught) => {
			if (Caught instanceof AppError) notFound();
			throw Caught;
		}),
		ListEventHosts(Viewer),
	]);
	if (!Event.CanManage || Event.CancelledAt || Event.EndsAt <= new Date()) redirect(`/events/${Id}`);
	const Start = ToWall(Event.StartsAt, Event.TimeZone);
	const End = ToWall(Event.EndsAt, Event.TimeZone);
	const IsShort = Event.EndsAt.getTime() - Event.StartsAt.getTime() < 86_400_000;
	return (
		<>
			<PageHeader Back={{ Href: `/events/${Id}`, Label: T("Back to the event") }} Title={T("Edit event")} className="mb-7" />
			<EventForm
				EventId={Id}
				MinDate={Today(Event.TimeZone)}
				HasLaterDates={Event.Dates.some((Item) => Item.StartsAt > Event.StartsAt)}
				Hosts={Hosts.filter((Host) => Host.Id === Event.CommunityId)}
				Initial={{ CommunityId: Event.CommunityId, Title: Event.Title, Description: Event.Description, Category: (Event.Category in EventCategories ? Event.Category : "gathering") as keyof typeof EventCategories, CoverId: Event.CoverId, Date: Start.Date, StartTime: Start.Time, EndTime: End.Time, EndDate: IsShort ? null : End.Date, TimeZone: Event.TimeZone, Venue: Event.Venue, Lat: Event.Lat, Lng: Event.Lng, Capacity: Event.Capacity, AllowMaybe: Event.AllowMaybe, ShowAttendees: Event.ShowAttendees, Visibility: Event.Visibility, Recurrence: Event.Recurrence, Occurrences: 2, IsOfficial: Event.IsOfficial, NeedsVolunteers: Event.NeedsVolunteers }}
			/>
		</>
	);
}
