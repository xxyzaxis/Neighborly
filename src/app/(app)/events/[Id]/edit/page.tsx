import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";

import { EventForm } from "@/features/events/event-form";
import { Today } from "@/lib/zoned";
import { AppError } from "@/server/errors";
import { GetT } from "@/server/i18n";
import { GetEvent, ListEventHosts, ToFields } from "@/server/services/events";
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
	return (
		<>
			<PageHeader Back={{ Href: `/events/${Id}`, Label: T("Back to the event") }} Title={T("Edit event")} className="mb-7" />
			<EventForm
				EventId={Id}
				MinDate={Today(Event.TimeZone)}
				HasLaterDates={Event.Dates.some((Item) => Item.StartsAt > Event.StartsAt)}
				Hosts={Hosts.filter((Host) => Host.Id === Event.CommunityId)}
				Initial={ToFields(Event)}
			/>
		</>
	);
}
