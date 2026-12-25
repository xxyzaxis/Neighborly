import "server-only";

import { createHmac, timingSafeEqual } from "node:crypto";

import { and, asc, count, desc, eq, gt, gte, inArray, isNotNull, isNull, lt, or, sql, type SQL } from "drizzle-orm";
import { z } from "zod";

import { BuildCalendar } from "@/features/events/ics";
import { EventCategories } from "@/lib/catalog";
import { ClaimsOfficial } from "@/lib/official";
import { AddDays, AddMonths, DaysBetween, FromWall, IsZone, ToWall } from "@/lib/zoned";

import { Audit, Track } from "../audit";
import { Db, Tables, type Transaction } from "../db";
import { Env } from "../env";
import { AppError } from "../errors";
import { AttachMedia } from "../media";
import { Notify } from "../notify";
import { HasRole, NotBlocked, ReachesEntrance, RequireGoodStanding, RequireMember, RequireWriter } from "../permissions";
import { RateLimit } from "../ratelimit";
import type { Viewer } from "../session";
import { RequireUnchanged, VersionOf, type Base } from "../versions";
import { CreateCompanionPost, UpdateCompanionPost } from "./spine";

const Time = /^([01]\d|2[0-3]):[0-5]\d$/;
const EventInput = z.object({
	CommunityId: z.uuid("Choose a community."),
	Title: z.string().trim().min(3, "Give the event a title of at least 3 characters.").max(120, "Keep the title under 120 characters."),
	Description: z.string().trim().max(5000, "Keep the description under 5,000 characters."),
	Category: z.enum(Object.keys(EventCategories) as [keyof typeof EventCategories], "Choose a category."),
	CoverId: z.uuid().nullable(),
	Date: z.iso.date("Choose a date."),
	StartTime: z.string().regex(Time, "Choose a start time."),
	EndTime: z.string().regex(Time, "Choose an end time."),
	EndDate: z.iso.date("Choose a date.").nullable(),
	TimeZone: z.string().refine(IsZone, "Choose a time zone."),
	Venue: z.string().trim().min(2, "Say where people should meet.").max(160, "Keep the place under 160 characters."),
	Lat: z.number().min(-90).max(90).nullable(),
	Lng: z.number().min(-180).max(180).nullable(),
	Capacity: z.number("Enter a number of places between 1 and 100,000.").int("Enter a number of places between 1 and 100,000.").min(1, "Enter a number of places between 1 and 100,000.").max(100_000, "Enter a number of places between 1 and 100,000.").nullable(),
	AllowMaybe: z.boolean(),
	ShowAttendees: z.boolean(),
	Visibility: z.enum(["community", "public"]),
	Recurrence: z.enum(["none", "weekly", "biweekly", "monthly"]),
	Occurrences: z.number("Choose between 2 and 26 dates.").int("Choose between 2 and 26 dates.").min(2, "Choose between 2 and 26 dates.").max(26, "Choose between 2 and 26 dates."),
	IsOfficial: z.boolean(),
	NeedsVolunteers: z.boolean(),
});
export type EventFields = z.input<typeof EventInput>;
export type EventScope = "one" | "following";
export type Rsvp = "going" | "maybe" | "declined" | "waitlist";
type EventRow = typeof Tables.Events.$inferSelect;

const IsListed = sql`${Tables.Events.RemovedAt} is null
	and not exists (select 1 from posts p where p.event_id = ${Tables.Events.Id} and (p.removed_at is not null or p.deleted_at is not null))
	and (${Tables.Events.SeriesId} is null or not exists (select 1 from posts p join events e on e.id = p.event_id where e.series_id = ${Tables.Events.SeriesId} and (p.removed_at is not null or p.deleted_at is not null)))`;

function NotFound() {
	return new AppError("This event is not available.", "not_found");
}

function Round(Value: number | null) {
	return Value === null ? null : Math.round(Value * 1000) / 1000;
}

function Schedule(Day: string, Input: z.output<typeof EventInput>) {
	const IsOvernight = !Input.EndDate && Input.EndTime < Input.StartTime;
	const LastDay = AddDays(Day, Input.EndDate ? DaysBetween(Input.Date, Input.EndDate) : IsOvernight ? 1 : 0);
	const StartsAt = FromWall(Day, Input.StartTime, Input.TimeZone);
	const EndsAt = FromWall(LastDay, Input.EndTime, Input.TimeZone);
	if (EndsAt <= StartsAt) throw new AppError("The end must be after the start.", "invalid", "EndTime");
	if (EndsAt.getTime() - StartsAt.getTime() > 31 * 86_400_000) throw new AppError("An event can last up to 31 days.", "invalid", "EndDate");
	return { StartsAt, EndsAt };
}

function Shared(Input: z.output<typeof EventInput>) {
	const HasPoint = Input.Lat !== null && Input.Lng !== null;
	return {
		Title: Input.Title,
		Description: Input.Description,
		Category: Input.Category,
		CoverId: Input.CoverId,
		TimeZone: Input.TimeZone,
		Venue: Input.Venue,
		Lat: HasPoint ? Round(Input.Lat) : null,
		Lng: HasPoint ? Round(Input.Lng) : null,
		Capacity: Input.Capacity,
		AllowMaybe: Input.AllowMaybe,
		ShowAttendees: Input.ShowAttendees,
		Visibility: Input.Visibility,
		IsOfficial: Input.IsOfficial,
		NeedsVolunteers: Input.NeedsVolunteers,
	};
}

function CheckRights(Input: { Visibility: string; IsOfficial: boolean }, Current: Awaited<ReturnType<typeof RequireMember>>, Previous?: EventRow) {
	if (HasRole(Current.Membership.Role, "moderator")) return;
	if (Input.IsOfficial && !Previous?.IsOfficial) throw new AppError("Only administrators and moderators can create official events.", "forbidden", "IsOfficial");
	if (Input.Visibility === "public" && Current.Community.Privacy !== "public" && Previous?.Visibility !== "public") throw new AppError("This community is private. Ask an administrator to make the event public.", "forbidden", "Visibility");
}

