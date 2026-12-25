export type Hours = Record<string, { Open: string; Close: string } | null>;
export const DayNames: Record<string, string> = { "1": "Monday", "2": "Tuesday", "3": "Wednesday", "4": "Thursday", "5": "Friday", "6": "Saturday", "7": "Sunday" };

function LocalTime(Moment: Date, TimeZone: string) {
	const Parts = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: TimeZone, weekday: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(Moment).map((Part) => [Part.type, Part.value]));
	return { Day: ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].indexOf(Parts.weekday!) + 1, Time: `${Parts.hour}:${Parts.minute}` };
}

export function OpenStatus(Hours: Hours, Moment = new Date(), TimeZone = "Europe/Bratislava"): { IsKnown: boolean; IsOpen: boolean; Until?: string; NextDay?: number; NextTime?: string; Today: number } {
	const { Day, Time } = LocalTime(Moment, TimeZone);
	if (!Object.values(Hours).some(Boolean)) return { IsKnown: false, IsOpen: false, Today: Day };
	const Yesterday = Hours[Day === 1 ? 7 : Day - 1];
	if (Yesterday && Yesterday.Close < Yesterday.Open && Time < Yesterday.Close) return { IsKnown: true, IsOpen: true, Until: Yesterday.Close, Today: Day };
	const Current = Hours[Day];
	if (Current && Time >= Current.Open && (Time < Current.Close || Current.Close < Current.Open)) return { IsKnown: true, IsOpen: true, Until: Current.Close, Today: Day };
	for (let Ahead = 0; Ahead <= 7; Ahead++) {
		const NextDay = ((Day - 1 + Ahead) % 7) + 1;
		const Next = Hours[NextDay];
		if (Next && (Ahead > 0 || Next.Open > Time)) return { IsKnown: true, IsOpen: false, NextDay, NextTime: Next.Open, Today: Day };
	}
	return { IsKnown: true, IsOpen: false, Today: Day };
}
