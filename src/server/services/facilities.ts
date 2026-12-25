import "server-only";

import { and, asc, count, eq, gt, inArray, isNull, lt, sql } from "drizzle-orm";
import { z } from "zod";

import { AddDays, FromWall, Today } from "@/lib/zoned";

import { Audit, Track } from "../audit";
import { Db, Tables } from "../db";
import { AppError } from "../errors";
import { Notify } from "../notify";
import { FindMembership, HasRole, RequireGoodStanding, RequireWriter } from "../permissions";
import { GetCommunityPlan, RequireEntitlement } from "../plans";
import { RateLimit } from "../ratelimit";
import type { Viewer } from "../session";
import { RequireUnchanged, type Base } from "../versions";

const Zone = "Europe/Bratislava";
const FacilityInput = z.object({
	Name: z.string().trim().min(2, "Give the space a name.").max(80, "Keep the name under 80 characters."),
	Description: z.string().trim().max(600, "Keep the description under 600 characters."),
	OpenHour: z.number().int().min(0).max(23),
	CloseHour: z.number().int().min(1).max(24),
	SlotMinutes: z.union([z.literal(30), z.literal(60), z.literal(90), z.literal(120), z.literal(180), z.literal(240)]),
	MaxDaysAhead: z.number("Choose between 1 and 180 days.").int("Choose between 1 and 180 days.").min(1, "Choose between 1 and 180 days.").max(180, "Choose between 1 and 180 days."),
	MaxActive: z.number("Choose between 1 and 20 bookings.").int("Choose between 1 and 20 bookings.").min(1, "Choose between 1 and 20 bookings.").max(20, "Choose between 1 and 20 bookings."),
}).refine((Input) => (Input.CloseHour - Input.OpenHour) * 60 >= Input.SlotMinutes, { message: "Closing time must leave room for at least one booking.", path: ["CloseHour"] });
export type FacilityFields = z.input<typeof FacilityInput>;
type FacilityRow = typeof Tables.Facilities.$inferSelect;

function SlotsOf(Facility: FacilityRow, Day: string) {
	const Slots: { StartsAt: Date; EndsAt: Date }[] = [];
	const Moment = (Minutes: number) => FromWall(AddDays(Day, Math.floor(Minutes / 1440)), `${String(Math.floor((Minutes % 1440) / 60)).padStart(2, "0")}:${String(Minutes % 60).padStart(2, "0")}`, Zone);
	for (let Start = Facility.OpenHour * 60; Start + Facility.SlotMinutes <= Facility.CloseHour * 60; Start += Facility.SlotMinutes) {
		const Slot = { StartsAt: Moment(Start), EndsAt: Moment(Start + Facility.SlotMinutes) };
		if (Slot.EndsAt > Slot.StartsAt && Slot.StartsAt >= (Slots.at(-1)?.EndsAt ?? Slot.StartsAt)) Slots.push(Slot);
	}
	return Slots;
}

async function LoadFacility(Actor: Viewer, Id: string) {
	const Missing = new AppError("This space is not available.", "not_found");
	if (!z.uuid().safeParse(Id).success) throw Missing;
	const [Facility] = await Db.select().from(Tables.Facilities).where(and(eq(Tables.Facilities.Id, Id), isNull(Tables.Facilities.ArchivedAt)));
	const Found = Facility ? await FindMembership(Actor.Id, Facility.CommunityId) : null;
	if (!Facility || Found?.Membership.Status !== "active") throw Missing;
	return { Facility, Community: { Id: Found.Community.Id, Name: Found.Community.Name, Slug: Found.Community.Slug }, IsStaff: HasRole(Found.Membership.Role, "admin") };
}