export async function CreateEvent(Actor: Viewer, Raw: EventFields) {
	const Input = EventInput.parse(Raw);
	const Current = await RequireWriter(Actor, Input.CommunityId);
	CheckRights(Input, Current);
	const Total = Input.Recurrence === "none" ? 1 : Input.Occurrences;
	const Step = (Position: number) => (Input.Recurrence === "monthly" ? AddMonths(Input.Date, Position) : AddDays(Input.Date, Position * (Input.Recurrence === "biweekly" ? 14 : 7)));
	const Times = Array.from({ length: Total }, (_Unused, Position) => Schedule(Step(Position), Input));
	if (Times[0]!.StartsAt <= new Date()) throw new AppError("Choose a start time in the future.", "invalid", "Date");
	if (Times.at(-1)!.StartsAt.getTime() > Date.now() + 1100 * 86_400_000) throw new AppError("Choose a date within the next three years.", "invalid", "Date");
	await RateLimit(`event-create:${Actor.Id}`, 10, 3600);
	const SeriesId = Total > 1 ? crypto.randomUUID() : null;
	const { Id, IsNew } = await Db.transaction(async (Connection) => {
		await Connection.execute(sql`select pg_advisory_xact_lock(hashtext(${`event:${Actor.Id}`}))`);
		const [Repeat] = await Connection.select().from(Tables.Events).where(and(eq(Tables.Events.OrganizerId, Actor.Id), eq(Tables.Events.CommunityId, Input.CommunityId), eq(Tables.Events.Title, Input.Title), eq(Tables.Events.Description, Input.Description), eq(Tables.Events.StartsAt, Times[0]!.StartsAt), isNull(Tables.Events.CancelledAt), isNull(Tables.Events.RemovedAt), sql`${Tables.Events.CreatedAt} > now() - interval '10 minutes'`)).limit(1);
		if (Repeat && VersionOf({ ...Shared(Input), Ends: Times[0]!.EndsAt, Recurrence: Input.Recurrence }) === VersionOf({ ...Shared({ ...Input, ...ToFields(Repeat) }), Ends: Repeat.EndsAt, Recurrence: Repeat.Recurrence })) return { Id: Repeat.Id, IsNew: false };
		if (Input.CoverId) await AttachMedia(Actor, [Input.CoverId], Input.Visibility === "public" ? "public" : "community", Input.Visibility === "public" ? null : Input.CommunityId, Connection);
		const Rows = await Connection.insert(Tables.Events).values(Times.map((Moment) => ({ ...Shared(Input), ...Moment, CommunityId: Input.CommunityId, OrganizerId: Actor.Id, SeriesId, Recurrence: Input.Recurrence }))).returning({ Id: Tables.Events.Id, StartsAt: Tables.Events.StartsAt });
		Rows.sort((First, Second) => First.StartsAt.getTime() - Second.StartsAt.getTime());
		await Connection.insert(Tables.EventAttendees).values(Rows.map((Row) => ({ EventId: Row.Id, UserId: Actor.Id, Status: "going" as const, RemindedAt: new Date() })));
		await CreateCompanionPost(Connection, Actor, { CommunityId: Input.CommunityId, Category: "event", Title: Input.Title, Body: Input.Description, Area: Input.Venue, IsOfficial: Input.IsOfficial, EventId: Rows[0]!.Id });
		if (Input.IsOfficial) await Audit(Actor.Id, "event.create", { CommunityId: Input.CommunityId, TargetType: "event", TargetId: Rows[0]!.Id, Data: { Title: Input.Title } }, Connection);
		return { Id: Rows[0]!.Id, IsNew: true };
	});
	if (IsNew) await Track("event_create", Actor, Input.CommunityId);
	return { Id };
}

async function LoadEvent(Actor: Viewer, Id: string) {
	if (!z.uuid().safeParse(Id).success) throw NotFound();
	const [Row] = await Db.select({ Event: Tables.Events, Community: { Id: Tables.Communities.Id, Name: Tables.Communities.Name, Slug: Tables.Communities.Slug, Privacy: Tables.Communities.Privacy, Lat: Tables.Communities.Lat, Lng: Tables.Communities.Lng }, Role: Tables.Memberships.Role })
		.from(Tables.Events)
		.innerJoin(Tables.Communities, eq(Tables.Communities.Id, Tables.Events.CommunityId))
		.leftJoin(Tables.Memberships, and(eq(Tables.Memberships.CommunityId, Tables.Events.CommunityId), eq(Tables.Memberships.UserId, Actor.Id), eq(Tables.Memberships.Status, "active")))
		.where(and(eq(Tables.Events.Id, Id), isNull(Tables.Communities.DeletedAt), IsListed, or(isNotNull(Tables.Memberships.UserId), IsOwnRecord(Actor)), or(eq(Tables.Events.IsOfficial, true), eq(Tables.Events.OrganizerId, Actor.Id), NotBlocked(Actor.Id, Tables.Events.OrganizerId))));
	if (!Row) throw NotFound();
	const IsMember = Row.Role !== null;
	const IsStaff = Row.Role !== null && HasRole(Row.Role, "moderator");
	const IsOrganizer = Row.Event.OrganizerId === Actor.Id;
	return { ...Row, IsMember, IsStaff, CanManage: IsStaff || (IsMember && IsOrganizer), CanCancel: IsStaff || IsOrganizer };
}

function IsOwnRecord(Actor: Viewer) {
	return or(
		eq(Tables.Events.OrganizerId, Actor.Id),
		sql`(exists (select 1 from event_attendees a where a.event_id = ${Tables.Events.Id} and a.user_id = ${Actor.Id}) and not exists (select 1 from memberships m where m.community_id = ${Tables.Events.CommunityId} and m.user_id = ${Actor.Id} and m.status = 'banned'))`,
	);
}

async function LoadManaged(Actor: Viewer, Id: string) {
	const Found = await LoadEvent(Actor, Id);
	if (!Found.CanManage) throw new AppError("Only the organizer and community staff can do that.", "forbidden");
	RequireGoodStanding(Actor);
	return Found;
}

function InScope(Event: EventRow, Scope: EventScope) {
	return Scope === "following" && Event.SeriesId ? and(eq(Tables.Events.SeriesId, Event.SeriesId), gte(Tables.Events.StartsAt, Event.StartsAt)) : eq(Tables.Events.Id, Event.Id);
}

export async function PromoteWaiting(Connection: Transaction, EventId: string) {
	const [Event] = await Connection.select().from(Tables.Events).where(eq(Tables.Events.Id, EventId)).for("no key update");
	if (!Event || Event.CancelledAt || Event.EndsAt <= new Date()) return;
	const [Taken] = await Connection.select({ Total: count() }).from(Tables.EventAttendees).where(and(eq(Tables.EventAttendees.EventId, EventId), eq(Tables.EventAttendees.Status, "going")));
	const Free = Event.Capacity === null ? 100_000 : Event.Capacity - Taken!.Total;
	if (Free <= 0) return;
	const Promoted = await Connection.execute<{ user_id: string }>(sql`
		update event_attendees set status = 'going', reminded_at = now()
		where event_id = ${EventId} and user_id in (select user_id from event_attendees where event_id = ${EventId} and status = 'waitlist' order by created_at, user_id limit ${Free})
		returning user_id`);
	await Notify(Promoted.rows.map((Row) => Row.user_id), { Kind: "event", Template: "A place opened up at {title}. You are now going.", Params: { title: Event.Title }, Href: `/events/${EventId}`, CommunityId: Event.CommunityId, Priority: "important" }, Connection);
}

async function NotifyAttendees(Connection: Transaction, Actor: Viewer, Events: Pick<EventRow, "Id" | "StartsAt">[], Notice: { Template: string; Title: string; CommunityId: string }) {
	if (Events.length === 0) return;
	const Rows = await Connection.select({ UserId: Tables.EventAttendees.UserId, EventId: Tables.EventAttendees.EventId })
		.from(Tables.EventAttendees)
		.innerJoin(Tables.Events, eq(Tables.Events.Id, Tables.EventAttendees.EventId))
		.where(and(inArray(Tables.EventAttendees.EventId, Events.map((Event) => Event.Id)), inArray(Tables.EventAttendees.Status, ["going", "maybe", "waitlist"])))
		.orderBy(asc(Tables.Events.StartsAt));
	const FirstEvent = new Map<string, string>();
	for (const Row of Rows) if (!FirstEvent.has(Row.UserId)) FirstEvent.set(Row.UserId, Row.EventId);
	for (const Event of Events) await Notify([...FirstEvent].filter(([, EventId]) => EventId === Event.Id).map(([UserId]) => UserId), { Kind: "event", Template: Notice.Template, Params: { title: Notice.Title, name: Actor.Name }, Href: `/events/${Event.Id}`, ActorId: Actor.Id, CommunityId: Notice.CommunityId, Priority: "important" }, Connection);
}

