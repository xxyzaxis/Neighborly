import { ChevronLeft, ChevronRight, DoorOpen, Megaphone } from "lucide-react";
import Link from "next/link";

import { LangOf } from "@/features/feed/text";
import { AddDays, AddMonths, DaysBetween, Today, ToWall } from "@/lib/zoned";
import { GetT } from "@/server/i18n";
import type { GetCalendar } from "@/server/services/events";
import { ButtonClass } from "@/ui/button";
import { Cx } from "@/ui/cx";

import { EventRow } from "./event-row";
import { DayOf, FormatDay, FormatHours, FormatTime } from "./when";

type Calendar = Awaited<ReturnType<typeof GetCalendar>>;
type Entry = { Key: string; Kind: "event" | "notice" | "booking"; Title: string; Time: string; Href: string; IsMine?: boolean; IsCancelled?: boolean };

export function MonthDays(Month: string) {
	const First = `${Month}-01`;
	const Lead = (new Date(`${First}T12:00:00Z`).getUTCDay() + 6) % 7;
	const Start = AddDays(First, -Lead);
	const Length = DaysBetween(First, AddMonths(First, 1));
	return Array.from({ length: Math.ceil((Lead + Length) / 7) * 7 }, (_Unused, Position) => AddDays(Start, Position));
}

function SpannedDays(Event: Calendar["Events"][number]) {
	const First = DayOf(Event);
	const Last = ToWall(new Date(Event.EndsAt.getTime() - 60_000), Event.TimeZone).Date;
	const Length = Event.EndsAt.getTime() - Event.StartsAt.getTime() < 86_400_000 ? 0 : DaysBetween(First, Last);
	return Array.from({ length: Length + 1 }, (_Unused, Position) => AddDays(First, Position));
}

