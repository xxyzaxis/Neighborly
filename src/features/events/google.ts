export function GoogleCalendarUrl(Event: { Title: string; Venue: string; StartsAt: Date; EndsAt: Date }, Link: string) {
	const Stamp = (Moment: Date) => `${Moment.toISOString().replace(/[-:]/g, "").slice(0, 15)}Z`;
	return `https://calendar.google.com/calendar/render?${new URLSearchParams({ action: "TEMPLATE", text: Event.Title, dates: `${Stamp(Event.StartsAt)}/${Stamp(Event.EndsAt)}`, location: Event.Venue, details: Link })}`;
}