export function ToFields(Event: Pick<EventRow, "CommunityId" | "Title" | "Description" | "Category" | "CoverId" | "StartsAt" | "EndsAt" | "TimeZone" | "Venue" | "Lat" | "Lng" | "Capacity" | "AllowMaybe" | "ShowAttendees" | "Visibility" | "Recurrence" | "IsOfficial" | "NeedsVolunteers">): EventFields {
	const Start = ToWall(Event.StartsAt, Event.TimeZone);
	const End = ToWall(Event.EndsAt, Event.TimeZone);
	const IsShort = Event.EndsAt.getTime() - Event.StartsAt.getTime() < 86_400_000;
	return { CommunityId: Event.CommunityId, Title: Event.Title, Description: Event.Description, Category: (Event.Category in EventCategories ? Event.Category : "gathering") as keyof typeof EventCategories, CoverId: Event.CoverId, Date: Start.Date, StartTime: Start.Time, EndTime: End.Time, EndDate: IsShort ? null : End.Date, TimeZone: Event.TimeZone, Venue: Event.Venue, Lat: Event.Lat, Lng: Event.Lng, Capacity: Event.Capacity, AllowMaybe: Event.AllowMaybe, ShowAttendees: Event.ShowAttendees, Visibility: Event.Visibility, Recurrence: Event.Recurrence, Occurrences: 2, IsOfficial: Event.IsOfficial, NeedsVolunteers: Event.NeedsVolunteers };
}

export async function UpdateEvent(Actor: Viewer, Id: string, Raw: EventFields, Scope: EventScope = "one", Before?: Base) {
	const Input = EventInput.parse(Raw);
	const { Event, CanManage } = await LoadManaged(Actor, Id);
	if (!CanManage) throw NotFound();
	CheckRights(Input, await RequireWriter(Actor, Event.CommunityId), Event);
	await RateLimit(`event-update:${Actor.Id}`, 60, 3600);
	const Shift = DaysBetween(ToWall(Event.StartsAt, Event.TimeZone).Date, Input.Date);
	return Db.transaction(async (Connection) => {
		const Targets = await Connection.select().from(Tables.Events).where(and(InScope(Event, Scope), isNull(Tables.Events.CancelledAt), gt(Tables.Events.EndsAt, new Date()))).orderBy(asc(Tables.Events.StartsAt)).for("no key update");
		if (Targets.length === 0) throw new AppError("This event is over or cancelled and can no longer be changed.", "conflict");
		const Mine = Targets.find((Target) => Target.Id === Id);
		if (Mine) RequireUnchanged(Before, ToFields(Mine));
		if (Input.CoverId && Input.CoverId !== Event.CoverId) await AttachMedia(Actor, [Input.CoverId], Input.Visibility === "public" ? "public" : "community", Input.Visibility === "public" ? null : Event.CommunityId, Connection);
		else if (Input.CoverId && Input.Visibility !== Event.Visibility) {
			const IsUsedPublicly = Input.Visibility === "community" && (await Connection.select({ Id: Tables.Events.Id }).from(Tables.Events).where(and(eq(Tables.Events.CoverId, Input.CoverId), eq(Tables.Events.Visibility, "public"), sql`${Tables.Events.Id} not in ${Targets.map((Target) => Target.Id)}`)).limit(1)).length > 0;
			if (!IsUsedPublicly) await Connection.update(Tables.Media).set(Input.Visibility === "public" ? { Scope: "public", ScopeId: null } : { Scope: "community", ScopeId: Event.CommunityId }).where(eq(Tables.Media.Id, Input.CoverId));
		}
		const Changed: EventRow[] = [];
		for (const Target of Targets) {
			const Moment = Schedule(AddDays(ToWall(Target.StartsAt, Target.TimeZone).Date, Shift), Input);
			const IsMoved = Moment.StartsAt.getTime() !== Target.StartsAt.getTime() || Moment.EndsAt.getTime() !== Target.EndsAt.getTime();
			if (IsMoved && Moment.StartsAt <= new Date()) throw new AppError("Choose a start time in the future.", "invalid", "Date");
			if (Input.Capacity !== null && Input.Capacity !== Target.Capacity) {
				const [Taken] = await Connection.select({ Total: count() }).from(Tables.EventAttendees).where(and(eq(Tables.EventAttendees.EventId, Target.Id), eq(Tables.EventAttendees.Status, "going")));
				if (Taken!.Total > Input.Capacity) throw new AppError("{n} people are already going. The number of places cannot be lower than that.", "conflict", "Capacity", { n: Taken!.Total });
			}
			const Next = Shared(Input);
			await Connection.update(Tables.Events).set({ ...Next, ...Moment, UpdatedAt: new Date() }).where(eq(Tables.Events.Id, Target.Id));
			if (Next.Capacity === null || Next.Capacity > (Target.Capacity ?? Infinity)) await PromoteWaiting(Connection, Target.Id);
			if (IsMoved || Next.Venue !== Target.Venue || Next.Lat !== Target.Lat || Next.Lng !== Target.Lng) Changed.push(Target);
		}
		const Ids = Targets.map((Target) => Target.Id);
		const [Post] = await Connection.select({ EventId: Tables.Posts.EventId }).from(Tables.Posts).where(inArray(Tables.Posts.EventId, Ids));
		if (Post) {
			await UpdateCompanionPost(Connection, { EventId: Post.EventId! }, { Title: Input.Title, Body: Input.Description, Area: Input.Venue });
			await Connection.update(Tables.Posts).set({ IsOfficial: Input.IsOfficial }).where(eq(Tables.Posts.EventId, Post.EventId!));
		}
		if (Changed.length > 0) {
			await NotifyAttendees(Connection, Actor, Changed, { Template: "The time or place of {title} has changed. Check the new details.", Title: Input.Title, CommunityId: Event.CommunityId });
			await Connection.update(Tables.EventAttendees).set({ RemindedAt: new Date() }).where(inArray(Tables.EventAttendees.EventId, Changed.map((Target) => Target.Id)));
		}
		if (Event.OrganizerId !== Actor.Id) await Audit(Actor.Id, "event.update", { CommunityId: Event.CommunityId, TargetType: "event", TargetId: Id, Data: { Title: Input.Title, Occurrences: Ids.length } }, Connection);
		return { Id, Updated: Ids.length };
	});
}

export async function CancelEvent(Actor: Viewer, Id: string, Scope: EventScope = "one") {
	const { Event, CanCancel } = await LoadEvent(Actor, Id);
	if (!CanCancel) throw new AppError("Only the organizer and community staff can do that.", "forbidden");
	RequireGoodStanding(Actor);
	return Db.transaction(async (Connection) => {
		const Cancelled = await Connection.update(Tables.Events).set({ CancelledAt: new Date(), UpdatedAt: new Date() }).where(and(InScope(Event, Scope), isNull(Tables.Events.CancelledAt), gt(Tables.Events.EndsAt, new Date()))).returning({ Id: Tables.Events.Id, StartsAt: Tables.Events.StartsAt });
		if (Cancelled.length === 0) throw new AppError("This event is already over or cancelled.", "conflict");
		Cancelled.sort((First, Second) => First.StartsAt.getTime() - Second.StartsAt.getTime());
		await NotifyAttendees(Connection, Actor, Cancelled, { Template: Cancelled.length > 1 ? "All upcoming dates of {title} have been cancelled." : "{title} has been cancelled.", Title: Event.Title, CommunityId: Event.CommunityId });
		await RollSeriesPosts(Connection);
		if (Event.OrganizerId !== Actor.Id) await Audit(Actor.Id, "event.cancel", { CommunityId: Event.CommunityId, TargetType: "event", TargetId: Id, Data: { Title: Event.Title, Occurrences: Cancelled.length } }, Connection);
		return { Cancelled: Cancelled.length };
	});
}

const IsOrganizerGone = sql<boolean>`(events.organizer_id is null or not exists (select 1 from memberships m where m.community_id = events.community_id and m.user_id = events.organizer_id and m.status = 'active'))`;

