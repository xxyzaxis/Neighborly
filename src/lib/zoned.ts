const Formatters = new Map<string, Intl.DateTimeFormat>();

export function ToWall(Moment: Date, Zone: string) {
	const Formatter = Formatters.get(Zone) ?? new Intl.DateTimeFormat("en-US", { timeZone: Zone, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" });
	Formatters.set(Zone, Formatter);
	const Parts = Formatter.formatToParts(Moment);
	const Get = (Kind: string) => Parts.find((Part) => Part.type === Kind)!.value;
	return { Date: `${Get("year").padStart(4, "0")}-${Get("month")}-${Get("day")}`, Time: `${Get("hour")}:${Get("minute")}` };
}

export function FromWall(Day: string, Time: string, Zone: string) {
	const Wanted = Date.parse(`${Day}T${Time}:00Z`);
	const Offset = (Moment: number) => {
		const Wall = ToWall(new Date(Moment), Zone);
		return Date.parse(`${Wall.Date}T${Wall.Time}:00Z`) - Math.floor(Moment / 60_000) * 60_000;
	};
	const Before = Offset(Wanted - 86_400_000);
	const After = Offset(Wanted + 86_400_000);
	const Early = Wanted - Before;
	const Late = Wanted - After;
	return new Date(Offset(Early) !== Before && Offset(Late) === After ? Late : Early);
}

export function IsZone(Zone: string) {
	try {
		new Intl.DateTimeFormat("en-US", { timeZone: Zone });
		return true;
	} catch {
		return false;
	}
}

export function AddDays(Day: string, Amount: number) {
	return new Date(Date.parse(`${Day}T00:00:00Z`) + Amount * 86_400_000).toISOString().slice(0, 10);
}

export function AddMonths(Day: string, Amount: number) {
	const [Year, Month, DayNumber] = Day.split("-").map(Number) as [number, number, number];
	const LastDay = new Date(Date.UTC(Year, Month + Amount, 0)).getUTCDate();
	return new Date(Date.UTC(Year, Month - 1 + Amount, Math.min(DayNumber, LastDay))).toISOString().slice(0, 10);
}

export function DaysBetween(First: string, Second: string) {
	return Math.round((Date.parse(`${Second}T00:00:00Z`) - Date.parse(`${First}T00:00:00Z`)) / 86_400_000);
}

export function Today(Zone = "Europe/Bratislava") {
	return ToWall(new Date(), Zone).Date;
}

export function DayAsDate(Day: string) {
	return new Date(`${Day}T12:00:00Z`);
}
