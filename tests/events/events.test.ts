import { and, eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";

import { BuildCalendar } from "@/features/events/ics";
import { AddMonths, FromWall, ToWall } from "@/lib/zoned";
import { Db, Tables } from "@/server/db";
import * as Service from "@/server/services/events";
import type { Viewer } from "@/server/session";

import { Join, MakeCommunity, MakeMember, MakeUser } from "../support/factory";

const Hour = 3_600_000;

function Fields(CommunityId: string, Overrides: Partial<Service.EventFields> = {}): Service.EventFields {
	return { CommunityId, Title: "Courtyard dinner", Description: "Bring a chair.", Category: "gathering", CoverId: null, Date: ToWall(new Date(Date.now() + 10 * 24 * Hour), "Europe/Bratislava").Date, StartTime: "18:00", EndTime: "20:00", EndDate: null, TimeZone: "Europe/Bratislava", Venue: "The courtyard", Lat: null, Lng: null, Capacity: null, AllowMaybe: true, ShowAttendees: true, Visibility: "community", Recurrence: "none", Occurrences: 2, IsOfficial: false, NeedsVolunteers: false, ...Overrides };
}

async function Shift(EventId: string, HoursAhead: number) {
	await Db.update(Tables.Events).set({ StartsAt: new Date(Date.now() + HoursAhead * Hour), EndsAt: new Date(Date.now() + (HoursAhead + 2) * Hour) }).where(eq(Tables.Events.Id, EventId));
}

async function Notices(Person: Viewer, Template?: string) {
	return Db.select().from(Tables.Notifications).where(and(eq(Tables.Notifications.UserId, Person.Id), Template ? eq(Tables.Notifications.Template, Template) : undefined));
}

async function SeriesOf(EventId: string) {
	const [Event] = await Db.select().from(Tables.Events).where(eq(Tables.Events.Id, EventId));
	return Db.select().from(Tables.Events).where(eq(Tables.Events.SeriesId, Event!.SeriesId!)).orderBy(Tables.Events.StartsAt);
}

let CommunityId: string;
let Owner: Viewer;
let Organizer: Viewer;
let Member: Viewer;
let Outsider: Viewer;

beforeEach(async () => {
	CommunityId = (await MakeCommunity()).Id;
	Owner = await MakeMember(CommunityId, "owner");
	Organizer = await MakeMember(CommunityId);
	Member = await MakeMember(CommunityId);
	Outsider = await MakeUser();
});

describe("wall clock conversion", () => {
	it("respects daylight saving in Bratislava", () => {
		expect(FromWall("2027-01-15", "18:00", "Europe/Bratislava").toISOString()).toBe("2027-01-15T17:00:00.000Z");
		expect(FromWall("2027-07-15", "18:00", "Europe/Bratislava").toISOString()).toBe("2027-07-15T16:00:00.000Z");
		expect(FromWall("2027-03-28", "02:30", "Europe/Bratislava").toISOString()).toBe("2027-03-28T01:30:00.000Z");
		expect(FromWall("2027-10-31", "02:30", "Europe/Bratislava").toISOString()).toBe("2027-10-31T00:30:00.000Z");
		expect(FromWall("2027-03-14", "20:00", "America/New_York").toISOString()).toBe("2027-03-15T00:00:00.000Z");
	});

	it("round-trips and clamps months", () => {
		for (const Zone of ["Europe/Bratislava", "Asia/Kolkata", "Pacific/Auckland"]) expect(ToWall(FromWall("2027-03-29", "07:45", Zone), Zone)).toEqual({ Date: "2027-03-29", Time: "07:45" });
		expect(AddMonths("2027-01-31", 1)).toBe("2027-02-28");
		expect(AddMonths("2027-01-31", 2)).toBe("2027-03-31");
		expect(AddMonths("2027-11-30", 3)).toBe("2028-02-29");
	});
});

describe("creating events", () => {
	it("creates the event, a companion post, and the organizer's answer", async () => {
		const { Id } = await Service.CreateEvent(Organizer, Fields(CommunityId, { Lat: 48.123456, Lng: 17.987654 }));
		const Found = await Service.GetEvent(Member, Id);
		expect(Found).toMatchObject({ Title: "Courtyard dinner", Lat: 48.123, Lng: 17.988, MyStatus: null, CanManage: false, Counts: { Going: 1, Maybe: 0, Waitlist: 0 } });
		expect(Found.PostId).toBeTruthy();
		expect(Found).not.toHaveProperty("OrganizerId");
	});

	it("keeps the local time across the daylight saving change", async () => {
		const { Id } = await Service.CreateEvent(Organizer, Fields(CommunityId, { Date: "2027-10-20", Recurrence: "weekly", Occurrences: 3 }));
		const Rows = await SeriesOf(Id);
		expect(Rows.map((Row) => Row.StartsAt.toISOString())).toEqual(["2027-10-20T16:00:00.000Z", "2027-10-27T16:00:00.000Z", "2027-11-03T17:00:00.000Z"]);
	});

	it("shares one companion post across a series and caps it at 26", async () => {
		const { Id } = await Service.CreateEvent(Organizer, Fields(CommunityId, { Recurrence: "weekly", Occurrences: 26 }));
		const Rows = await SeriesOf(Id);
		expect(Rows).toHaveLength(26);
		const First = await Service.GetEvent(Member, Rows[0]!.Id);
		expect((await Service.GetEvent(Member, Rows[25]!.Id)).PostId).toBe(First.PostId);
		await expect(Service.CreateEvent(Organizer, Fields(CommunityId, { Recurrence: "weekly", Occurrences: 27 }))).rejects.toThrow();
	});

	it("ends the next day when the end time is earlier, and rejects impossible times", async () => {
		const { Id } = await Service.CreateEvent(Organizer, Fields(CommunityId, { StartTime: "21:00", EndTime: "01:00" }));
		const Found = await Service.GetEvent(Member, Id);
		expect(Found.EndsAt.getTime() - Found.StartsAt.getTime()).toBe(4 * Hour);
		await expect(Service.CreateEvent(Organizer, Fields(CommunityId, { StartTime: "18:00", EndTime: "18:00" }))).rejects.toMatchObject({ Field: "EndTime" });
		await expect(Service.CreateEvent(Organizer, Fields(CommunityId, { Date: "2020-01-01" }))).rejects.toMatchObject({ Field: "Date" });
	});

	it("refuses outsiders, restricted, suspended, and unconfirmed people", async () => {
		await expect(Service.CreateEvent(Outsider, Fields(CommunityId))).rejects.toMatchObject({ Code: "forbidden" });
		await expect(Service.CreateEvent(await MakeMember(CommunityId, "member", { RestrictedUntil: new Date(Date.now() + Hour) }), Fields(CommunityId))).rejects.toMatchObject({ Code: "forbidden" });
		await expect(Service.CreateEvent(await MakeMember(CommunityId, "member", { Status: "pending" }), Fields(CommunityId))).rejects.toMatchObject({ Code: "forbidden" });
		await expect(Service.CreateEvent(await Join(await MakeUser({ Profile: { SuspendedUntil: new Date(Date.now() + Hour) } }), CommunityId), Fields(CommunityId))).rejects.toMatchObject({ Code: "forbidden" });
		await expect(Service.CreateEvent(await Join(await MakeUser({ EmailVerified: false }), CommunityId), Fields(CommunityId))).rejects.toMatchObject({ Code: "forbidden" });
	});

	it("reserves official events, and public events in private communities, for staff", async () => {
		await expect(Service.CreateEvent(Member, Fields(CommunityId, { IsOfficial: true }))).rejects.toMatchObject({ Code: "forbidden" });
		await Service.CreateEvent(Owner, Fields(CommunityId, { IsOfficial: true }));
		const Closed = await MakeCommunity({ Privacy: "private" });
		await expect(Service.CreateEvent(await MakeMember(Closed.Id), Fields(Closed.Id, { Visibility: "public" }))).rejects.toMatchObject({ Field: "Visibility" });
		await Service.CreateEvent(await MakeMember(Closed.Id, "moderator"), Fields(Closed.Id, { Visibility: "public" }));
	});
});

describe("visibility", () => {
	it("hides events from outsiders, former members, and blocked people", async () => {
		const { Id } = await Service.CreateEvent(Organizer, Fields(CommunityId));
		await expect(Service.GetEvent(Outsider, Id)).rejects.toMatchObject({ Code: "not_found" });
		expect((await Service.ListEvents(Outsider, { CommunityIds: [CommunityId] })).Events).toEqual([]);
		expect((await Service.ListEvents(Member, { CommunityIds: [CommunityId] })).Events).toHaveLength(1);
		await Db.insert(Tables.Blocks).values({ BlockerId: Organizer.Id, BlockedId: Member.Id });
		await expect(Service.GetEvent(Member, Id)).rejects.toMatchObject({ Code: "not_found" });
		expect((await Service.ListEvents(Member, { CommunityIds: [CommunityId] })).Events).toEqual([]);
		expect(await Service.GetPublicEvent(Id)).toBeNull();
		await expect(Service.ExportEvent(null, Id)).rejects.toMatchObject({ Code: "not_found" });
		await expect(Service.GetEvent(Member, "nonsense")).rejects.toMatchObject({ Code: "not_found" });
	});

	it("hides an event and its series when moderators remove the companion post", async () => {
		const { Id } = await Service.CreateEvent(Organizer, Fields(CommunityId, { Recurrence: "weekly", Occurrences: 3, Visibility: "public" }));
		const Rows = await SeriesOf(Id);
		expect(await Service.GetPublicEvent(Rows[2]!.Id)).toBeTruthy();
		await Db.update(Tables.Posts).set({ RemovedAt: new Date() }).where(eq(Tables.Posts.EventId, Id));
		await expect(Service.GetEvent(Member, Rows[2]!.Id)).rejects.toMatchObject({ Code: "not_found" });
		expect(await Service.GetPublicEvent(Rows[2]!.Id)).toBeNull();
	});

	it("shows public events without any names", async () => {
		const { Id } = await Service.CreateEvent(Organizer, Fields(CommunityId, { Visibility: "public" }));
		const Public = await Service.GetPublicEvent(Id);
		expect(Public).toMatchObject({ Title: "Courtyard dinner", Going: 1 });
		expect(JSON.stringify(Public)).not.toContain(Organizer.Id);
		expect(JSON.stringify(Public)).not.toContain(Organizer.Name);
	});

	it("filters and paginates", async () => {
		await Service.CreateEvent(Organizer, Fields(CommunityId, { Recurrence: "weekly", Occurrences: 5 }));
		await Service.CreateEvent(Organizer, Fields(CommunityId, { Category: "volunteering", NeedsVolunteers: true, Title: "Cleanup" }));
		const First = await Service.ListEvents(Member, { CommunityIds: [CommunityId], Limit: 4 });
		const Second = await Service.ListEvents(Member, { CommunityIds: [CommunityId], Limit: 4, After: First.After! });
		expect(new Set([...First.Events, ...Second.Events].map((Row) => Row.Id)).size).toBe(6);
		expect(Second.After).toBeNull();
		expect((await Service.ListEvents(Member, { CommunityIds: [CommunityId], NeedsVolunteers: true })).Events.map((Row) => Row.Title)).toEqual(["Cleanup"]);
		expect((await Service.ListEvents(Member, { CommunityIds: [CommunityId], IsMine: true })).Events).toEqual([]);
		expect((await Service.ListEvents(Member, { CommunityIds: [CommunityId], Category: "sports" })).Events).toEqual([]);
	});

	it("keeps attendee names private when asked", async () => {
		const { Id } = await Service.CreateEvent(Organizer, Fields(CommunityId, { ShowAttendees: false }));
		expect((await Service.GetEvent(Member, Id)).People).toEqual([]);
		await expect(Service.ListAttendees(Member, Id, "going")).rejects.toMatchObject({ Code: "forbidden" });
		expect((await Service.ListAttendees(Owner, Id, "going")).People).toHaveLength(1);
		const { Id: Open } = await Service.CreateEvent(Organizer, Fields(CommunityId));
		expect((await Service.ListAttendees(Member, Open, "going")).People).toHaveLength(1);
		await expect(Service.ListAttendees(Member, Open, "declined")).rejects.toMatchObject({ Code: "forbidden" });
	});
});

describe("answers and capacity", () => {
	it("never overbooks when many people answer at once, and promotes in order", async () => {
		const { Id } = await Service.CreateEvent(Organizer, Fields(CommunityId, { Capacity: 4 }));
		const People = await Promise.all(Array.from({ length: 12 }, () => MakeMember(CommunityId)));
		const Answers = await Promise.all(People.map((Person) => Service.RespondToEvent(Person, Id, "going")));
		expect(Answers.filter((Answer) => Answer.Status === "going")).toHaveLength(3);
		expect((await Service.GetEvent(Member, Id)).Counts).toEqual({ Going: 4, Maybe: 0, Waitlist: 9 });
		const Waiting = await Promise.all(People.map(async (Person) => ({ Person, Found: await Service.GetEvent(Person, Id) })));
		const Next = Waiting.find((Item) => Item.Found.MyPosition === 1)!;
		await Service.RespondToEvent(Organizer, Id, "declined");
		expect((await Service.GetEvent(Next.Person, Id)).MyStatus).toBe("going");
		expect(await Notices(Next.Person)).toHaveLength(1);
		expect((await Service.GetEvent(Member, Id)).Counts).toEqual({ Going: 4, Maybe: 0, Waitlist: 8 });
	});

	it("keeps the place in the waitlist when answering again", async () => {
		const { Id } = await Service.CreateEvent(Organizer, Fields(CommunityId, { Capacity: 1 }));
		const Second = await MakeMember(CommunityId);
		await Service.RespondToEvent(Member, Id, "going");
		await Service.RespondToEvent(Second, Id, "going");
		await Service.RespondToEvent(Member, Id, "going");
		expect((await Service.GetEvent(Member, Id)).MyPosition).toBe(1);
		expect((await Service.GetEvent(Second, Id)).MyPosition).toBe(2);
	});

	it("promotes when capacity grows and refuses to shrink below the people going", async () => {
		const { Id } = await Service.CreateEvent(Organizer, Fields(CommunityId, { Capacity: 1 }));
		await Service.RespondToEvent(Member, Id, "going");
		await Service.UpdateEvent(Organizer, Id, Fields(CommunityId, { Capacity: 2 }));
		expect((await Service.GetEvent(Member, Id)).MyStatus).toBe("going");
		await expect(Service.UpdateEvent(Organizer, Id, Fields(CommunityId, { Capacity: 1 }))).rejects.toMatchObject({ Field: "Capacity" });
	});

	it("refuses maybe when not allowed, and answers to outsiders, over, or cancelled events", async () => {
		const { Id } = await Service.CreateEvent(Organizer, Fields(CommunityId, { AllowMaybe: false }));
		await expect(Service.RespondToEvent(Member, Id, "maybe")).rejects.toThrow();
		await expect(Service.RespondToEvent(Outsider, Id, "going")).rejects.toMatchObject({ Code: "not_found" });
		await Shift(Id, -5);
		await expect(Service.RespondToEvent(Member, Id, "going")).rejects.toMatchObject({ Code: "conflict" });
	});
});

describe("changing and cancelling", () => {
	it("notifies each attendee once, only for a real change of time or place", async () => {
		const { Id } = await Service.CreateEvent(Organizer, Fields(CommunityId, { Recurrence: "weekly", Occurrences: 4 }));
		for (const Row of await SeriesOf(Id)) await Service.RespondToEvent(Member, Row.Id, "going");
		await Service.UpdateEvent(Organizer, Id, Fields(CommunityId, { Description: "Bring two chairs." }), "following");
		expect(await Notices(Member)).toHaveLength(0);
		await Service.UpdateEvent(Organizer, Id, Fields(CommunityId, { StartTime: "19:00", EndTime: "21:00" }), "following");
		expect(await Notices(Member)).toHaveLength(1);
		expect((await SeriesOf(Id)).every((Row) => ToWall(Row.StartsAt, "Europe/Bratislava").Time === "19:00")).toBe(true);
		await Service.CancelEvent(Organizer, Id, "following");
		expect(await Notices(Member)).toHaveLength(2);
		await expect(Service.CancelEvent(Organizer, Id, "following")).rejects.toMatchObject({ Code: "conflict" });
		expect(await Notices(Member)).toHaveLength(2);
		expect(await Notices(Organizer)).toHaveLength(0);
	});

	it("changes one date or that date and the following ones", async () => {
		const Input = Fields(CommunityId, { Date: "2027-05-03", Recurrence: "weekly", Occurrences: 4 });
		const { Id } = await Service.CreateEvent(Organizer, Input);
		const Rows = await SeriesOf(Id);
		await Service.UpdateEvent(Organizer, Rows[1]!.Id, { ...Input, Date: "2027-05-11", Title: "Moved once" }, "one");
		await Service.UpdateEvent(Organizer, Rows[2]!.Id, { ...Input, Date: "2027-05-18", Title: "Moved on" }, "following");
		expect((await SeriesOf(Id)).map((Row) => [ToWall(Row.StartsAt, "Europe/Bratislava").Date, Row.Title])).toEqual([["2027-05-03", "Courtyard dinner"], ["2027-05-11", "Moved once"], ["2027-05-18", "Moved on"], ["2027-05-25", "Moved on"]]);
		await Service.CancelEvent(Organizer, Rows[0]!.Id, "one");
		const [Post] = await Db.select().from(Tables.Posts).where(eq(Tables.Posts.EventId, Rows[1]!.Id));
		expect(Post!.Title).toBe("Moved once");
	});

	it("lets staff manage and records it, but not other members", async () => {
		const { Id } = await Service.CreateEvent(Organizer, Fields(CommunityId));
		await expect(Service.UpdateEvent(Member, Id, Fields(CommunityId))).rejects.toMatchObject({ Code: "forbidden" });
		await expect(Service.CancelEvent(Member, Id)).rejects.toMatchObject({ Code: "forbidden" });
		await expect(Service.CancelEvent(Outsider, Id)).rejects.toMatchObject({ Code: "not_found" });
		await expect(Service.HighlightEvent(Organizer, Id, true)).rejects.toMatchObject({ Code: "forbidden" });
		await Service.HighlightEvent(Owner, Id, true);
		await Service.CancelEvent(Owner, Id);
		expect(await Notices(Organizer)).toHaveLength(1);
		const Log = await Db.select().from(Tables.AuditLogs).where(eq(Tables.AuditLogs.TargetId, Id));
		expect(Log.map((Row) => Row.Action).sort()).toEqual(["event.cancel", "event.promote"]);
	});
});

describe("invitations, check-in, and messages", () => {
	it("invites members once and nobody else", async () => {
		const { Id } = await Service.CreateEvent(Organizer, Fields(CommunityId));
		const Blocked = await MakeMember(CommunityId);
		await Db.insert(Tables.Blocks).values({ BlockerId: Blocked.Id, BlockedId: Organizer.Id });
		expect(await Service.InviteNeighbors(Organizer, Id, [Member.Id, Outsider.Id, Blocked.Id, Organizer.Id])).toEqual({ Invited: 1 });
		await Db.update(Tables.Notifications).set({ ReadAt: new Date() }).where(eq(Tables.Notifications.UserId, Member.Id));
		expect(await Service.InviteNeighbors(Owner, Id, [Member.Id])).toEqual({ Invited: 0 });
		expect(await Notices(Outsider)).toHaveLength(0);
		const Found = await Service.SearchInvitees(Organizer, Id, "");
		expect(Found.map((Person) => Person.Id)).not.toContain(Blocked.Id);
		expect(Found.find((Person) => Person.Id === Member.Id)?.IsInvited).toBe(true);
		await expect(Service.SearchInvitees(Outsider, Id, "")).rejects.toMatchObject({ Code: "not_found" });
	});

	it("limits how often one person can invite", async () => {
		const { Id } = await Service.CreateEvent(Organizer, Fields(CommunityId));
		for (let Round = 0; Round < 10; Round++) await Service.InviteNeighbors(Organizer, Id, [Member.Id]);
		await expect(Service.InviteNeighbors(Organizer, Id, [Member.Id])).rejects.toMatchObject({ Code: "rate_limited" });
	});

	it("checks people in shortly before the start", async () => {
		const { Id } = await Service.CreateEvent(Organizer, Fields(CommunityId));
		await Service.RespondToEvent(Member, Id, "going");
		await expect(Service.CheckIn(Organizer, Id, Member.Id, true)).rejects.toMatchObject({ Code: "conflict" });
		await Shift(Id, 1);
		await Service.CheckIn(Organizer, Id, Member.Id, true);
		expect((await Service.GetManagedEvent(Organizer, Id)).CheckedIn).toBe(1);
		await expect(Service.CheckIn(Member, Id, Member.Id, true)).rejects.toMatchObject({ Code: "forbidden" });
		await expect(Service.CheckIn(Organizer, Id, Outsider.Id, true)).rejects.toMatchObject({ Code: "not_found" });
	});

	it("sends the organizer's message to attendees only", async () => {
		const { Id } = await Service.CreateEvent(Organizer, Fields(CommunityId));
		await expect(Service.MessageAttendees(Organizer, Id, { Text: "Hello there", IsEveryone: true })).rejects.toMatchObject({ Code: "conflict" });
		await Service.RespondToEvent(Member, Id, "maybe");
		await expect(Service.MessageAttendees(Member, Id, { Text: "Hello there", IsEveryone: true })).rejects.toMatchObject({ Code: "forbidden" });
		expect(await Service.MessageAttendees(Organizer, Id, { Text: "Gate code is on the door", IsEveryone: true })).toEqual({ Sent: 1 });
		expect((await Notices(Member))[0]!.Params).toMatchObject({ message: "Gate code is on the door" });
	});
});

describe("reminders", () => {
	it("reminds the day before and shortly before, once each", async () => {
		const { Id } = await Service.CreateEvent(Organizer, Fields(CommunityId));
		await Service.RespondToEvent(Member, Id, "maybe");
		const LongAgo = { RemindedAt: new Date(Date.now() - 200 * Hour) };
		await Db.update(Tables.EventAttendees).set(LongAgo).where(eq(Tables.EventAttendees.EventId, Id));
		await Service.RemindAttendees();
		expect(await Notices(Member)).toHaveLength(0);
		await Shift(Id, 23.9);
		await Service.RemindAttendees();
		await Service.RemindAttendees();
		expect((await Notices(Member)).map((Row) => Row.Template)).toEqual(["Tomorrow: {title}"]);
		await Shift(Id, 1.9);
		await Db.update(Tables.EventAttendees).set({ RemindedAt: new Date(Date.now() - 22 * Hour) }).where(eq(Tables.EventAttendees.EventId, Id));
		await Service.RemindAttendees();
		await Service.RemindAttendees();
		expect((await Notices(Member)).map((Row) => Row.Template).sort()).toEqual(["Starting soon: {title}", "Tomorrow: {title}"]);
	});

	it("skips people who declined, cancelled events, and answers given the same day", async () => {
		const { Id } = await Service.CreateEvent(Organizer, Fields(CommunityId));
		await Shift(Id, 10);
		await Service.RespondToEvent(Member, Id, "going");
		await Service.RespondToEvent(Owner, Id, "declined");
		await Service.RemindAttendees();
		expect(await Notices(Member)).toHaveLength(0);
		expect(await Notices(Owner)).toHaveLength(0);
		await Service.CancelEvent(Organizer, Id);
		await Db.update(Tables.EventAttendees).set({ RemindedAt: null });
		await Service.RemindAttendees();
		expect((await Notices(Member)).map((Row) => Row.Template)).toEqual(["{title} has been cancelled."]);
	});

	it("frees places of people who left the community", async () => {
		const { Id } = await Service.CreateEvent(Organizer, Fields(CommunityId, { Capacity: 2 }));
		const Waiting = await MakeMember(CommunityId);
		await Service.RespondToEvent(Member, Id, "going");
		await Service.RespondToEvent(Waiting, Id, "going");
		await Db.update(Tables.Memberships).set({ Status: "banned" }).where(eq(Tables.Memberships.UserId, Member.Id));
		await Service.RemindAttendees();
		expect((await Service.GetEvent(Waiting, Id)).MyStatus).toBe("going");
	});

	it("moves the companion post of a series to the next date", async () => {
		const { Id } = await Service.CreateEvent(Organizer, Fields(CommunityId, { Recurrence: "weekly", Occurrences: 3 }));
		const Rows = await SeriesOf(Id);
		await Shift(Id, -5);
		await Service.RemindAttendees();
		const [Post] = await Db.select().from(Tables.Posts).where(eq(Tables.Posts.CommunityId, CommunityId));
		expect(Post!.EventId).toBe(Rows[1]!.Id);
	});
});

describe("calendar export", () => {
	const Base = { Uid: "one", StartsAt: new Date("2027-07-15T16:00:00Z"), EndsAt: new Date("2027-07-15T18:00:00Z"), CreatedAt: new Date("2027-01-01T00:00:00Z"), UpdatedAt: new Date("2027-01-01T00:01:00Z") };

	it("escapes text and folds long lines at 75 octets without breaking characters", () => {
		const Description = `${"Príďte všetci, bude guláš; ".repeat(12)}\nBEGIN:VEVENT\\`;
		const Text = BuildCalendar([{ ...Base, Title: "Grill, wine; and\r\nmore", Description }]);
		expect(Text).toContain("SUMMARY:Grill\\, wine\\; and\\nmore\r\n");
		for (const Line of Text.split("\r\n")) expect(Buffer.byteLength(Line)).toBeLessThanOrEqual(75);
		expect(Text.replace(/[^\r]\n/g, "")).toBe(Text);
		const Unfolded = Text.replace(/\r\n /g, "");
		expect(Unfolded).toContain(`DESCRIPTION:${"Príďte všetci\\, bude guláš\\; ".repeat(12)}\\nBEGIN:VEVENT\\\\`);
		expect(Unfolded.match(/^BEGIN:VEVENT/gm)).toHaveLength(1);
		expect(Text).toContain("DTSTART:20270715T160000Z");
		expect(Text).toContain("SEQUENCE:60");
	});

	it("serves a personal feed only with a valid, current token", async () => {
		const { Id } = await Service.CreateEvent(Organizer, Fields(CommunityId, { Title: "Feed event" }));
		await Service.CreateEvent(Organizer, Fields(CommunityId, { Title: "Someone else's" }));
		await Service.RespondToEvent(Member, Id, "going");
		const Token = (Url: string) => Url.split("/").at(-1)!;
		const Old = Token(await Service.RenewFeed(Member));
		const Feed = await Service.ReadFeed(Old);
		expect(Feed).toContain("SUMMARY:Feed event");
		expect(Feed).not.toContain("Someone else");
		expect(await Service.ReadFeed(`${Old.split(".")[0]}.${"A".repeat(43)}`)).toBeNull();
		expect(await Service.ReadFeed("garbage")).toBeNull();
		const Fresh = Token(await Service.RenewFeed(Member));
		expect(await Service.ReadFeed(Old)).toBeNull();
		await Db.update(Tables.Memberships).set({ Status: "banned" }).where(eq(Tables.Memberships.UserId, Member.Id));
		expect(await Service.ReadFeed(Fresh)).not.toContain("Feed event");
		await Service.RevokeFeed(Member);
		expect(await Service.ReadFeed(Fresh)).toBeNull();
	});
});

describe("calendar view", () => {
	it("includes dated official notices for members only", async () => {
		const Ends = new Date(Date.now() + 3 * 24 * Hour);
		await Db.insert(Tables.Posts).values([{ CommunityId, AuthorId: Owner.Id, Category: "announcement", IsOfficial: true, Title: "Water off", ExpiresAt: Ends, AboutOn: ToWall(Ends, "Europe/Bratislava").Date }, { CommunityId, AuthorId: Owner.Id, Category: "announcement", IsOfficial: true, Title: "Not yet", PublishAt: new Date(Date.now() + Hour), ExpiresAt: Ends, AboutOn: ToWall(Ends, "Europe/Bratislava").Date }]);
		const Range = { CommunityIds: [CommunityId], From: new Date(), To: new Date(Date.now() + 30 * 24 * Hour) };
		expect((await Service.GetCalendar(Member, Range)).Notices.map((Row) => Row.Title)).toEqual(["Water off"]);
		expect((await Service.GetCalendar(Outsider, Range)).Notices).toEqual([]);
	});
});