export async function TakeOverEvent(Actor: Viewer, Id: string) {
	const { Event, IsStaff } = await LoadManaged(Actor, Id);
	if (!IsStaff) throw new AppError("Only the people who run the community can take over an event.", "forbidden");
	await RequireWriter(Actor, Event.CommunityId, "moderator");
	return Db.transaction(async (Connection) => {
		const Same = Event.OrganizerId ? eq(Tables.Events.OrganizerId, Event.OrganizerId) : isNull(Tables.Events.OrganizerId);
		const Taken = await Connection.update(Tables.Events).set({ OrganizerId: Actor.Id, UpdatedAt: new Date() }).where(and(Event.SeriesId ? eq(Tables.Events.SeriesId, Event.SeriesId) : eq(Tables.Events.Id, Event.Id), Same, IsOrganizerGone, isNull(Tables.Events.CancelledAt), gt(Tables.Events.EndsAt, new Date()))).returning({ Id: Tables.Events.Id, StartsAt: Tables.Events.StartsAt });
		if (Taken.length === 0) throw new AppError("This event already has an organizer, or it is over.", "conflict");
		Taken.sort((First, Second) => First.StartsAt.getTime() - Second.StartsAt.getTime());
		await NotifyAttendees(Connection, Actor, Taken, { Template: "{name} is now the organizer of {title}. Your answer stays.", Title: Event.Title, CommunityId: Event.CommunityId });
		await Audit(Actor.Id, "event.taken_over", { CommunityId: Event.CommunityId, TargetType: "event", TargetId: Id, Data: { Title: Event.Title, Occurrences: Taken.length } }, Connection);
		return { Total: Taken.length };
	});
}

export async function HighlightEvent(Actor: Viewer, Id: string, IsOn: boolean) {
	const { Event, IsStaff } = await LoadManaged(Actor, Id);
	if (!IsStaff) throw new AppError("You do not have permission to do that.", "forbidden");
	await Db.update(Tables.Events).set({ PromotedUntil: IsOn ? Event.EndsAt : null }).where(eq(Tables.Events.Id, Id));
	await Audit(Actor.Id, IsOn ? "event.promote" : "event.unpromote", { CommunityId: Event.CommunityId, TargetType: "event", TargetId: Id });
}

export async function RespondToEvent(Actor: Viewer, Id: string, Status: "going" | "maybe" | "declined") {
	const Wanted = z.enum(["going", "maybe", "declined"]).parse(Status);
	const { Event } = await LoadEvent(Actor, Id);
	if (Wanted !== "declined") await RequireWriter(Actor, Event.CommunityId);
	await RateLimit(`event-rsvp:${Actor.Id}`, 120, 3600);
	const Outcome = await Db.transaction(async (Connection): Promise<Rsvp> => {
		const [Locked] = await Connection.select().from(Tables.Events).where(eq(Tables.Events.Id, Id)).for("no key update");
		if (!Locked || Locked.CancelledAt) throw new AppError("This event has been cancelled.", "conflict");
		if (Locked.EndsAt <= new Date()) throw new AppError("This event is over.", "conflict");
		if (Wanted === "maybe" && !Locked.AllowMaybe) throw new AppError("The organizer needs a clear yes or no for this event.");
		const Mine = and(eq(Tables.EventAttendees.EventId, Id), eq(Tables.EventAttendees.UserId, Actor.Id));
		const [Before] = await Connection.select().from(Tables.EventAttendees).where(Mine);
		if (Before && (Before.Status === Wanted || (Before.Status === "waitlist" && Wanted === "going"))) return Before.Status;
		const [Taken] = await Connection.select({ Total: count() }).from(Tables.EventAttendees).where(and(eq(Tables.EventAttendees.EventId, Id), eq(Tables.EventAttendees.Status, "going")));
		const Next = Wanted === "going" && Locked.Capacity !== null && Taken!.Total >= Locked.Capacity ? ("waitlist" as const) : Wanted;
		const Values = { Status: Next, RemindedAt: new Date(), CheckedInAt: null, CreatedAt: sql`clock_timestamp()` };
		await Connection.insert(Tables.EventAttendees).values({ EventId: Id, UserId: Actor.Id, ...Values }).onConflictDoUpdate({ target: [Tables.EventAttendees.EventId, Tables.EventAttendees.UserId], set: Values });
		if (Before?.Status === "going") await PromoteWaiting(Connection, Id);
		return Next;
	});
	if (Outcome === "going") await Track("event_rsvp", Actor, Event.CommunityId, true);
	return { Status: Outcome };
}

const AllGoing = sql<number>`(select count(*)::int from event_attendees a where a.event_id = ${Tables.Events.Id} and a.status = 'going')`;

const RowFields = (Actor: Viewer) => ({
	Id: Tables.Events.Id,
	SeriesId: Tables.Events.SeriesId,
	Recurrence: Tables.Events.Recurrence,
	Title: Tables.Events.Title,
	Category: Tables.Events.Category,
	StartsAt: Tables.Events.StartsAt,
	EndsAt: Tables.Events.EndsAt,
	TimeZone: Tables.Events.TimeZone,
	Venue: Tables.Events.Venue,
	CoverId: Tables.Events.CoverId,
	IsOfficial: Tables.Events.IsOfficial,
	NeedsVolunteers: Tables.Events.NeedsVolunteers,
	IsClaimingOfficial: sql`case when ${Tables.Events.IsOfficial} then '' else ${Tables.Events.Title} || chr(10) || ${Tables.Events.Description} end`.mapWith((Text: string) => ClaimsOfficial(...Text.split("\n"))),
	IsCancelled: sql<boolean>`${Tables.Events.CancelledAt} is not null`,
	IsPromoted: sql<boolean>`coalesce(${Tables.Events.PromotedUntil} > now(), false)`,
	CommunityId: Tables.Events.CommunityId,
	CommunityName: Tables.Communities.Name,
	MyStatus: Tables.EventAttendees.Status,
	Going: sql<number>`(select count(*)::int from event_attendees a where a.event_id = ${Tables.Events.Id} and a.status = 'going' and ${NotBlocked(Actor.Id, sql`a.user_id`)})`,
	IsFull: sql<boolean>`coalesce(${AllGoing} >= ${Tables.Events.Capacity}, false)`,
	MoreDates: sql<number>`(select count(*)::int from events later where later.series_id = ${Tables.Events.SeriesId} and later.starts_at > ${Tables.Events.StartsAt} and later.cancelled_at is null and later.removed_at is null)`,
});
const IsNextDate = sql`(${Tables.Events.SeriesId} is null or ${Tables.Events.CancelledAt} is not null or ${Tables.Events.StartsAt} = (select min(s.starts_at) from events s where s.series_id = ${Tables.Events.SeriesId} and s.ends_at > now() and s.cancelled_at is null and s.removed_at is null))`;

export type EventFilter = { CommunityIds: string[]; Category?: string; IsMine?: boolean; NeedsVolunteers?: boolean; From?: Date; To?: Date; IsPast?: boolean; After?: string; Limit?: number; IsCollapsed?: boolean };

