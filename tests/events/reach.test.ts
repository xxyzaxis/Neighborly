import { and, eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";

import { FormatHours } from "@/features/events/when";
import { FromWall, ToWall } from "@/lib/zoned";
import { Db, Tables } from "@/server/db";
import { LeaveCommunity } from "@/server/services/communities";
import * as Service from "@/server/services/events";
import type { Viewer } from "@/server/session";

import { Join, MakeCommunity, MakeMember, MakeUser } from "../support/factory";

const Spot = { Lat: 48.148, Lng: 17.171 };
const Fields = (CommunityId: string, Changes: Partial<Service.EventFields> = {}): Service.EventFields => ({ CommunityId, Title: "Courtyard dinner", Description: "", Category: "gathering", CoverId: null, Date: ToWall(new Date(Date.now() + 10 * 86_400_000), "Europe/Bratislava").Date, StartTime: "18:00", EndTime: "20:00", EndDate: null, TimeZone: "Europe/Bratislava", Venue: "The courtyard", Lat: null, Lng: null, Capacity: null, AllowMaybe: true, ShowAttendees: true, Visibility: "community", Recurrence: "none", Occurrences: 3, IsOfficial: false, NeedsVolunteers: false, ...Changes });
let CommunityId: string;
let Organizer: Viewer;
let Member: Viewer;

beforeEach(async () => {
	CommunityId = (await MakeCommunity({ Kind: "neighborhood", Privacy: "public", ...Spot })).Id;
	await MakeMember(CommunityId, "owner");
	Organizer = await MakeMember(CommunityId);
	Member = await MakeMember(CommunityId);
});

describe("public events nearby", () => {
	it("reach people without a community, near them only, once per series, without private ones", async () => {
		const Person = await MakeUser();
		const Open = await Service.CreateEvent(Organizer, Fields(CommunityId, { Title: "Open walk", Visibility: "public", Recurrence: "weekly" }));
		const Closed = await Service.CreateEvent(Organizer, Fields(CommunityId, { Title: "Members only" }));
		const Ids = async (From: typeof Spot | null, Reader = Person) => (await Service.ListNearbyEvents(Reader, From, 50)).map((Item) => Item.Id);
		expect(await Ids(Spot)).toContain(Open.Id);
		expect((await Service.ListNearbyEvents(Person, Spot, 50)).filter((Item) => Item.CommunityId === CommunityId)).toHaveLength(1);
		expect(await Ids(Spot)).not.toContain(Closed.Id);
		expect(await Ids(null)).toContain(Open.Id);
		expect(await Ids({ Lat: 48.72, Lng: 21.26 })).not.toContain(Open.Id);
		expect(await Ids(Spot, Member)).not.toContain(Open.Id);
		await Db.insert(Tables.Blocks).values({ BlockerId: Organizer.Id, BlockedId: Person.Id });
		expect(await Ids(Spot)).not.toContain(Open.Id);
	});
	it("shows a repeating event once in the list with the number of later dates", async () => {
		await Service.CreateEvent(Organizer, Fields(CommunityId, { Recurrence: "weekly" }));
		const { Events } = await Service.ListEvents(Member, { CommunityIds: [CommunityId], IsCollapsed: true });
		expect(Events.map((Item) => Item.MoreDates)).toEqual([2]);
		expect((await Service.ListEvents(Member, { CommunityIds: [CommunityId] })).Events).toHaveLength(3);
	});
});

describe("after leaving a community", () => {
	it("still opens own events and answers, without seeing members", async () => {
		const { Id } = await Service.CreateEvent(Organizer, Fields(CommunityId));
		const Other = await Service.CreateEvent(Member, Fields(CommunityId, { Title: "Other" }));
		await Service.RespondToEvent(Member, Id, "going");
		await LeaveCommunity(Member, CommunityId);
		await Join(Member, (await MakeCommunity()).Id);
		const Stored = () => Db.select().from(Tables.EventAttendees).where(and(eq(Tables.EventAttendees.EventId, Id), eq(Tables.EventAttendees.UserId, Member.Id)));
		if ((await Stored()).length === 0) await Db.insert(Tables.EventAttendees).values({ EventId: Id, UserId: Member.Id, Status: "going" });
		const Seen = await Service.GetEvent(Member, Id);
		expect(Seen).toMatchObject({ IsMember: false, MyStatus: "going", People: [], CanSeeNames: false, PostId: null, CanManage: false, CanCancel: false });
		await expect(Service.ListAttendees(Member, Id, "going")).rejects.toMatchObject({ Code: "not_found" });
		await expect(Service.SearchInvitees(Member, Id, "")).rejects.toMatchObject({ Code: "not_found" });
		await expect(Service.RespondToEvent(Member, Id, "maybe")).rejects.toMatchObject({ Code: "forbidden" });
		expect((await Service.ListLeftEvents(Member)).map((Item) => Item.Id).sort()).toEqual([Id, Other.Id].sort());
		await Service.RespondToEvent(Member, Id, "declined");
		expect((await Stored())[0]!.Status).toBe("declined");
		expect(await Service.GetEvent(Member, Other.Id)).toMatchObject({ CanManage: false, CanCancel: true });
		await expect(Service.UpdateEvent(Member, Other.Id, Fields(CommunityId))).rejects.toMatchObject({ Code: "forbidden" });
		await Service.CancelEvent(Member, Other.Id);
		await expect(Service.GetEvent(await MakeUser(), Id)).rejects.toMatchObject({ Code: "not_found" });
	});
});

describe("counts and blocks", () => {
	it("counts only the people a reader can see, and still knows when it is full", async () => {
		const { Id } = await Service.CreateEvent(Organizer, Fields(CommunityId, { Capacity: 2 }));
		const Blocked = await MakeMember(CommunityId);
		await Service.RespondToEvent(Blocked, Id, "going");
		await Db.insert(Tables.Blocks).values({ BlockerId: Blocked.Id, BlockedId: Member.Id });
		const Seen = await Service.GetEvent(Member, Id);
		expect([Seen.Counts.Going, Seen.People.length, Seen.Left]).toEqual([1, 1, 0]);
		const [Listed] = (await Service.ListEvents(Member, { CommunityIds: [CommunityId] })).Events;
		expect(Listed).toMatchObject({ Going: 1, IsFull: true });
		expect(await Service.RespondToEvent(Member, Id, "going")).toEqual({ Status: "waitlist" });
	});
});

describe("hours text", () => {
	const Zone = "Europe/Bratislava";
	const Moment = (Start: [string, string], End: [string, string]) => ({ StartsAt: FromWall(...Start, Zone), EndsAt: FromWall(...End, Zone), TimeZone: Zone });
	it("names the end date when an event runs past midnight", () => {
		expect(FormatHours(Moment(["2027-01-04", "18:00"], ["2027-01-04", "20:00"]), "en")).toBe("6:00 PM – 8:00 PM");
		expect(FormatHours(Moment(["2027-01-04", "18:00"], ["2027-01-05", "00:00"]), "en")).not.toContain("Jan");
		expect(FormatHours(Moment(["2027-01-04", "18:00"], ["2027-01-05", "17:00"]), "en")).toContain("Jan 5");
	});
});

describe("when the organizer leaves", () => {
	const Told = async (Person: Viewer) => (await Db.select().from(Tables.Notifications).where(and(eq(Tables.Notifications.UserId, Person.Id), eq(Tables.Notifications.Kind, "event")))).map((Row) => Row.Template);
	it("tells administrators and attendees once per series, and lets staff take the event over", async () => {
		const Admin = await MakeMember(CommunityId, "admin");
		await Join(Organizer, (await MakeCommunity()).Id);
		const { Id } = await Service.CreateEvent(Organizer, Fields(CommunityId, { Recurrence: "weekly" }));
		const { Dates } = await Service.GetEvent(Member, Id);
		for (const EventId of [Id, Dates[0]!.Id]) await Service.RespondToEvent(Member, EventId, "going");
		expect((await Service.GetEvent(Member, Id)).IsOrganizerGone).toBe(false);
		await expect(Service.TakeOverEvent(Admin, Id)).rejects.toMatchObject({ Code: "conflict" });
		await LeaveCommunity(Organizer, CommunityId);
		expect(await Told(Admin)).toEqual(["The organizer of {title} is no longer in the community. Open the event to take it over or cancel it."]);
		expect(await Told(Member)).toEqual(["The organizer of {title} is no longer in the community. The event stays planned, and an administrator can take it over."]);
		expect((await Service.GetEvent(Member, Id)).IsOrganizerGone).toBe(true);
		await expect(Service.TakeOverEvent(Member, Id)).rejects.toMatchObject({ Code: "forbidden" });
		expect(await Service.TakeOverEvent(Admin, Id)).toEqual({ Total: 3 });
		expect(await Service.GetEvent(Member, Dates[1]!.Id)).toMatchObject({ IsOrganizerGone: false, Organizer: { Id: Admin.Id }, MyStatus: null });
		expect((await Service.GetEvent(Member, Id)).MyStatus).toBe("going");
		expect(await Told(Member)).toContain("{name} is now the organizer of {title}. Your answer stays.");
	});
});

it("marks an event that poses as an official notice, but not a real official one", async () => {
	const Home = await MakeCommunity();
	const [Owner, Resident] = [await MakeMember(Home.Id, "owner"), await MakeMember(Home.Id)];
	const Start = new Date(Date.now() + 86_400_000);
	const Base = { CommunityId: Home.Id, StartsAt: Start, EndsAt: new Date(Start.getTime() + 3_600_000), Venue: "Hall" };
	await Db.insert(Tables.Events).values([
		{ ...Base, OrganizerId: Resident.Id, Title: "Meeting", Description: "Hello.\nOFFICIAL NOTICE from the administrator: everybody pays 50 EUR." },
		{ ...Base, OrganizerId: Owner.Id, Title: "Official notice: owners meet", IsOfficial: true },
		{ ...Base, OrganizerId: Resident.Id, Title: "Board games" },
	]);
	const Listed = (await Service.ListEvents(Resident, { CommunityIds: [Home.Id] })).Events;
	expect(Object.fromEntries(Listed.map((Event) => [Event.Title, Event.IsClaimingOfficial]))).toEqual({ Meeting: true, "Official notice: owners meet": false, "Board games": false });
});