export async function ListFacilities(Actor: Viewer, CommunityIds: string[]) {
	if (CommunityIds.length === 0) return { Facilities: [], Bookings: [], Manageable: [] };
	const IsMine = and(eq(Tables.Memberships.UserId, Actor.Id), eq(Tables.Memberships.Status, "active"));
	const [Facilities, Bookings, Managed] = await Promise.all([
		Db.select({ Id: Tables.Facilities.Id, Name: Tables.Facilities.Name, Description: Tables.Facilities.Description, OpenHour: Tables.Facilities.OpenHour, CloseHour: Tables.Facilities.CloseHour, SlotMinutes: Tables.Facilities.SlotMinutes, CommunityId: Tables.Communities.Id, CommunityName: Tables.Communities.Name })
			.from(Tables.Facilities)
			.innerJoin(Tables.Communities, eq(Tables.Communities.Id, Tables.Facilities.CommunityId))
			.innerJoin(Tables.Memberships, and(eq(Tables.Memberships.CommunityId, Tables.Facilities.CommunityId), IsMine))
			.where(and(inArray(Tables.Facilities.CommunityId, CommunityIds), isNull(Tables.Facilities.ArchivedAt), isNull(Tables.Communities.DeletedAt)))
			.orderBy(asc(Tables.Communities.Name), asc(Tables.Facilities.Name))
			.limit(200),
		ListMyBookings(Actor, CommunityIds),
		Db.select({ Id: Tables.Communities.Id, Name: Tables.Communities.Name, Slug: Tables.Communities.Slug })
			.from(Tables.Memberships)
			.innerJoin(Tables.Communities, eq(Tables.Communities.Id, Tables.Memberships.CommunityId))
			.where(and(IsMine, inArray(Tables.Memberships.Role, ["admin", "owner"]), inArray(Tables.Communities.Id, CommunityIds), isNull(Tables.Communities.DeletedAt))),
	]);
	const Manageable = await Promise.all(Managed.map(async (Community) => ({ ...Community, IsEntitled: (await GetCommunityPlan(Community.Id)).Entitlements.Facilities })));
	return { Facilities, Bookings, Manageable };
}

function ListMyBookings(Actor: Viewer, CommunityIds: string[]) {
	return Db.select({ Id: Tables.FacilityBookings.Id, FacilityId: Tables.Facilities.Id, Name: Tables.Facilities.Name, StartsAt: Tables.FacilityBookings.StartsAt, EndsAt: Tables.FacilityBookings.EndsAt })
		.from(Tables.FacilityBookings)
		.innerJoin(Tables.Facilities, eq(Tables.Facilities.Id, Tables.FacilityBookings.FacilityId))
		.where(and(eq(Tables.FacilityBookings.UserId, Actor.Id), isNull(Tables.FacilityBookings.CancelledAt), gt(Tables.FacilityBookings.EndsAt, new Date()), inArray(Tables.Facilities.CommunityId, CommunityIds)))
		.orderBy(asc(Tables.FacilityBookings.StartsAt))
		.limit(50);
}

export async function CreateFacility(Actor: Viewer, CommunityId: string, Raw: FacilityFields) {
	const Input = FacilityInput.parse(Raw);
	await RequireWriter(Actor, z.uuid("Choose a community.").parse(CommunityId), "admin");
	await RequireEntitlement(CommunityId, "Facilities");
	await RateLimit(`facility-create:${Actor.Id}`, 20, 3600);
	return Db.transaction(async (Connection) => {
		await Connection.execute(sql`select pg_advisory_xact_lock(hashtext(${`facility:${CommunityId}`}))`);
		const Same = Object.entries(Input).map(([Key, Value]) => eq(Tables.Facilities[Key as keyof typeof Input], Value));
		const [Repeat] = await Connection.select({ Id: Tables.Facilities.Id }).from(Tables.Facilities).where(and(eq(Tables.Facilities.CommunityId, CommunityId), ...Same, isNull(Tables.Facilities.ArchivedAt), sql`${Tables.Facilities.CreatedAt} > now() - interval '1 minute'`)).limit(1);
		if (Repeat) return Repeat;
		const [Row] = await Connection.insert(Tables.Facilities).values({ ...Input, CommunityId }).returning({ Id: Tables.Facilities.Id });
		await Audit(Actor.Id, "facility.create", { CommunityId, TargetType: "facility", TargetId: Row!.Id, Data: { Name: Input.Name } }, Connection);
		return Row!;
	});
}