export async function ListEvents(Actor: Viewer, Filter: EventFilter) {
	const Limit = Math.min(Math.max(Filter.Limit ?? 30, 1), 400);
	if (Filter.CommunityIds.length === 0) return { Events: [], After: null };
	const Conditions: (SQL | undefined)[] = [
		inArray(Tables.Events.CommunityId, Filter.CommunityIds),
		isNull(Tables.Communities.DeletedAt),
		IsListed,
		or(eq(Tables.Events.IsOfficial, true), NotBlocked(Actor.Id, Tables.Events.OrganizerId)),
		or(isNull(Tables.Events.CancelledAt), inArray(Tables.EventAttendees.Status, ["going", "maybe", "waitlist"])),
	];
	if (Filter.Category && Filter.Category in EventCategories) Conditions.push(eq(Tables.Events.Category, Filter.Category));
	if (Filter.NeedsVolunteers) Conditions.push(eq(Tables.Events.NeedsVolunteers, true));
	if (Filter.IsMine) Conditions.push(inArray(Tables.EventAttendees.Status, ["going", "maybe", "waitlist"]));
	if (Filter.IsCollapsed) Conditions.push(IsNextDate);
	if (Filter.From) Conditions.push(gt(Tables.Events.EndsAt, Filter.From));
	if (Filter.To) Conditions.push(lt(Tables.Events.StartsAt, Filter.To));
	if (!Filter.From && !Filter.To) Conditions.push(Filter.IsPast ? lt(Tables.Events.EndsAt, new Date()) : gt(Tables.Events.EndsAt, new Date()));
	const [AfterTime, AfterId] = (Filter.After ?? "").split("_");
	const Cursor = new Date(Number(AfterTime));
	if (AfterId && !Number.isNaN(Cursor.getTime()) && z.uuid().safeParse(AfterId).success) Conditions.push(Filter.IsPast ? sql`(${Tables.Events.StartsAt}, ${Tables.Events.Id}) < (${Cursor.toISOString()}::timestamptz, ${AfterId}::uuid)` : sql`(${Tables.Events.StartsAt}, ${Tables.Events.Id}) > (${Cursor.toISOString()}::timestamptz, ${AfterId}::uuid)`);
	const Way = Filter.IsPast ? desc : asc;
	const Rows = await Db.select(RowFields(Actor))
		.from(Tables.Events)
		.innerJoin(Tables.Communities, eq(Tables.Communities.Id, Tables.Events.CommunityId))
		.innerJoin(Tables.Memberships, and(eq(Tables.Memberships.CommunityId, Tables.Events.CommunityId), eq(Tables.Memberships.UserId, Actor.Id), eq(Tables.Memberships.Status, "active")))
		.leftJoin(Tables.EventAttendees, and(eq(Tables.EventAttendees.EventId, Tables.Events.Id), eq(Tables.EventAttendees.UserId, Actor.Id)))
		.where(and(...Conditions))
		.orderBy(Way(Tables.Events.StartsAt), Way(Tables.Events.Id))
		.limit(Limit + 1);
	const Events = Rows.slice(0, Limit);
	const Last = Events.at(-1);
	return { Events, After: Rows.length > Limit && Last ? `${Last.StartsAt.getTime()}_${Last.Id}` : null };
}

async function ListOutside(Actor: Viewer, Condition: SQL | undefined, Limit: number) {
	return Db.select(RowFields(Actor))
		.from(Tables.Events)
		.innerJoin(Tables.Communities, eq(Tables.Communities.Id, Tables.Events.CommunityId))
		.leftJoin(Tables.EventAttendees, and(eq(Tables.EventAttendees.EventId, Tables.Events.Id), eq(Tables.EventAttendees.UserId, Actor.Id)))
		.where(and(Condition, isNull(Tables.Communities.DeletedAt), IsListed, isNull(Tables.Events.CancelledAt), gt(Tables.Events.EndsAt, new Date()), IsNextDate, sql`not exists (select 1 from memberships m where m.community_id = ${Tables.Events.CommunityId} and m.user_id = ${Actor.Id} and m.status = 'active')`))
		.orderBy(asc(Tables.Events.StartsAt), asc(Tables.Events.Id))
		.limit(Limit);
}

export async function ListNearbyEvents(Actor: Viewer, From: { Lat: number; Lng: number } | null, Limit = 12) {
	const Lat = sql`coalesce(${Tables.Events.Lat}, ${Tables.Communities.Lat})`;
	const Lng = sql`coalesce(${Tables.Events.Lng}, ${Tables.Communities.Lng})`;
	return ListOutside(Actor, and(eq(Tables.Events.Visibility, "public"), or(isNull(Tables.Events.OrganizerId), NotBlocked(Actor.Id, Tables.Events.OrganizerId)), From ? sql`(${Lat} between ${From.Lat - 0.3}::float8 and ${From.Lat + 0.3}::float8 and ${Lng} between ${From.Lng - 0.45}::float8 and ${From.Lng + 0.45}::float8)` : undefined), Math.min(Limit, 50));
}

export async function ListLeftEvents(Actor: Viewer) {
	return ListOutside(Actor, and(IsOwnRecord(Actor), or(eq(Tables.Events.OrganizerId, Actor.Id), inArray(Tables.EventAttendees.Status, ["going", "maybe", "waitlist"]))), 20);
}

export type ListedEvent = Awaited<ReturnType<typeof ListEvents>>["Events"][number];

export async function GetCalendar(Actor: Viewer, Filter: EventFilter & { From: Date; To: Date }) {
	const HasFilter = Boolean(Filter.Category || Filter.IsMine || Filter.NeedsVolunteers);
	const [{ Events }, Notices, Bookings] = await Promise.all([
		ListEvents(Actor, { ...Filter, After: undefined, Limit: 400 }),
		HasFilter || Filter.CommunityIds.length === 0
			? []
			: Db.select({ Id: Tables.Posts.Id, Title: Tables.Posts.Title, Body: sql<string>`left(${Tables.Posts.Body}, 80)`, Date: sql<Date>`((${Tables.Posts.AboutOn} + time '12:00') at time zone 'Europe/Bratislava')`.mapWith(Tables.Posts.ExpiresAt), Priority: Tables.Posts.Priority, CommunityName: Tables.Communities.Name })
					.from(Tables.Posts)
					.innerJoin(Tables.Communities, eq(Tables.Communities.Id, Tables.Posts.CommunityId))
					.innerJoin(Tables.Memberships, and(eq(Tables.Memberships.CommunityId, Tables.Posts.CommunityId), eq(Tables.Memberships.UserId, Actor.Id), eq(Tables.Memberships.Status, "active")))
					.where(and(inArray(Tables.Posts.CommunityId, Filter.CommunityIds), inArray(Tables.Posts.Category, ["announcement", "safety"]), eq(Tables.Posts.IsOfficial, true), isNull(Tables.Communities.DeletedAt), isNull(Tables.Posts.RemovedAt), isNull(Tables.Posts.DeletedAt), sql`${Tables.Posts.PublishAt} <= now()`, or(isNull(Tables.Posts.ExpiresAt), gt(Tables.Posts.ExpiresAt, new Date())), ReachesEntrance(Actor.Id), sql`((${Tables.Posts.AboutOn} + time '12:00') at time zone 'Europe/Bratislava') between ${Filter.From} and ${Filter.To}`))
					.orderBy(asc(Tables.Posts.AboutOn))
					.limit(100),
		Db.select({ Id: Tables.FacilityBookings.Id, FacilityId: Tables.Facilities.Id, Name: Tables.Facilities.Name, StartsAt: Tables.FacilityBookings.StartsAt, EndsAt: Tables.FacilityBookings.EndsAt })
			.from(Tables.FacilityBookings)
			.innerJoin(Tables.Facilities, eq(Tables.Facilities.Id, Tables.FacilityBookings.FacilityId))
			.where(and(eq(Tables.FacilityBookings.UserId, Actor.Id), isNull(Tables.FacilityBookings.CancelledAt), gte(Tables.FacilityBookings.StartsAt, Filter.From), lt(Tables.FacilityBookings.StartsAt, Filter.To), Filter.CommunityIds.length > 0 ? inArray(Tables.Facilities.CommunityId, Filter.CommunityIds) : sql`false`))
			.orderBy(asc(Tables.FacilityBookings.StartsAt))
			.limit(100),
	]);
	return { Events, Notices, Bookings: Filter.Category || Filter.NeedsVolunteers ? [] : Bookings };
}

