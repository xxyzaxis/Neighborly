import { CircleAlert } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cache } from "react";

import { DayGrid, KeepInView } from "@/features/events/booking";
import { FacilityDialog } from "@/features/events/facility-form";
import { FormatDay, FormatHours } from "@/features/events/when";
import { LangOf } from "@/features/feed/text";
import { AppError } from "@/server/errors";
import { GetT } from "@/server/i18n";
import { GetFacilityDay, type FacilityFields } from "@/server/services/facilities";
import { RequirePageViewer } from "@/server/session";
import { Cx } from "@/ui/cx";
import { Notice, PageHeader } from "@/ui/display";

const Load = cache(async (Id: string, Day?: string) =>
	GetFacilityDay(await RequirePageViewer(), Id, Day).catch((Caught) => {
		if (Caught instanceof AppError) notFound();
		throw Caught;
	}),
);

type PageProps = { params: Promise<{ Id: string }>; searchParams: Promise<{ day?: string | string[] }> };

async function Read(Props: PageProps) {
	const [{ Id }, { day }] = await Promise.all([Props.params, Props.searchParams]);
	return Load(Id, typeof day === "string" ? day : undefined);
}

export async function generateMetadata(Props: PageProps): Promise<Metadata> {
	return { title: (await Read(Props)).Facility.Name };
}

export default async function FacilityPage(Props: PageProps) {
	const [T, Found] = await Promise.all([GetT(), Read(Props)]);
	const { Facility } = Found;
	const Left = Math.max(0, Facility.MaxActive - Found.MyActive);
	const FreeCount = Found.Slots.filter((Slot) => Slot.State === "free").length;
	return (
		<div className="max-w-3xl">
			<PageHeader Back={{ Href: "/facilities", Label: T("Shared spaces") }} Title={Facility.Name} Description={Found.Community.Name} Actions={Found.IsStaff && Found.IsEntitled && <FacilityDialog Communities={[]} Existing={{ ...Facility, SlotMinutes: Facility.SlotMinutes as FacilityFields["SlotMinutes"] }} />} />
			{Facility.Description && <p lang={LangOf(Facility.Description, T.Language)} className="mb-5 max-w-prose whitespace-pre-line wrap-anywhere">{Facility.Description}</p>}
			<KeepInView Day={Found.Day} Label={T("Choose a day")}>
				<ol className="flex gap-1.5">
					{Found.Days.map((Item) => {
						const IsChosen = Item.Date === Found.Day;
						return (
							<li key={Item.Date}>
								<Link href={`/facilities/${Facility.Id}?day=${Item.Date}`} scroll={false} aria-current={IsChosen ? "date" : undefined} aria-label={`${FormatDay(Item.Date, T.Language, { weekday: "long", day: "numeric", month: "long" })}, ${T.Count(Item.Free, "{n} free time", "{n} free times")}`} className={Cx("flex w-14 flex-col items-center rounded-md border py-2 leading-tight", IsChosen ? "border-brand bg-brand text-on-brand" : Item.Free === 0 ? "border-line bg-sunken text-muted hover:bg-hover" : "border-line bg-surface hover:bg-hover")}>
									<span className={Cx("text-xs", !IsChosen && "text-muted")}>{FormatDay(Item.Date, T.Language, { weekday: "short" })}</span>
									<span className="my-0.5 text-lg font-semibold tabular-nums">{Number(Item.Date.slice(8))}</span>
									<span className={Cx("text-xs", !IsChosen && "text-muted")}>{FormatDay(Item.Date, T.Language, { month: "short" })}</span>
								</Link>
							</li>
						);
					})}
				</ol>
			</KeepInView>
			<header className="mt-5 mb-3 flex flex-wrap items-baseline justify-between gap-x-4">
				<h2 className="text-lg first-letter:uppercase">{FormatDay(Found.Day, T.Language, { weekday: "long", day: "numeric", month: "long" })}</h2>
				<p className="text-sm text-muted">{FreeCount > 0 ? T.Count(FreeCount, "{n} free time", "{n} free times") : T("Nothing free on this day")}</p>
			</header>
			{!Found.IsEntitled ? <Notice Tone="amber" Icon={<CircleAlert aria-hidden />} className="mb-3">{T("Booking is paused because the community's plan has changed. Ask an administrator.")}</Notice> : Left === 0 && <Notice Tone="amber" Icon={<CircleAlert aria-hidden />} className="mb-3">{T("You have reached the limit for this space. Cancel a booking or wait until one is over.")}</Notice>}
			<DayGrid FacilityId={Facility.Id} CanBook={Found.IsEntitled && Left > 0} Slots={Found.Slots.map((Slot) => ({ Key: `${Slot.StartsAt.toISOString()}-${Slot.State}`, StartsAt: Slot.StartsAt.toISOString(), Label: FormatHours({ ...Slot, TimeZone: "Europe/Bratislava" }, T.Language), State: Slot.State, BookingId: Slot.BookingId, Name: Slot.Name }))} />
			<p className="mt-3 text-sm text-muted">{T.Count(Facility.MaxActive, "Each person can have {n} upcoming booking.", "Each person can have {n} upcoming bookings.")} {Found.IsStaff ? T("You see names because you manage this community. Residents only see that a time is booked.") : T("Neighbors do not see who booked.")}</p>
		</div>
	);
}