export async function MonthView(Props: { Calendar: Calendar; Month: string; Day: string | null; Link: (Changes: Record<string, string | null>) => string; HasCommunity: boolean }) {
	const T = await GetT();
	const Now = Today();
	const Days = MonthDays(Props.Month);
	const ByDay = new Map<string, Entry[]>();
	const Add = (Day: string, Item: Entry) => ByDay.set(Day, [...(ByDay.get(Day) ?? []), Item]);
	const NoticeDay = (Moment: Date) => ToWall(new Date(Moment.getTime() - 60_000), "Europe/Bratislava").Date;
	for (const Notice of Props.Calendar.Notices) Add(NoticeDay(Notice.Date), { Key: Notice.Id, Kind: "notice", Title: Notice.Title || Notice.Body, Time: "", Href: `/p/${Notice.Id}` });
	for (const Event of Props.Calendar.Events) for (const Day of SpannedDays(Event)) Add(Day, { Key: Event.Id, Kind: "event", Title: Event.Title, Time: Day === DayOf(Event) ? FormatTime(Event.StartsAt, T.Language, Event.TimeZone) : "", Href: `/events/${Event.Id}`, IsMine: Event.MyStatus === "going", IsCancelled: Event.IsCancelled });
	for (const Booking of Props.Calendar.Bookings) Add(ToWall(Booking.StartsAt, "Europe/Bratislava").Date, { Key: Booking.Id, Kind: "booking", Title: Booking.Name, Time: FormatTime(Booking.StartsAt, T.Language, "Europe/Bratislava"), Href: `/facilities/${Booking.FacilityId}` });
	const Selected = Props.Day ?? (Now.startsWith(Props.Month) ? Now : (Days.find((Day) => Day.startsWith(Props.Month) && ByDay.has(Day)) ?? `${Props.Month}-01`));
	const Tones = { event: "bg-brand-soft text-brand-ink hover:bg-brand-soft/70", notice: "bg-amber-soft text-amber hover:bg-amber-soft/70", booking: "bg-plum-soft text-plum hover:bg-plum-soft/70" };
	const Dots = { event: "bg-brand", notice: "bg-amber", booking: "bg-plum" };
	const DayEvents = Props.Calendar.Events.filter((Event) => SpannedDays(Event).includes(Selected));
	const Others = (ByDay.get(Selected) ?? []).filter((Item) => Item.Kind !== "event");
	const Turn = (Amount: number) => AddMonths(`${Props.Month}-01`, Amount).slice(0, 7);
	return (
		<section aria-label={T("Calendar")}>
			<header className="mb-3 flex items-center gap-1">
				<h2 className="mr-auto text-xl first-letter:uppercase">{FormatDay(`${Props.Month}-01`, T.Language, { month: "long", year: "numeric" })}</h2>
				{!Now.startsWith(Props.Month) && <Link href={Props.Link({ month: null, day: null })} scroll={false} className={ButtonClass({ Size: "sm", Kind: "ghost" })}>{T("Today")}</Link>}
				<Link href={Props.Link({ month: Turn(-1), day: null })} scroll={false} aria-label={T("Previous month")} className="inline-flex size-10 items-center justify-center rounded-md text-muted hover:bg-hover hover:text-ink pointer-coarse:size-11"><ChevronLeft className="size-5" /></Link>
				<Link href={Props.Link({ month: Turn(1), day: null })} scroll={false} aria-label={T("Next month")} className="inline-flex size-10 items-center justify-center rounded-md text-muted hover:bg-hover hover:text-ink pointer-coarse:size-11"><ChevronRight className="size-5" /></Link>
			</header>
			<div aria-hidden className="grid grid-cols-7 border-b border-line pb-1.5 text-center text-xs font-medium text-muted lg:text-left">
				{Days.slice(0, 7).map((Day) => <span key={Day} className="lg:px-2">{FormatDay(Day, T.Language, { weekday: "short" })}</span>)}
			</div>
			<ol className="grid grid-cols-7">
				{Days.map((Day) => {
					const Items = ByDay.get(Day) ?? [];
					const IsOutside = !Day.startsWith(Props.Month);
					const IsChosen = Day === Selected;
					const Label = `${FormatDay(Day, T.Language, { weekday: "long", day: "numeric", month: "long" })}${Items.length > 0 ? `, ${T.Count(Items.length, "{n} entry", "{n} entries")}` : ""}`;
					return (
						<li key={Day} className={Cx("relative min-w-0 border-b border-line lg:min-h-[108px] lg:border-l lg:p-1 lg:nth-[7n+1]:border-l-0", IsOutside && "bg-sunken/60 text-muted")}>
							<Link href={Props.Link({ month: Props.Month, day: Day })} scroll={false} aria-label={Label} aria-current={Day === Now ? "date" : undefined} className={Cx("flex h-13 flex-col items-center gap-1 rounded-md pt-1.5 text-sm tabular-nums lg:h-7 lg:w-7 lg:justify-center lg:pt-0", IsChosen && "max-lg:bg-hover", Props.Day === Day && "lg:bg-hover")}>
								<span className={Cx("flex size-7 items-center justify-center rounded-full", Day === Now && "bg-brand font-semibold text-on-brand", IsChosen && Day !== Now && "font-semibold")}>{Number(Day.slice(8))}</span>
								<span aria-hidden className="flex gap-0.5 lg:hidden">{Items.slice(0, 3).map((Item) => <span key={Item.Key} className={Cx("size-1.5 rounded-full", Dots[Item.Kind])} />)}</span>
							</Link>
							<ul className="mt-0.5 hidden space-y-0.5 lg:block">
								{Items.slice(0, Items.length > 3 ? 2 : 3).map((Item) => (
									<li key={Item.Key}>
										<Link href={Item.Href} title={Item.Title} className={Cx("flex items-center gap-1 rounded-sm px-1.5 py-0.5 text-xs", Tones[Item.Kind], Item.IsMine && "font-semibold", Item.IsCancelled && "line-through opacity-70")}>
											{Item.Kind === "notice" && <Megaphone className="size-3 shrink-0" aria-label={T("Notice")} />}
											<span lang={LangOf(Item.Title, T.Language)} className="truncate">{Item.Title}</span>
										</Link>
									</li>
								))}
								{Items.length > 3 && <li><Link href={Props.Link({ month: Props.Month, day: Day })} scroll={false} className="block rounded-sm px-1.5 py-0.5 text-xs text-muted hover:bg-hover">{T("{n} more", { n: Items.length - 2 })}</Link></li>}
							</ul>
						</li>
					);
				})}
			</ol>
			<p className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
				{([["event", T("Events")], ["notice", T("Building notices")], ["booking", T("Your bookings")]] as const).map(([Kind, Label]) => <span key={Kind} className="inline-flex items-center gap-1.5"><span className={Cx("size-2 rounded-full", Dots[Kind])} />{Label}</span>)}
			</p>
			<section aria-live="polite" className={Cx("mt-6", !Props.Day && "lg:hidden")}>
				<h3 className="border-b border-line pb-2 text-lg first-letter:uppercase">{FormatDay(Selected, T.Language, { weekday: "long", day: "numeric", month: "long" })}</h3>
				{DayEvents.length + Others.length === 0 && <p className="py-5 text-muted">{T("Nothing planned on this day.")} <Link href={Selected >= Now ? `/events/new?date=${Selected}` : "/events/new"} className="font-medium text-brand-ink underline underline-offset-2">{T("Plan an event")}</Link></p>}
				<ul className="divide-y divide-line">
					{Others.map((Item) => (
						<li key={Item.Key}>
							<Link href={Item.Href} className="-mx-2 flex min-h-14 items-center gap-3 rounded-md px-2 py-3 hover:bg-hover">
								{Item.Kind === "notice" ? <Megaphone className="size-5 shrink-0 text-amber" aria-hidden /> : <DoorOpen className="size-5 shrink-0 text-plum" aria-hidden />}
								<span className="min-w-0"><span lang={LangOf(Item.Title, T.Language)} className="block font-medium">{Item.Title}</span><span className="block text-sm text-muted">{Item.Kind === "notice" ? T("Building notice") : `${T("Your booking")}, ${FormatHours({ ...Props.Calendar.Bookings.find((Booking) => Booking.Id === Item.Key)!, TimeZone: "Europe/Bratislava" }, T.Language)}`}</span></span>
							</Link>
						</li>
					))}
					{DayEvents.map((Event) => <li key={Event.Id}><EventRow Event={Event} HasCommunity={Props.HasCommunity} /></li>)}
				</ul>
			</section>
		</section>
	);
}