async function CountAnswers(EventId: string, Reader?: Viewer) {
	const Rows = await Db.select({ Status: Tables.EventAttendees.Status, Total: count() }).from(Tables.EventAttendees).where(and(eq(Tables.EventAttendees.EventId, EventId), Reader && NotBlocked(Reader.Id, Tables.EventAttendees.UserId))).groupBy(Tables.EventAttendees.Status);
	const Of = (Status: Rsvp) => Rows.find((Row) => Row.Status === Status)?.Total ?? 0;
	return { Going: Of("going"), Maybe: Of("maybe"), Waitlist: Of("waitlist") };
}

export async function GetEvent(Actor: Viewer, Id: string) {
	const { Event, Community, IsMember, IsStaff, CanManage, CanCancel } = await LoadEvent(Actor, Id);
	const CanSeeNames = IsMember && (Event.ShowAttendees || CanManage);
	const [[Gone], Counts, Real, [Mine], [Organizer], [SavedRow], [Post], People, Dates] = await Promise.all([
		Db.select({ Is: IsOrganizerGone }).from(Tables.Events).where(eq(Tables.Events.Id, Id)),
		CountAnswers(Id, Actor),
		CountAnswers(Id),
		Db.select({ Status: Tables.EventAttendees.Status, CheckedInAt: Tables.EventAttendees.CheckedInAt, Position: sql<number>`(select count(*)::int from event_attendees a where a.event_id = ${Id} and a.status = 'waitlist' and a.created_at <= ${Tables.EventAttendees}.created_at)` }).from(Tables.EventAttendees).where(and(eq(Tables.EventAttendees.EventId, Id), eq(Tables.EventAttendees.UserId, Actor.Id))),
		Db.select({ Id: Tables.user.id, Name: Tables.user.name, Image: Tables.user.image }).from(Tables.user).where(eq(Tables.user.id, Event.OrganizerId ?? "")),
		Db.select({ Id: Tables.SavedItems.Id }).from(Tables.SavedItems).where(and(eq(Tables.SavedItems.UserId, Actor.Id), eq(Tables.SavedItems.EventId, Id))),
		Db.select({ Id: Tables.Posts.Id }).from(Tables.Posts).innerJoin(Tables.Events, eq(Tables.Events.Id, Tables.Posts.EventId)).where(Event.SeriesId ? eq(Tables.Events.SeriesId, Event.SeriesId) : eq(Tables.Events.Id, Id)).limit(1),
		CanSeeNames ? ListPeople(Actor, Id, "going", 0, 8) : [],
		Event.SeriesId ? Db.select({ Id: Tables.Events.Id, StartsAt: Tables.Events.StartsAt, TimeZone: Tables.Events.TimeZone }).from(Tables.Events).where(and(eq(Tables.Events.SeriesId, Event.SeriesId), isNull(Tables.Events.CancelledAt), isNull(Tables.Events.RemovedAt), gt(Tables.Events.EndsAt, new Date()), sql`${Tables.Events.Id} <> ${Id}`)).orderBy(asc(Tables.Events.StartsAt)).limit(6) : [],
	]);
	const { OrganizerId: _Organizer, RemovedAt: _Removed, CreatedAt: _Created, ...Visible } = Event;
	return { ...Visible, IsPromoted: Boolean(Event.PromotedUntil && Event.PromotedUntil > new Date()), Community, Organizer: Organizer ?? null, IsOrganizerGone: Gone!.Is, Counts, MyStatus: Mine?.Status ?? null, MyPosition: Mine?.Status === "waitlist" ? Mine.Position : null, IsSaved: Boolean(SavedRow), PostId: IsMember ? (Post?.Id ?? null) : null, Left: Event.Capacity === null ? null : Math.max(0, Event.Capacity - Real.Going), IsMember, CanCancel, People, CanSeeNames, Dates, IsStaff, CanManage };
}

export type EventDetail = Awaited<ReturnType<typeof GetEvent>>;

function ListPeople(Actor: Viewer, EventId: string, Status: Rsvp, Offset: number, Limit: number) {
	return Db.select({ Id: Tables.user.id, Name: Tables.user.name, Image: Tables.user.image, IsIn: sql<boolean>`${Tables.EventAttendees.CheckedInAt} is not null` })
		.from(Tables.EventAttendees)
		.innerJoin(Tables.user, eq(Tables.user.id, Tables.EventAttendees.UserId))
		.where(and(eq(Tables.EventAttendees.EventId, EventId), eq(Tables.EventAttendees.Status, Status), NotBlocked(Actor.Id, Tables.user.id)))
		.orderBy(asc(Tables.EventAttendees.CreatedAt), asc(Tables.user.id))
		.offset(Offset)
		.limit(Limit);
}

export async function ListAttendees(Actor: Viewer, EventId: string, Status: Rsvp, Offset = 0) {
	const { Event, IsMember, CanManage } = await LoadEvent(Actor, EventId);
	if (!IsMember) throw NotFound();
	const Wanted = z.enum(["going", "maybe", "waitlist", "declined"]).parse(Status);
	if (!CanManage && (!Event.ShowAttendees || (Wanted !== "going" && Wanted !== "maybe"))) throw new AppError("The organizer keeps the attendee list private.", "forbidden");
	const Rows = await ListPeople(Actor, EventId, Wanted, Math.max(0, Math.floor(Offset) || 0), 101);
	return { People: Rows.slice(0, 100).map(({ IsIn, ...Person }) => (CanManage ? { ...Person, IsIn } : { ...Person, IsIn: false })), HasMore: Rows.length > 100 };
}

export async function GetManagedEvent(Actor: Viewer, Id: string) {
	const { Event, Community, IsStaff } = await LoadManaged(Actor, Id);
	const [Counts, [Present]] = await Promise.all([CountAnswers(Id), Db.select({ Total: count() }).from(Tables.EventAttendees).where(and(eq(Tables.EventAttendees.EventId, Id), isNotNull(Tables.EventAttendees.CheckedInAt)))]);
	const { OrganizerId: _Organizer, RemovedAt: _Removed, ...Visible } = Event;
	return { ...Visible, Community, Counts, CheckedIn: Present!.Total, IsStaff, CanCheckIn: IsCheckInOpen(Event) };
}

function IsCheckInOpen(Event: Pick<EventRow, "StartsAt" | "CancelledAt">) {
	return !Event.CancelledAt && Event.StartsAt.getTime() - 3 * 3_600_000 <= Date.now();
}

export async function CheckIn(Actor: Viewer, EventId: string, UserId: string, IsIn: boolean) {
	const { Event } = await LoadManaged(Actor, EventId);
	if (!IsCheckInOpen(Event)) throw new AppError("Check-in opens three hours before the start.", "conflict");
	const Rows = await Db.update(Tables.EventAttendees).set({ CheckedInAt: IsIn ? new Date() : null }).where(and(eq(Tables.EventAttendees.EventId, EventId), eq(Tables.EventAttendees.UserId, UserId), inArray(Tables.EventAttendees.Status, ["going", "maybe"]))).returning({ Id: Tables.EventAttendees.UserId });
	if (Rows.length === 0) throw new AppError("This person is no longer on the list.", "not_found");
}

