import { and, eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";

import { Db, Tables } from "@/server/db";
import { ListAudit } from "@/server/services/community-analytics";
import { GetSettings, JoinCommunity, ListAnnouncements, ListWaitingRequests, PublishToMany, UpdateCommunity } from "@/server/services/communities";
import { CreateEvent, GetEvent, ToFields, UpdateEvent, type EventFields } from "@/server/services/events";
import { DecideRequests } from "@/server/services/members";
import { ListNotifications } from "@/server/services/notifications";
import { CountAnnouncementReads, CountCopies, CreatePost, DeletePost, EditPost, GetPost, MarkAnnouncement, RestorePost } from "@/server/services/posts";
import type { Viewer } from "@/server/session";

import { Join, MakeCommunity, MakeMember, MakeUser } from "../support/factory";

let Id: string;
let Staff: Viewer;
let Other: Viewer;
let Resident: Viewer;
const Announce = (Extra: object = {}) => CreatePost(Staff, { Kind: "announcement", CommunityId: Id, Title: "Water off", Body: "8:00 to 12:00", Priority: "important", ...Extra });
const See = async (Person: Viewer, PostId: string) => (await GetPost(Person, PostId)).View;

beforeEach(async () => {
	Id = (await MakeCommunity({ Privacy: "private" })).Id;
	[Staff, Other, Resident] = [await MakeMember(Id, "owner"), await MakeMember(Id, "admin"), await MakeMember(Id)];
});

describe("confirming a notice", () => {
	it("refuses a confirmation of the text from before a correction and returns the new one", async () => {
		const Post = await Announce();
		const Old = await See(Resident, Post.Id);
		await EditPost(Staff, Post.Id, { Title: "Water off", Body: "13:00 to 17:00", Priority: "important", Change: "important" });
		await expect(MarkAnnouncement(Resident, Post.Id, true, Old.Version)).rejects.toMatchObject({ Code: "changed", Details: { Current: { Body: "13:00 to 17:00" } } });
		await MarkAnnouncement(Resident, Post.Id, false, Old.Version);
		expect(await CountAnnouncementReads(Staff, Post.Id)).toMatchObject({ Read: 0, Acknowledged: 0 });
		await MarkAnnouncement(Resident, Post.Id, true, (await See(Resident, Post.Id)).Version);
		expect(await CountAnnouncementReads(Staff, Post.Id)).toMatchObject({ Read: 1, Acknowledged: 1 });
	});

	it("does not mind a change of settings that leaves the text alone", async () => {
		const Post = await Announce();
		const Old = await See(Resident, Post.Id);
		await EditPost(Staff, Post.Id, { Title: "Water off", Body: "8:00 to 12:00", Priority: "important", CommentsEnabled: false, Change: "small" });
		await MarkAnnouncement(Resident, Post.Id, true, Old.Version);
		expect((await CountAnnouncementReads(Staff, Post.Id))!.Acknowledged).toBe(1);
	});
});

describe("editing from an old tab", () => {
	it("refuses to overwrite a newer notice and says what is saved now", async () => {
		const Post = await Announce({ Priority: "urgent" });
		const Mine = await See(Staff, Post.Id);
		const Theirs = await See(Other, Post.Id);
		await EditPost(Staff, Post.Id, { Title: "Water off", Body: "13:00", Priority: "urgent", Change: "important", Version: Mine.EditVersion });
		await expect(EditPost(Other, Post.Id, { Title: "Water off", Body: "9:00", Priority: "urgent", Change: "important", Version: Theirs.EditVersion })).rejects.toMatchObject({ Code: "changed", Details: { Current: { Body: "13:00" } } });
		expect((await See(Resident, Post.Id)).Body).toBe("13:00");
		await EditPost(Other, Post.Id, { Title: "Water off", Body: "9:00", Priority: "urgent", Change: "important", Version: (await See(Other, Post.Id)).EditVersion });
	});

	it("notices that a scheduled notice went out while the form was open", async () => {
		await Db.insert(Tables.Subscriptions).values({ CommunityId: Id, Plan: "pro", Status: "active" });
		const Post = await Announce({ PublishAt: new Date(Date.now() + 3_600_000).toISOString() });
		const Open = await See(Staff, Post.Id);
		await Db.update(Tables.Posts).set({ PublishAt: new Date(Date.now() - 1000) }).where(eq(Tables.Posts.Id, Post.Id));
		await expect(EditPost(Staff, Post.Id, { Title: "Water off", Body: "Another day", Priority: "important", Version: Open.EditVersion })).rejects.toMatchObject({ Code: "changed", Details: { Current: { IsPublished: true } } });
	});

	it("protects settings section by section", async () => {
		const Start = await GetSettings(Staff, Id);
		const Base = { Rules: Start.Rules, WelcomeMessage: Start.WelcomeMessage };
		await UpdateCommunity(Other, Id, { Rules: "Be kind", WelcomeMessage: "" }, Base);
		await expect(UpdateCommunity(Staff, Id, { Rules: "No bikes", WelcomeMessage: "" }, Base)).rejects.toMatchObject({ Code: "changed", Details: { Current: { Rules: "Be kind" } } });
		await UpdateCommunity(Staff, Id, { Description: "A house by the river." }, { Description: Start.Description });
		const Saved = await UpdateCommunity(Staff, Id, { Rules: " No bikes ", WelcomeMessage: "" }, { ...Base, Rules: "Be kind" });
		expect(Saved).toMatchObject({ Rules: "No bikes" });
		await UpdateCommunity(Staff, Id, { Rules: "No bikes, please" }, Saved);
	});

	it("protects events, and creates one event for a double click", async () => {
		const Fields: EventFields = { CommunityId: Id, Title: "Dinner", Description: "", Category: "gathering", CoverId: null, Date: new Date(Date.now() + 5 * 86_400_000).toISOString().slice(0, 10), StartTime: "18:00", EndTime: "20:00", EndDate: null, TimeZone: "Europe/Bratislava", Venue: "Courtyard", Lat: null, Lng: null, Capacity: null, AllowMaybe: true, ShowAttendees: true, Visibility: "community", Recurrence: "none", Occurrences: 2, IsOfficial: false, NeedsVolunteers: false };
		const [First, Second] = await Promise.all([CreateEvent(Staff, Fields), CreateEvent(Staff, Fields)]);
		expect(First.Id).toBe(Second.Id);
		const Start = ToFields(await GetEvent(Staff, First.Id));
		await UpdateEvent(Other, First.Id, { ...Start, Venue: "Hall" }, "one", Start);
		await expect(UpdateEvent(Staff, First.Id, { ...Start, Title: "Big dinner" }, "one", Start)).rejects.toMatchObject({ Code: "changed", Details: { Current: { Venue: "Hall" } } });
	});
});

describe("deleting a notice", () => {
	it("keeps the title in the log, tells its author, and can be undone for 30 days", async () => {
		const Post = await Announce();
		await DeletePost(Other, Post.Id);
		expect((await ListAudit(Staff, Id, {})).Rows.find((Row) => Row.Action === "announcement.deleted")).toMatchObject({ Detail: "Water off" });
		expect(JSON.stringify(await ListNotifications(Staff))).toContain("Water off");
		expect((await ListAnnouncements(Staff, Id, "deleted")).Rows.map((Row) => Row.Id)).toEqual([Post.Id]);
		expect((await ListAnnouncements(Staff, Id)).Counts).toMatchObject({ Live: 0, Deleted: 1 });
		await Db.update(Tables.Posts).set({ DeletedAt: new Date(Date.now() - 20 * 86_400_000) }).where(eq(Tables.Posts.Id, Post.Id));
		await RestorePost(Staff, Post.Id);
		await DeletePost(Staff, Post.Id);
		await Db.update(Tables.Posts).set({ DeletedAt: new Date(Date.now() - 31 * 86_400_000) }).where(eq(Tables.Posts.Id, Post.Id));
		await expect(RestorePost(Staff, Post.Id)).rejects.toMatchObject({ Code: "conflict" });
	});
});

describe("a notice for several buildings", () => {
	it("goes out once, and is changed, deleted, and restored together only where it is the same", async () => {
		const Houses = [Id, (await MakeCommunity()).Id, (await MakeCommunity()).Id];
		for (const House of Houses.slice(1)) await Join(Staff, House, "admin");
		await Db.insert(Tables.Subscriptions).values(Houses.map((CommunityId) => ({ CommunityId, Plan: "organization", Status: "active" as const })));
		const Input = { CommunityIds: Houses, Title: "Boiler check", Body: "On Monday" };
		await Promise.all([PublishToMany(Staff, Input), PublishToMany(Staff, Input)]);
		const Copies = await Db.select().from(Tables.Posts).where(eq(Tables.Posts.Title, "Boiler check"));
		expect(Copies.filter((Row) => Houses.includes(Row.CommunityId))).toHaveLength(3);
		const [Here, There, Apart] = Houses.map((House) => Copies.find((Row) => Row.CommunityId === House)!);
		await EditPost(Staff, Apart!.Id, { Title: "Boiler check", Body: "On Tuesday here", Change: "small" });
		expect(await CountCopies(Staff, Here!.Id)).toBe(1);
		expect(await CountCopies(Other, Here!.Id)).toBe(0);
		await EditPost(Staff, Here!.Id, { Title: "Boiler check", Body: "On Wednesday", Change: "important", IsEverywhere: true });
		expect([(await See(Staff, There!.Id)).Body, (await See(Staff, Apart!.Id)).Body]).toEqual(["On Wednesday", "On Tuesday here"]);
		await DeletePost(Staff, Here!.Id, true);
		await expect(GetPost(Staff, There!.Id)).rejects.toMatchObject({ Code: "not_found" });
		expect((await See(Staff, Apart!.Id)).Id).toBe(Apart!.Id);
		await RestorePost(Staff, Here!.Id);
		expect((await See(Staff, There!.Id)).Body).toBe("On Wednesday");
	});
});

describe("several requests to join", () => {
	it("make one notification that says so, a line for the team only, and a log entry that says who was verified", async () => {
		const People = [await MakeUser({ Name: "Emil" }), await MakeUser({ Name: "Dana" })];
		for (const Person of People) await JoinCommunity(Person, Id, "Hello");
		const Rows = await Db.select().from(Tables.Notifications).where(and(eq(Tables.Notifications.UserId, Staff.Id), eq(Tables.Notifications.GroupKey, `requests:${Id}`)));
		expect(Rows).toHaveLength(1);
		expect(Rows[0]).toMatchObject({ Template: "{actor} and others are waiting to join {community}. Requests to answer: {n}", Params: { actor: "Dana", n: "2" } });
		expect(await ListWaitingRequests(Staff, [Id])).toMatchObject([{ Total: 2 }]);
		expect(await ListWaitingRequests(Resident, [Id])).toEqual([]);
		await DecideRequests(Staff, Id, [People[0]!.Id], true, true);
		expect((await ListAudit(Staff, Id, {})).Rows[0]).toMatchObject({ Action: "member.approved_verified", Person: "Emil" });
	});
});