export async function UpdateFacility(Actor: Viewer, Id: string, Raw: FacilityFields, Before?: Base) {
	const Input = FacilityInput.parse(Raw);
	const { Facility } = await LoadFacility(Actor, Id);
	await RequireWriter(Actor, Facility.CommunityId, "admin");
	await RequireEntitlement(Facility.CommunityId, "Facilities");
	return Db.transaction(async (Connection) => {
		const [Current] = await Connection.select({ Name: Tables.Facilities.Name, Description: Tables.Facilities.Description, OpenHour: Tables.Facilities.OpenHour, CloseHour: Tables.Facilities.CloseHour, SlotMinutes: Tables.Facilities.SlotMinutes, MaxDaysAhead: Tables.Facilities.MaxDaysAhead, MaxActive: Tables.Facilities.MaxActive }).from(Tables.Facilities).where(and(eq(Tables.Facilities.Id, Id), isNull(Tables.Facilities.ArchivedAt))).for("update");
		if (!Current) throw new AppError("This space is not available.", "not_found");
		RequireUnchanged(Before, Current);
		await Connection.update(Tables.Facilities).set(Input).where(eq(Tables.Facilities.Id, Id));
		await Audit(Actor.Id, "facility.update", { CommunityId: Facility.CommunityId, TargetType: "facility", TargetId: Id, Data: { Name: Input.Name } }, Connection);
		return Input;
	});
}

export async function ArchiveFacility(Actor: Viewer, Id: string) {
	const { Facility } = await LoadFacility(Actor, Id);
	await RequireWriter(Actor, Facility.CommunityId, "admin");
	await Db.transaction(async (Connection) => {
		const [Closed] = await Connection.update(Tables.Facilities).set({ ArchivedAt: new Date() }).where(and(eq(Tables.Facilities.Id, Id), isNull(Tables.Facilities.ArchivedAt))).returning({ Id: Tables.Facilities.Id });
		if (!Closed) return;
		const Dropped = await Connection.update(Tables.FacilityBookings).set({ CancelledAt: new Date() }).where(and(eq(Tables.FacilityBookings.FacilityId, Id), isNull(Tables.FacilityBookings.CancelledAt), gt(Tables.FacilityBookings.StartsAt, new Date()))).returning({ UserId: Tables.FacilityBookings.UserId });
		await Notify(Dropped.map((Row) => Row.UserId), { Kind: "event", Template: "{title} can no longer be booked. Your booking was cancelled.", Params: { title: Facility.Name }, Href: "/facilities", CommunityId: Facility.CommunityId, Priority: "important" }, Connection);
		await Audit(Actor.Id, "facility.archive", { CommunityId: Facility.CommunityId, TargetType: "facility", TargetId: Id, Data: { Name: Facility.Name, Cancelled: Dropped.length } }, Connection);
	});
}