export async function MessageAttendees(Actor: Viewer, EventId: string, Raw: { Text: string; IsEveryone: boolean }) {
	const Input = z.object({ Text: z.string().trim().min(3, "Write a short message first.").max(500, "Keep the message under 500 characters."), IsEveryone: z.boolean() }).parse(Raw);
	const { Event } = await LoadManaged(Actor, EventId);
	await RequireWriter(Actor, Event.CommunityId);
	const Key = VersionOf(Input);
	return Db.transaction(async (Connection) => {
		await Connection.execute(sql`select pg_advisory_xact_lock(hashtext(${`event-message:${EventId}`}))`);
		const [Repeat] = await Connection.select({ Data: Tables.AuditLogs.Data }).from(Tables.AuditLogs).where(and(eq(Tables.AuditLogs.Action, "event.message"), eq(Tables.AuditLogs.ActorId, Actor.Id), eq(Tables.AuditLogs.TargetId, EventId), sql`${Tables.AuditLogs.Data} ->> 'Key' = ${Key}`, sql`${Tables.AuditLogs.CreatedAt} > now() - interval '10 minutes'`)).limit(1);
		if (Repeat) return { Sent: Number(Repeat.Data.Recipients) };
		await RateLimit(`event-message:${EventId}`, 5, 86_400);
		const Rows = await Connection.select({ Id: Tables.EventAttendees.UserId }).from(Tables.EventAttendees).where(and(eq(Tables.EventAttendees.EventId, EventId), inArray(Tables.EventAttendees.Status, Input.IsEveryone ? ["going", "maybe", "waitlist"] : ["going"])));
		const Recipients = Rows.map((Row) => Row.Id).filter((Id) => Id !== Actor.Id);
		if (Recipients.length === 0) throw new AppError("Nobody has answered yet, so there is no one to notify.", "conflict");
		await Notify(Recipients, { Kind: "event", Template: "{name} about {title}: {message}", Params: { name: Actor.Name, title: Event.Title, message: Input.Text }, Href: `/events/${EventId}`, ActorId: Actor.Id, CommunityId: Event.CommunityId, Priority: "important" }, Connection);
		await Audit(Actor.Id, "event.message", { CommunityId: Event.CommunityId, TargetType: "event", TargetId: EventId, Data: { Title: Event.Title, Recipients: Recipients.length, Key } }, Connection);
		return { Sent: Recipients.length };
	});
}

function InvitedAlready(EventId: string, UserColumn: unknown) {
	return sql`exists (select 1 from notifications n where n.user_id = ${UserColumn} and n.group_key = ${`event:${EventId}:invite`})`;
}

export async function SearchInvitees(Actor: Viewer, EventId: string, Query: string) {
	const { Event, IsMember } = await LoadEvent(Actor, EventId);
	if (!IsMember) throw NotFound();
	const Term = `%${String(Query).trim().slice(0, 60).replace(/[\\%_]/g, "\\$&")}%`;
	return Db.select({ Id: Tables.user.id, Name: Tables.user.name, Image: Tables.user.image, IsInvited: sql<boolean>`${InvitedAlready(EventId, Tables.user.id)}` })
		.from(Tables.Memberships)
		.innerJoin(Tables.user, eq(Tables.user.id, Tables.Memberships.UserId))
		.where(and(eq(Tables.Memberships.CommunityId, Event.CommunityId), eq(Tables.Memberships.Status, "active"), sql`${Tables.user.id} <> ${Actor.Id}`, sql`unaccent(${Tables.user.name}) ilike unaccent(${Term})`, NotBlocked(Actor.Id, Tables.user.id), sql`not exists (select 1 from event_attendees a where a.event_id = ${EventId} and a.user_id = ${Tables.user.id})`))
		.orderBy(asc(Tables.user.name))
		.limit(30);
}

export async function InviteNeighbors(Actor: Viewer, EventId: string, UserIds: string[]) {
	const Wanted = z.array(z.string().max(100)).min(1, "Choose at least one neighbor.").max(20, "Invite up to 20 neighbors at a time.").parse(UserIds);
	const { Event } = await LoadEvent(Actor, EventId);
	await RequireWriter(Actor, Event.CommunityId);
	if (Event.CancelledAt || Event.EndsAt <= new Date()) throw new AppError("This event is over or cancelled.", "conflict");
	await RateLimit(`event-invite:${Actor.Id}`, 10, 3600);
	const Rows = await Db.select({ Id: Tables.Memberships.UserId })
		.from(Tables.Memberships)
		.where(and(eq(Tables.Memberships.CommunityId, Event.CommunityId), eq(Tables.Memberships.Status, "active"), inArray(Tables.Memberships.UserId, Wanted), NotBlocked(Actor.Id, Tables.Memberships.UserId), sql`not exists (select 1 from event_attendees a where a.event_id = ${EventId} and a.user_id = ${Tables.Memberships.UserId})`, sql`not ${InvitedAlready(EventId, Tables.Memberships.UserId)}`));
	const Recipients = Rows.map((Row) => Row.Id).filter((Id) => Id !== Actor.Id);
	await Notify(Recipients, { Kind: "invitation", Template: "{name} invited you to {title}", Params: { name: Actor.Name, title: Event.Title }, Href: `/events/${EventId}`, ActorId: Actor.Id, CommunityId: Event.CommunityId, GroupKey: `event:${EventId}:invite` });
	return { Invited: Recipients.length };
}

export async function GetPublicEvent(Id: string) {
	if (!z.uuid().safeParse(Id).success) return null;
	const [Row] = await Db.select({ Id: Tables.Events.Id, Title: Tables.Events.Title, Description: Tables.Events.Description, Category: Tables.Events.Category, CoverId: Tables.Events.CoverId, StartsAt: Tables.Events.StartsAt, EndsAt: Tables.Events.EndsAt, TimeZone: Tables.Events.TimeZone, Venue: Tables.Events.Venue, Lat: Tables.Events.Lat, Lng: Tables.Events.Lng, Capacity: Tables.Events.Capacity, IsOfficial: Tables.Events.IsOfficial, NeedsVolunteers: Tables.Events.NeedsVolunteers, CancelledAt: Tables.Events.CancelledAt, CreatedAt: Tables.Events.CreatedAt, UpdatedAt: Tables.Events.UpdatedAt, CommunityId: Tables.Communities.Id, CommunityName: Tables.Communities.Name, CommunitySlug: Tables.Communities.Slug, CommunityPrivacy: Tables.Communities.Privacy, CommunityKind: Tables.Communities.Kind, Going: AllGoing })
		.from(Tables.Events)
		.innerJoin(Tables.Communities, eq(Tables.Communities.Id, Tables.Events.CommunityId))
		.where(and(eq(Tables.Events.Id, Id), eq(Tables.Events.Visibility, "public"), isNull(Tables.Communities.DeletedAt), IsListed));
	return Row ?? null;
}

function EventEntry(Event: Pick<EventRow, "Id" | "Title" | "Description" | "Venue" | "StartsAt" | "EndsAt" | "CreatedAt" | "UpdatedAt" | "CancelledAt">, IsPublic: boolean, IsTentative = false) {
	return { Uid: `event-${Event.Id}@neighborly`, Title: Event.Title, Description: Event.Description, Location: Event.Venue, Url: `${Env.APP_URL}/${IsPublic ? "e" : "events"}/${Event.Id}`, StartsAt: Event.StartsAt, EndsAt: Event.EndsAt, CreatedAt: Event.CreatedAt, UpdatedAt: Event.UpdatedAt, IsCancelled: Event.CancelledAt !== null, IsTentative };
}

export async function ExportEvent(Actor: Viewer | null, Id: string) {
	const Public = await GetPublicEvent(Id);
	if (Public) return BuildCalendar([EventEntry(Public, true)]);
	if (!Actor) throw NotFound();
	return BuildCalendar([EventEntry((await LoadEvent(Actor, Id)).Event, false)]);
}

function SignFeed(Id: string) {
	return createHmac("sha256", Env.AUTH_SECRET).update(`calendar-feed:${Id}`).digest("base64url");
}

function FeedUrl(Id: string) {
	return `${Env.APP_URL}/api/calendar/feed/${Id}.${SignFeed(Id)}.ics`;
}