export async function MiniMonth(Props: { Month: string; Marked: Set<string> }) {
	const T = await GetT();
	const Now = Today();
	const Days = MonthDays(Props.Month);
	return (
		<section>
			<h2 className="mb-2 text-base first-letter:uppercase"><Link href="/events?view=calendar" className="hover:underline">{FormatDay(`${Props.Month}-01`, T.Language, { month: "long", year: "numeric" })}</Link></h2>
			<ol className="grid grid-cols-7 text-center text-sm tabular-nums">
				{Days.slice(0, 7).map((Day) => <li key={`head-${Day}`} aria-hidden className="pb-1 text-xs text-muted">{FormatDay(Day, T.Language, { weekday: "narrow" })}</li>)}
				{Days.map((Day) => (
					<li key={Day}>
						{Day.startsWith(Props.Month) && (
							<Link href={`/events?view=calendar&month=${Props.Month}&day=${Day}`} aria-label={FormatDay(Day, T.Language, { dateStyle: "long" })} className={Cx("relative mx-auto flex size-8 items-center justify-center rounded-full hover:bg-hover", Day === Now ? "bg-brand font-semibold text-on-brand hover:bg-brand-hover" : Props.Marked.has(Day) ? "font-semibold" : "text-muted")}>
								{Number(Day.slice(8))}
								{Props.Marked.has(Day) && <span aria-hidden className={Cx("absolute bottom-0.5 size-1 rounded-full", Day === Now ? "bg-on-brand" : "bg-brand")} />}
							</Link>
						)}
					</li>
				))}
			</ol>
		</section>
	);
}
