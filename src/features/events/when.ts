import type { Language } from "@/i18n";
import { DayAsDate, ToWall } from "@/lib/zoned";
import { FormatDate, Locale } from "@/ui/time";

type Moment = { StartsAt: Date; EndsAt: Date; TimeZone: string };

export function FormatTime(Value: Date, Language: Language, Zone: string) {
	return FormatDate(Value, Language, { timeZone: Zone, hour: "numeric", minute: "2-digit" });
}

export function FormatHours(Event: Moment, Language: Language) {
	const IsSameDay = Event.EndsAt.getTime() - Event.StartsAt.getTime() < 86_400_000;
	if (IsSameDay) return `${FormatTime(Event.StartsAt, Language, Event.TimeZone)} – ${FormatTime(Event.EndsAt, Language, Event.TimeZone)}`;
	return new Intl.DateTimeFormat(Locale(Language), { timeZone: Event.TimeZone, day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }).formatRange(Event.StartsAt, Event.EndsAt);
}

export function DayOf(Event: Moment) {
	return ToWall(Event.StartsAt, Event.TimeZone).Date;
}

export function FormatDay(Day: string, Language: Language, Options: Intl.DateTimeFormatOptions) {
	return FormatDate(DayAsDate(Day), Language, { timeZone: "UTC", ...Options });
}
