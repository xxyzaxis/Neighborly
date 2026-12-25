export type CalendarEntry = { Uid: string; Title: string; Description?: string; Location?: string; Url?: string; StartsAt: Date; EndsAt: Date; CreatedAt: Date; UpdatedAt: Date; IsCancelled?: boolean; IsTentative?: boolean };

function Escape(Text: string) {
	return Text.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r\n|\r|\n/g, "\\n").replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, "");
}

function Fold(Line: string) {
	const Lines: string[] = [];
	let Current = "";
	let Size = 0;
	for (const Letter of Line) {
		const Bytes = Buffer.byteLength(Letter);
		if (Size + Bytes > 75) {
			Lines.push(Current);
			Current = " ";
			Size = 1;
		}
		Current += Letter;
		Size += Bytes;
	}
	return [...Lines, Current].join("\r\n");
}

function Stamp(Moment: Date) {
	return `${Moment.toISOString().replace(/[-:]/g, "").slice(0, 15)}Z`;
}

export function BuildCalendar(Entries: CalendarEntry[], Name?: string) {
	const Lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Neighborly//Events//EN", "CALSCALE:GREGORIAN", "METHOD:PUBLISH"];
	if (Name) Lines.push(`X-WR-CALNAME:${Escape(Name)}`, "REFRESH-INTERVAL;VALUE=DURATION:PT4H", "X-PUBLISHED-TTL:PT4H");
	for (const Entry of Entries) {
		Lines.push(
			"BEGIN:VEVENT",
			`UID:${Entry.Uid}`,
			`DTSTAMP:${Stamp(Entry.UpdatedAt)}`,
			`LAST-MODIFIED:${Stamp(Entry.UpdatedAt)}`,
			`SEQUENCE:${Math.max(0, Math.floor((Entry.UpdatedAt.getTime() - Entry.CreatedAt.getTime()) / 1000))}`,
			`DTSTART:${Stamp(Entry.StartsAt)}`,
			`DTEND:${Stamp(Entry.EndsAt)}`,
			`SUMMARY:${Escape(Entry.Title)}`,
		);
		if (Entry.Description) Lines.push(`DESCRIPTION:${Escape(Entry.Description)}`);
		if (Entry.Location) Lines.push(`LOCATION:${Escape(Entry.Location)}`);
		if (Entry.Url) Lines.push(`URL:${Entry.Url}`);
		Lines.push(`STATUS:${Entry.IsCancelled ? "CANCELLED" : Entry.IsTentative ? "TENTATIVE" : "CONFIRMED"}`, "END:VEVENT");
	}
	return `${[...Lines, "END:VCALENDAR"].map(Fold).join("\r\n")}\r\n`;
}