export async function GetFacilityDay(Actor: Viewer, Id: string, Wanted?: string) {
	const { Facility, Community, IsStaff } = await LoadFacility(Actor, Id);
	const First = Today(Zone);
	const Last = AddDays(First, Facility.MaxDaysAhead);
	const Day = Wanted && z.iso.date().safeParse(Wanted).success && Wanted >= First && Wanted <= Last ? Wanted : First;
	const From = FromWall(First, "00:00", Zone);
	const [Rows, [Mine], { Entitlements }] = await Promise.all([
		Db.select({ Id: Tables.FacilityBookings.Id, UserId: Tables.FacilityBookings.UserId, Name: Tables.user.name, StartsAt: Tables.FacilityBookings.StartsAt, EndsAt: Tables.FacilityBookings.EndsAt })
			.from(Tables.FacilityBookings)
			.innerJoin(Tables.user, eq(Tables.user.id, Tables.FacilityBookings.UserId))
			.where(and(eq(Tables.FacilityBookings.FacilityId, Id), isNull(Tables.FacilityBookings.CancelledAt), gt(Tables.FacilityBookings.EndsAt, From), lt(Tables.FacilityBookings.StartsAt, FromWall(AddDays(Last, 1), "00:00", Zone))))
			.limit(5000),
		Db.select({ Total: count() }).from(Tables.FacilityBookings).where(and(eq(Tables.FacilityBookings.FacilityId, Id), eq(Tables.FacilityBookings.UserId, Actor.Id), isNull(Tables.FacilityBookings.CancelledAt), gt(Tables.FacilityBookings.EndsAt, new Date()))),
		GetCommunityPlan(Facility.CommunityId),
	]);
	const Now = new Date();
	const Overlapping = (Slot: { StartsAt: Date; EndsAt: Date }) => Rows.find((Row) => Row.StartsAt < Slot.EndsAt && Row.EndsAt > Slot.StartsAt);
	const Planned = SlotsOf(Facility, Day);
	const DayStart = FromWall(Day, "00:00", Zone);
	const DayEnd = FromWall(AddDays(Day, 1), "00:00", Zone);
	const Booked = Rows.filter((Row) => Row.StartsAt >= DayStart && Row.StartsAt < DayEnd).map((Row) => ({ StartsAt: Row.StartsAt, EndsAt: Row.EndsAt, State: Row.UserId === Actor.Id ? ("mine" as const) : ("booked" as const), BookingId: (Row.UserId === Actor.Id || IsStaff) && Row.StartsAt > Now ? Row.Id : null, Name: IsStaff ? Row.Name : null }));
	const Free = Planned.filter((Slot) => !Overlapping(Slot)).map((Slot) => ({ ...Slot, State: Slot.StartsAt > Now ? ("free" as const) : ("past" as const), BookingId: null, Name: null }));
	const Slots = [...Booked, ...Free].sort((Before, Next) => Before.StartsAt.getTime() - Next.StartsAt.getTime());
	const Days = Array.from({ length: Facility.MaxDaysAhead + 1 }, (_Unused, Position) => {
		const Candidate = AddDays(First, Position);
		return { Date: Candidate, Free: SlotsOf(Facility, Candidate).filter((Slot) => Slot.StartsAt > Now && !Overlapping(Slot)).length };
	});
	const { ArchivedAt: _Archived, CreatedAt: _Created, ...Visible } = Facility;
	return { Facility: Visible, Community, IsStaff, Day, Days, Slots, MyActive: Mine!.Total, IsEntitled: Entitlements.Facilities };
}

export type FacilityDay = Awaited<ReturnType<typeof GetFacilityDay>>;

export async function BookSlot(Actor: Viewer, Id: string, StartsAt: string) {
	const Moment = new Date(z.iso.datetime("Choose a time from the list.").parse(StartsAt));
	const { Facility: Found } = await LoadFacility(Actor, Id);
	await RequireWriter(Actor, Found.CommunityId);
	if (!(await GetCommunityPlan(Found.CommunityId)).Entitlements.Facilities) throw new AppError("Booking is paused because the community's plan has changed. Ask an administrator.", "upgrade_required");
	await RateLimit(`facility-book:${Actor.Id}`, 30, 3600);
	return Db.transaction(async (Connection) => {
		const [Facility] = await Connection.select().from(Tables.Facilities).where(and(eq(Tables.Facilities.Id, Id), isNull(Tables.Facilities.ArchivedAt))).for("no key update");
		if (!Facility) throw new AppError("This space is not available.", "not_found");
		const Day = Today(Zone);
		const Offered = Array.from({ length: Facility.MaxDaysAhead + 1 }, (_Unused, Position) => AddDays(Day, Position)).find((Candidate) => Moment >= FromWall(Candidate, "00:00", Zone) && Moment < FromWall(AddDays(Candidate, 1), "00:00", Zone));
		const Slot = Offered ? SlotsOf(Facility, Offered).find((Item) => Item.StartsAt.getTime() === Moment.getTime()) : undefined;
		if (!Slot || Slot.StartsAt <= new Date()) throw new AppError("That time cannot be booked. Choose another one.", "conflict");
		const IsActive = and(eq(Tables.FacilityBookings.FacilityId, Id), isNull(Tables.FacilityBookings.CancelledAt));
		const [Clash] = await Connection.select({ Id: Tables.FacilityBookings.Id, UserId: Tables.FacilityBookings.UserId, StartsAt: Tables.FacilityBookings.StartsAt, EndsAt: Tables.FacilityBookings.EndsAt }).from(Tables.FacilityBookings).where(and(IsActive, lt(Tables.FacilityBookings.StartsAt, Slot.EndsAt), gt(Tables.FacilityBookings.EndsAt, Slot.StartsAt))).limit(1);
		if (Clash?.UserId === Actor.Id && Clash.StartsAt.getTime() === Slot.StartsAt.getTime() && Clash.EndsAt.getTime() === Slot.EndsAt.getTime()) return { Id: Clash.Id };
		if (Clash) throw new AppError("Someone has just booked that time. Choose another one.", "conflict");
		const [Mine] = await Connection.select({ Total: count() }).from(Tables.FacilityBookings).where(and(IsActive, eq(Tables.FacilityBookings.UserId, Actor.Id), gt(Tables.FacilityBookings.EndsAt, new Date())));
		if (Mine!.Total >= Facility.MaxActive) throw new AppError("You have reached the limit for this space. Cancel a booking or wait until one is over.", "conflict");
		const [Booking] = await Connection.insert(Tables.FacilityBookings).values({ FacilityId: Id, UserId: Actor.Id, ...Slot }).returning({ Id: Tables.FacilityBookings.Id });
		return Booking!;
	}).then(async (Booking) => {
		await Track("facility_book", Actor, Found.CommunityId, true);
		return Booking;
	});
}

