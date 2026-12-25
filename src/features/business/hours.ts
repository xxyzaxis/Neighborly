import type { Language } from "@/i18n";
import { AddDays, AddMonths, ToWall } from "@/lib/zoned";
import { FormatClock } from "@/ui/time";

export type Interval = { Open: string; Close: string };
export type Hours = Record<string, Interval | Interval[] | null>;
export type HourException = { From: string; To: string; Note: string; Hours: Interval[] };
export const DayNames: Record<string, string> = { "1": "Monday", "2": "Tuesday", "3": "Wednesday", "4": "Thursday", "5": "Friday", "6": "Saturday", "7": "Sunday" };

export function IntervalsOf(Value: Interval | Interval[] | null | undefined): Interval[] {
	return !Value ? [] : Array.isArray(Value) ? Value : [Value];
}

export function WeekdayOf(Day: string) {
	return new Date(`${Day}T12:00:00Z`).getUTCDay() || 7;
}

export function HoursOn(Week: Hours, Exceptions: HourException[], Day: string) {
	const Exception = Exceptions.find((Item) => Item.From <= Day && Day <= Item.To) ?? null;
	return { Intervals: Exception ? Exception.Hours : IntervalsOf(Week[WeekdayOf(Day)]), Exception };
}

export function FormatIntervals(Intervals: Interval[], Language: Language) {
	return Intervals.map((Item) => `${Item.Open === "00:00" ? (Language === "sk" ? "0:00" : "12:00 AM") : FormatClock(Item.Open, Language)} – ${FormatClock(Item.Close, Language)}`).join(", ");
}

export function OpenStatus(Week: Hours, Moment = new Date(), TimeZone = "Europe/Bratislava", Exceptions: HourException[] = []): { IsKnown: boolean; IsOpen: boolean; Until?: string; NextDate?: string; NextDay?: number; NextTime?: string; Date: string; Today: number } {
	const { Date: Day, Time } = ToWall(Moment, TimeZone);
	const Base = { Date: Day, Today: WeekdayOf(Day) };
	if (!Object.values(Week).some((Value) => IntervalsOf(Value).length > 0)) return { IsKnown: false, IsOpen: false, ...Base };
	const Late = HoursOn(Week, Exceptions, AddDays(Day, -1)).Intervals.find((Item) => Item.Close < Item.Open && Time < Item.Close);
	if (Late) return { IsKnown: true, IsOpen: true, Until: Late.Close, ...Base };
	const Today = HoursOn(Week, Exceptions, Day).Intervals;
	const Current = Today.find((Item) => Item.Open <= Time && (Time < Item.Close || Item.Close < Item.Open));
	if (Current) return { IsKnown: true, IsOpen: true, Until: Current.Close, ...Base };
	for (let Ahead = 0; Ahead <= 60; Ahead++) {
		const NextDate = AddDays(Day, Ahead);
		const Next = HoursOn(Week, Exceptions, NextDate).Intervals.find((Item) => Ahead > 0 || Item.Open > Time);
		if (Next) return { IsKnown: true, IsOpen: false, NextDate, NextDay: WeekdayOf(NextDate), NextTime: Next.Open, ...Base };
	}
	return { IsKnown: true, IsOpen: false, ...Base };
}

function EasterSunday(Year: number) {
	const Golden = Year % 19;
	const Century = Math.floor(Year / 100);
	const Moon = (Century - Math.floor(Century / 4) - Math.floor((8 * Century + 13) / 25) + 19 * Golden + 15) % 30;
	const Full = Moon - Math.floor(Moon / 28) * (1 - Math.floor(29 / (Moon + 1)) * Math.floor((21 - Golden) / 11));
	const Weekday = (Year + Math.floor(Year / 4) + Full + 2 - Century + Math.floor(Century / 4)) % 7;
	const Offset = Full - Weekday;
	const Month = 3 + Math.floor((Offset + 40) / 44);
	return `${Year}-${String(Month).padStart(2, "0")}-${String(Offset + 28 - 31 * Math.floor(Month / 4)).padStart(2, "0")}`;
}

export function PublicHolidays(From: string) {
	const Until = AddMonths(From, 12);
	return [0, 1].flatMap((Ahead) => {
		const Year = Number(From.slice(0, 4)) + Ahead;
		const Easter = EasterSunday(Year);
		return [
			{ Date: `${Year}-01-01`, Name: "New Year's Day" },
			{ Date: `${Year}-01-06`, Name: "Epiphany" },
			{ Date: AddDays(Easter, -2), Name: "Good Friday" },
			{ Date: Easter, Name: "Easter Sunday" },
			{ Date: AddDays(Easter, 1), Name: "Easter Monday" },
			{ Date: `${Year}-05-01`, Name: "Labor Day" },
			{ Date: `${Year}-05-08`, Name: "Victory Day" },
			{ Date: `${Year}-07-05`, Name: "Saints Cyril and Methodius Day" },
			{ Date: `${Year}-08-29`, Name: "Slovak National Uprising Day" },
			{ Date: `${Year}-09-15`, Name: "Our Lady of Sorrows" },
			{ Date: `${Year}-11-01`, Name: "All Saints' Day" },
			{ Date: `${Year}-12-24`, Name: "Christmas Eve" },
			{ Date: `${Year}-12-25`, Name: "Christmas Day" },
			{ Date: `${Year}-12-26`, Name: "St. Stephen's Day" },
		];
	}).filter((Item) => Item.Date >= From && Item.Date < Until);
}