export async function GetFeedUrl(Actor: Viewer) {
	const [Row] = await Db.select().from(Tables.CalendarFeeds).where(eq(Tables.CalendarFeeds.UserId, Actor.Id));
	return Row ? FeedUrl(Row.Id) : null;
}

export async function RenewFeed(Actor: Viewer) {
	await RateLimit(`calendar-feed:${Actor.Id}`, 20, 3600);
	const Id = crypto.randomUUID();
	await Db.insert(Tables.CalendarFeeds).values({ Id, UserId: Actor.Id }).onConflictDoUpdate({ target: Tables.CalendarFeeds.UserId, set: { Id, CreatedAt: new Date() } });
	return FeedUrl(Id);
}

export async function RevokeFeed(Actor: Viewer) {
	await Db.delete(Tables.CalendarFeeds).where(eq(Tables.CalendarFeeds.UserId, Actor.Id));
}

export async function ReadFeed(Token: string) {
	const [Id = "", Signature = ""] = Token.split(".");
	if (!z.uuid().safeParse(Id).success) return null;
	const Given = Buffer.from(Signature);
	const Expected = Buffer.from(SignFeed(Id));
	if (Given.length !== Expected.length || !timingSafeEqual(Given, Expected)) return null;
	const [Feed] = await Db.select().from(Tables.CalendarFeeds).where(eq(Tables.CalendarFeeds.Id, Id));
	if (!Feed) return null;
	await RateLimit(`calendar-read:${Id}`, 120, 3600);
	const Since = new Date(Date.now() - 30 * 86_400_000);
	const IsMember = (CommunityColumn: unknown) => sql`exists (select 1 from memberships m join communities c on c.id = m.community_id where m.user_id = ${Feed.UserId} and m.community_id = ${CommunityColumn} and m.status = 'active' and c.deleted_at is null)`;
	const [Events, Bookings] = await Promise.all([
		Db.select({ Event: Tables.Events, Status: Tables.EventAttendees.Status })
			.from(Tables.EventAttendees)
			.innerJoin(Tables.Events, eq(Tables.Events.Id, Tables.EventAttendees.EventId))
			.where(and(eq(Tables.EventAttendees.UserId, Feed.UserId), inArray(Tables.EventAttendees.Status, ["going", "maybe"]), gt(Tables.Events.EndsAt, Since), IsListed, IsMember(Tables.Events.CommunityId)))
			.orderBy(asc(Tables.Events.StartsAt))
			.limit(500),
		Db.select({ Booking: Tables.FacilityBookings, Name: Tables.Facilities.Name, Community: Tables.Communities.Name })
			.from(Tables.FacilityBookings)
			.innerJoin(Tables.Facilities, eq(Tables.Facilities.Id, Tables.FacilityBookings.FacilityId))
			.innerJoin(Tables.Communities, eq(Tables.Communities.Id, Tables.Facilities.CommunityId))
			.where(and(eq(Tables.FacilityBookings.UserId, Feed.UserId), isNull(Tables.FacilityBookings.CancelledAt), gt(Tables.FacilityBookings.EndsAt, Since), IsMember(Tables.Facilities.CommunityId)))
			.limit(200),
	]);
	return BuildCalendar([...Events.map((Row) => EventEntry(Row.Event, false, Row.Status === "maybe")), ...Bookings.map((Row) => ({ Uid: `booking-${Row.Booking.Id}@neighborly`, Title: Row.Name, Location: Row.Community, Url: `${Env.APP_URL}/facilities/${Row.Booking.FacilityId}`, StartsAt: Row.Booking.StartsAt, EndsAt: Row.Booking.EndsAt, CreatedAt: Row.Booking.CreatedAt, UpdatedAt: Row.Booking.CreatedAt }))], "Neighborly");
}

async function RollSeriesPosts(Connection: Transaction) {
	const Rolled = await Connection.execute(sql`
		update posts p set event_id = n.id, title = n.title, body = n.description, area = n.venue
		from events e, lateral (select x.id, x.title, x.description, x.venue from events x where x.series_id = e.series_id and x.cancelled_at is null and x.removed_at is null and x.ends_at > now() order by x.starts_at limit 1) n
		where p.event_id = e.id and e.series_id is not null and (e.ends_at <= now() or e.cancelled_at is not null)`);
	return Rolled.rowCount ?? 0;
}

async function ReleaseFormerMembers(Connection: Transaction) {
	const Released = await Connection.execute<{ event_id: string; status: Rsvp }>(sql`
		delete from event_attendees a using events e
		where a.event_id = e.id and e.starts_at > now() and not exists (select 1 from memberships m where m.community_id = e.community_id and m.user_id = a.user_id and m.status = 'active')
		returning a.event_id, a.status`);
	for (const EventId of new Set(Released.rows.filter((Row) => Row.status === "going").map((Row) => Row.event_id))) await PromoteWaiting(Connection, EventId);
	return Released.rowCount ?? 0;
}

export async function RemindAttendees() {
	return Db.transaction(async (Connection) => {
		const Released = await ReleaseFormerMembers(Connection);
		const Rolled = await RollSeriesPosts(Connection);
		const Due = await Connection.execute<{ user_id: string; id: string; title: string; community_id: string; time_zone: string; starts_at: string; is_soon: boolean }>(sql`
			update event_attendees a set reminded_at = now() from events e
			where a.event_id = e.id and a.status in ('going', 'maybe') and e.cancelled_at is null and e.removed_at is null
				and e.starts_at > now() and e.starts_at <= now() + interval '24 hours'
				and (a.reminded_at is null or a.reminded_at < e.starts_at - interval '24 hours' or (now() >= e.starts_at - interval '2 hours' and a.reminded_at < e.starts_at - interval '2 hours'))
				and not exists (select 1 from posts p join events x on x.id = p.event_id where (x.id = e.id or x.series_id = e.series_id) and (p.removed_at is not null or p.deleted_at is not null))
			returning a.user_id, e.id, e.title, e.community_id, e.time_zone, e.starts_at::text, now() >= e.starts_at - interval '2 hours' as is_soon`);
		for (const Id of new Set(Due.rows.map((Row) => Row.id))) {
			const People = Due.rows.filter((Row) => Row.id === Id);
			const Event = People[0]!;
			const IsToday = ToWall(new Date(Event.starts_at), Event.time_zone).Date === ToWall(new Date(), Event.time_zone).Date;
			await Notify(People.map((Row) => Row.user_id), { Kind: "event", Template: Event.is_soon ? "Starting soon: {title}" : IsToday ? "Today: {title}" : "Tomorrow: {title}", Params: { title: Event.title }, Href: `/events/${Id}`, CommunityId: Event.community_id }, Connection);
		}
		return Released + Rolled + (Due.rowCount ?? 0);
	});
}

export async function ListEventHosts(Actor: Viewer) {
	const Rows = await Db.select({ Id: Tables.Communities.Id, Name: Tables.Communities.Name, Privacy: Tables.Communities.Privacy, Lat: Tables.Communities.Lat, Lng: Tables.Communities.Lng, Role: Tables.Memberships.Role })
		.from(Tables.Memberships)
		.innerJoin(Tables.Communities, eq(Tables.Communities.Id, Tables.Memberships.CommunityId))
		.where(and(eq(Tables.Memberships.UserId, Actor.Id), eq(Tables.Memberships.Status, "active"), isNull(Tables.Communities.DeletedAt)))
		.orderBy(asc(Tables.Communities.Name));
	return Rows.map(({ Role, Privacy, ...Row }) => ({ ...Row, IsStaff: HasRole(Role, "moderator"), CanBePublic: Privacy === "public" || HasRole(Role, "moderator") }));
}

export type EventHost = Awaited<ReturnType<typeof ListEventHosts>>[number];