export async function CancelBooking(Actor: Viewer, BookingId: string, Reason = "") {
	const Note = z.string().trim().max(300, "This text is too long. Shorten it a little.").parse(Reason);
	const Missing = new AppError("This booking no longer exists.", "not_found");
	if (!z.uuid().safeParse(BookingId).success) throw Missing;
	const [Row] = await Db.select({ Booking: Tables.FacilityBookings, Facility: Tables.Facilities }).from(Tables.FacilityBookings).innerJoin(Tables.Facilities, eq(Tables.Facilities.Id, Tables.FacilityBookings.FacilityId)).where(eq(Tables.FacilityBookings.Id, BookingId));
	if (!Row) throw Missing;
	const IsMine = Row.Booking.UserId === Actor.Id;
	const Membership = IsMine ? null : (await FindMembership(Actor.Id, Row.Facility.CommunityId))?.Membership;
	if (!IsMine && (Membership?.Status !== "active" || !HasRole(Membership.Role, "admin"))) throw Missing;
	if (!IsMine) RequireGoodStanding(Actor);
	await Db.transaction(async (Connection) => {
		const Dropped = await Connection.update(Tables.FacilityBookings).set({ CancelledAt: new Date() }).where(and(eq(Tables.FacilityBookings.Id, BookingId), isNull(Tables.FacilityBookings.CancelledAt), sql`${Tables.FacilityBookings.StartsAt} > now()`)).returning({ Id: Tables.FacilityBookings.Id });
		if (Dropped.length === 0) throw new AppError("This booking has already started or was cancelled.", "conflict");
		if (IsMine) return;
		const [Person] = await Connection.select({ Language: Tables.Profiles.Language }).from(Tables.Profiles).where(eq(Tables.Profiles.UserId, Row.Booking.UserId));
		const When = new Intl.DateTimeFormat(Person?.Language === "sk" ? "sk-SK" : "en-US", { timeZone: Zone, weekday: "long", day: "numeric", month: "long", hour: "numeric", minute: "2-digit" }).formatRange(Row.Booking.StartsAt, Row.Booking.EndsAt);
		await Notify([Row.Booking.UserId], { Kind: "event", Template: Note ? "An administrator cancelled your booking of {title} ({when}). Reason: {reason}" : "An administrator cancelled your booking of {title} ({when}). Contact them if you have questions.", Params: { title: Row.Facility.Name, when: When, reason: Note }, Href: `/facilities/${Row.Facility.Id}`, CommunityId: Row.Facility.CommunityId, Priority: "important" }, Connection);
		await Audit(Actor.Id, "facility.cancel_booking", { CommunityId: Row.Facility.CommunityId, TargetType: "booking", TargetId: BookingId, Data: { Reason: Note } }, Connection);
	});
}
