import { ChevronRight, DoorOpen, Sparkles } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { CancelBookingButton } from "@/features/events/booking";
import { FacilityDialog } from "@/features/events/facility-form";
import { DayOf, FormatDay, FormatHours } from "@/features/events/when";
import { LangOf } from "@/features/feed/text";
import { GetT } from "@/server/i18n";
import { GetScope } from "@/server/permissions";
import { ListFacilities } from "@/server/services/facilities";
import { RequirePageViewer } from "@/server/session";
import { LinkButton } from "@/ui/button";
import { Empty, Notice, PageHeader } from "@/ui/display";
import { FormatClock } from "@/ui/time";

export async function generateMetadata(): Promise<Metadata> {
	return { title: (await GetT())("Shared spaces") };
}

export default async function FacilitiesPage() {
	const Viewer = await RequirePageViewer();
	const [T, Scope] = await Promise.all([GetT(), GetScope(Viewer.Id)]);
	const { Facilities, Bookings, Manageable } = await ListFacilities(Viewer, Scope.Ids);
	const Entitled = Manageable.filter((Community) => Community.IsEntitled).map(({ Id, Name }) => ({ Id, Name }));
	const Locked = Manageable.find((Community) => !Community.IsEntitled);
	const Groups = Object.values(Object.groupBy(Facilities, (Facility) => Facility.CommunityId)).filter((Group) => Group !== undefined);
	return (
		<div className="max-w-3xl">
			<PageHeader Title={T("Shared spaces")} Description={T("Book the laundry room, common room, or anything else your building shares.")} Actions={Entitled.length > 0 && <FacilityDialog Communities={Entitled} />} />
			{Bookings.length > 0 && (
				<section className="mb-9">
					<h2 className="border-b border-line pb-2 text-lg">{T("Your bookings")}</h2>
					<ul className="divide-y divide-line">
						{Bookings.map((Booking) => {
							const Moment = { ...Booking, TimeZone: "Europe/Bratislava" };
							const When = `${FormatDay(DayOf(Moment), T.Language, { weekday: "long", day: "numeric", month: "long" })}, ${FormatHours(Moment, T.Language)}`;
							return (
								<li key={Booking.Id} className="flex items-center gap-3 py-3">
									<Link href={`/facilities/${Booking.FacilityId}?day=${DayOf(Moment)}`} className="min-w-0 flex-1 hover:underline"><span className="block truncate font-medium">{Booking.Name}</span><span className="block text-sm text-muted first-letter:uppercase">{When}</span></Link>
									{Booking.StartsAt > new Date() && <CancelBookingButton BookingId={Booking.Id} Label={When} />}
								</li>
							);
						})}
					</ul>
				</section>
			)}
			{Groups.map((Group) => (
				<section key={Group[0]!.CommunityId} className="mb-9">
					<h2 className="border-b border-line pb-2 text-lg">{Group[0]!.CommunityName}</h2>
					<ul className="divide-y divide-line">
						{Group.map((Facility) => (
							<li key={Facility.Id}>
								<Link href={`/facilities/${Facility.Id}`} className="-mx-2 flex items-center gap-4 rounded-md px-2 py-4 hover:bg-hover">
									<DoorOpen className="size-5 shrink-0 text-brand" aria-hidden />
									<span className="min-w-0 flex-1">
										<span className="block font-medium">{Facility.Name}</span>
										{Facility.Description && <span lang={LangOf(Facility.Description, T.Language)} className="line-clamp-2 text-sm text-muted">{Facility.Description}</span>}
										<span className="mt-0.5 block text-sm text-muted">{T("Open {open} to {close}", { open: FormatClock(`${String(Facility.OpenHour).padStart(2, "0")}:00`, T.Language), close: FormatClock(`${String(Facility.CloseHour).padStart(2, "0")}:00`, T.Language) })}</span>
									</span>
									<ChevronRight className="size-4 shrink-0 text-muted" aria-hidden />
								</Link>
							</li>
						))}
					</ul>
				</section>
			))}
			{Facilities.length === 0 && !Locked && <Empty Icon={<DoorOpen />} Title={T("No shared spaces yet")} Text={Entitled.length > 0 ? T("Add the first one. Residents can then book a time without a paper list on the door.") : T("When an administrator adds a laundry room or a common room, you can book it here.")} />}
			{Locked && <Notice Tone="sky" Icon={<Sparkles aria-hidden />} Title={T("Let residents book shared spaces")} Action={<LinkButton Size="sm" href={`/c/${Locked.Slug}/manage/billing`}>{T("See plans")}</LinkButton>}>{T("Booking is part of Community Pro. {community} is on the free plan.", { community: Locked.Name })}</Notice>}
		</div>
	);
}
