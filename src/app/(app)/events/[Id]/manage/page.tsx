import { Pencil } from "lucide-react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { AttendeeMessage, CheckInList } from "@/features/events/organizer";
import { DayOf, FormatDay, FormatHours } from "@/features/events/when";
import { AppError } from "@/server/errors";
import { GetT } from "@/server/i18n";
import { GetManagedEvent } from "@/server/services/events";
import { RequirePageViewer } from "@/server/session";
import { LinkButton } from "@/ui/button";
import { PageHeader } from "@/ui/display";

export async function generateMetadata(): Promise<Metadata> {
	return { title: (await GetT())("Attendees") };
}

export default async function ManageEventPage(Props: { params: Promise<{ Id: string }> }) {
	const { Id } = await Props.params;
	const [Viewer, T] = await Promise.all([RequirePageViewer(), GetT()]);
	const Event = await GetManagedEvent(Viewer, Id).catch((Caught) => {
		if (Caught instanceof AppError) notFound();
		throw Caught;
	});
	const IsOpen = !Event.CancelledAt && Event.EndsAt > new Date();
	const Figures = [
		{ Label: T("Going"), Value: Event.Capacity === null ? String(Event.Counts.Going) : `${Event.Counts.Going}/${Event.Capacity}` },
		{ Label: T("Maybe"), Value: String(Event.Counts.Maybe) },
		{ Label: T("Waitlist"), Value: String(Event.Counts.Waitlist) },
		{ Label: T("Checked in"), Value: String(Event.CheckedIn) },
	];
	return (
		<>
			<PageHeader Back={{ Href: `/events/${Id}`, Label: T("Back to the event") }} Title={Event.Title} Description={`${FormatDay(DayOf(Event), T.Language, { weekday: "long", day: "numeric", month: "long" })}, ${FormatHours(Event, T.Language)}`} Actions={IsOpen && <LinkButton href={`/events/${Id}/edit`} Icon={<Pencil aria-hidden />}>{T("Edit event")}</LinkButton>} />
			<dl className="mb-6 grid grid-cols-4 divide-x divide-line border-y border-line">
				{Figures.map((Figure) => <div key={Figure.Label} className="flex flex-col-reverse px-3 py-3 first:pl-0 sm:px-5"><dt className="text-xs text-muted sm:text-sm">{Figure.Label}</dt><dd className="text-xl font-semibold tabular-nums sm:text-2xl">{Figure.Value}</dd></div>)}
			</dl>
			<div className="grid gap-x-12 gap-y-10 lg:grid-cols-[minmax(0,1fr)_340px]">
				<CheckInList EventId={Id} CanCheckIn={Event.CanCheckIn} Counts={Event.Counts} />
				{!Event.CancelledAt && <AttendeeMessage EventId={Id} />}
			</div>
		</>
	);
}
