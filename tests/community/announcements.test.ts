import { and, eq } from "drizzle-orm";
import sharp from "sharp";
import { beforeEach, describe, expect, it } from "vitest";

import { Db, Tables } from "@/server/db";
import { ReadDocument, ReadMedia, StoreDocument, StoreImage } from "@/server/media";
import { ListAnnouncements, ListNotices, PublishToMany } from "@/server/services/communities";
import { BuildDigest } from "@/server/services/digest";
import { GetDiscover } from "@/server/services/discover";
import { GetCalendar } from "@/server/services/events";
import { ListFeed, ListHighlights } from "@/server/services/feed";
import { CreateReport, DecideReport } from "@/server/services/moderation";
import { CountAnnouncementReads, CountRecipients, CreatePost, DeletePost, EditPost, GetPost, ListRevisions, MarkAnnouncement, RemindReaders, SharePost } from "@/server/services/posts";
import { UpdateProfile } from "@/server/services/profiles";
import { SearchEverything } from "@/server/services/search";
import type { Viewer } from "@/server/session";

import { MakeCommunity, MakeMember, MakeUser } from "../support/factory";

let Id: string;
let Staff: Viewer;
let InA: Viewer;
let InB: Viewer;
const Notices = async (UserId: string) => (await Db.select().from(Tables.Notifications).where(and(eq(Tables.Notifications.UserId, UserId), eq(Tables.Notifications.Kind, "announcement")))).map((Row) => Row.Template);
const Announce = (Extra: object = {}) => CreatePost(Staff, { Kind: "announcement", CommunityId: Id, Title: `Gas leak ${Math.random()}`, Body: "Leave the building now.", ...Extra });
const Pdf = (Name = "Zápisnica 2026.pdf", Body = "%PDF-1.7\nhello\n%%EOF\n") => new File([Body], Name, { type: "application/pdf" });
const Day = (Offset: number) => new Date(Date.now() + Offset * 86_400_000).toISOString().slice(0, 10);

beforeEach(async () => {
	Id = (await MakeCommunity({ Privacy: "private" })).Id;
	Staff = await MakeMember(Id, "admin");
	InA = await MakeMember(Id, "member", { Entrance: "A" });
	InB = await MakeMember(Id, "member", { Entrance: "B" });
});

describe("corrections", () => {
	it("notify again and reset confirmations only when the change is important", async () => {
		const Post = await Announce({ Priority: "urgent" });
		await MarkAnnouncement(InA, Post.Id, true);
		const { View } = await GetPost(Staff, Post.Id);
		await EditPost(Staff, Post.Id, { Title: View.Title, Body: "Leave the building now, please.", Priority: "urgent", Change: "small" });
		expect(await Notices(InA.Id)).toHaveLength(1);
		expect(await CountAnnouncementReads(Staff, Post.Id)).toMatchObject({ Acknowledged: 1 });
		await EditPost(Staff, Post.Id, { Title: "It is entrance B", Body: "Entrance B, leave now.", Priority: "urgent", Change: "important" });
		expect(await Notices(InA.Id)).toContain("Urgent change from {community}: {title}");
		expect(await Notices(InB.Id)).toEqual(["Urgent change from {community}: {title}"]);
		expect(await CountAnnouncementReads(Staff, Post.Id)).toMatchObject({ Read: 0, Acknowledged: 0, Members: 2 });
		expect((await ListHighlights(InA)).map((Item) => Item.Id)).toContain(Post.Id);
		const History = await ListRevisions(InA, Post.Id);
		expect(History).toMatchObject([{ IsImportant: true, Title: View.Title, NextTitle: "It is entrance B", Confirmed: null }, { IsImportant: false, Body: "Leave the building now.", NextBody: "Leave the building now, please." }]);
		expect((await ListRevisions(Staff, Post.Id))[0]!.Confirmed).toBe(1);
		await expect(EditPost(InA, Post.Id, { Title: "x", Body: "y", Change: "important" })).rejects.toMatchObject({ Code: "forbidden" });
	});
});

describe("reading", () => {
	it("counts readers without the author and reminds the rest once a day", async () => {
		const Post = await Announce();
		await MarkAnnouncement(Staff, Post.Id, false);
		await MarkAnnouncement(InA, Post.Id, false);
		expect(await CountAnnouncementReads(Staff, Post.Id)).toMatchObject({ Members: 2, Read: 1, Acknowledged: 0, CanRemind: true });
		expect((await ListAnnouncements(Staff, Id)).Rows[0]).toMatchObject({ Audience: 2, Reads: 1, Confirmed: 0 });
		await expect(RemindReaders(InA, Post.Id)).rejects.toMatchObject({ Code: "forbidden" });
		expect(await RemindReaders(Staff, Post.Id)).toEqual({ Total: 1 });
		expect(await Notices(InB.Id)).toContain("Reminder from {community}: {title}");
		expect(await Notices(InA.Id)).not.toContain("Reminder from {community}: {title}");
		await expect(RemindReaders(Staff, Post.Id)).rejects.toMatchObject({ Code: "rate_limited" });
	});

	it("does not burn the daily reminder when everyone has read it", async () => {
		const Post = await Announce();
		for (const Person of [InA, InB]) await MarkAnnouncement(Person, Post.Id, false);
		await expect(RemindReaders(Staff, Post.Id)).rejects.toMatchObject({ Code: "conflict" });
		expect(await CountAnnouncementReads(Staff, Post.Id)).toMatchObject({ RemindedAt: null });
	});
});

describe("one entrance", () => {
	it("is kept from everyone else in every list, search, summary, and notification", async () => {
		await expect(Announce({ Entrance: "Z" })).rejects.toMatchObject({ Field: "Entrance" });
		const Post = await Announce({ Title: "Radiator bleeding", Entrance: "vchod a", Priority: "important", AboutOn: Day(1) });
		expect(await CountRecipients(Staff, Id, "A")).toBe(1);
		expect(await Notices(InA.Id)).toHaveLength(1);
		expect(await Notices(InB.Id)).toHaveLength(0);
		const Sees = async (Person: Viewer) => {
			const Has = (Items: { Id: string }[]) => Items.some((Item) => Item.Id === Post.Id);
			const Found = await SearchEverything(Person, { Text: "radiator" });
			return [
				Has((await ListFeed(Person, { Mode: "latest" })).Items), Has((await ListFeed(Person, { Mode: "for_you" })).Items), Has((await ListFeed(Person, { Mode: "announcements" })).Items),
				Has(await ListHighlights(Person)), Has((await ListNotices(Person, Id)).Rows), Has(Found.Groups.flatMap((Group) => Group.Hits)),
				Has((await BuildDigest({ Id: Person.Id, Interests: [] }, "weekly")).Announcements),
				Has((await GetCalendar(Person, { CommunityIds: [Id], From: new Date(), To: new Date(Date.now() + 5 * 86_400_000) } as Parameters<typeof GetCalendar>[1])).Notices),
				JSON.stringify(await GetDiscover(Person, { Ids: [Id], Communities: [], From: null })).includes(Post.Id),
				await GetPost(Person, Post.Id).then(() => true, () => false),
			];
		};
		expect(await Sees(InA)).toEqual(Array(10).fill(true));
		expect(await Sees(Staff)).toEqual([true, true, true, true, true, true, false, true, true, true]);
		expect(await Sees(InB)).toEqual(Array(10).fill(false));
		await expect(CreateReport(InB, { Target: { PostId: Post.Id }, Reason: "spam" })).rejects.toMatchObject({ Code: "not_found" });
		await expect(SharePost(Staff, Post.Id, { CommunityId: (await MakeCommunity()).Id, Note: "" })).rejects.toMatchObject({ Code: "forbidden" });
		await expect(EditPost(Staff, Post.Id, { Title: "Radiator bleeding", Body: "x", Entrance: "B" })).rejects.toMatchObject({ Field: "Entrance" });
	});
});

describe("the day a notice is about", () => {
	it("drives the calendar and keeps the notice on top until then", async () => {
		const Soon = await Announce({ Priority: "important", AboutOn: Day(2) });
		const Past = await Announce({ Priority: "important", AboutOn: Day(-2) });
		await Announce({ ExpiresAt: new Date(Date.now() + 86_400_000).toISOString() });
		await MarkAnnouncement(InA, Soon.Id, true);
		const Top = (await ListHighlights(InA, null, true)).map((Item) => Item.Id);
		expect(Top).toContain(Soon.Id);
		expect(Top).not.toContain(Past.Id);
		const { Notices: Marked } = await GetCalendar(InA, { CommunityIds: [Id], From: new Date(), To: new Date(Date.now() + 9 * 86_400_000) } as Parameters<typeof GetCalendar>[1]);
		expect(Marked.map((Item) => [Item.Id, Item.Date.toISOString().slice(0, 10)])).toEqual([[Soon.Id, Day(2)]]);
	});
});

describe("documents", () => {
	it("are checked, limited to staff, and readable only by the audience", async () => {
		await expect(StoreDocument(InA, Pdf())).rejects.toMatchObject({ Code: "forbidden" });
		await expect(StoreDocument(Staff, Pdf("page.pdf", "<html><script>alert(1)</script>"))).rejects.toThrow("not a PDF");
		await expect(StoreDocument(Staff, new File([new Uint8Array(10 * 1024 * 1024 + 1)], "big.pdf"))).rejects.toThrow("10 MB");
		const File1 = await StoreDocument(Staff, Pdf("../../Zápisnica \"2026\".PDF"));
		expect(File1.Name).toBe("Zápisnica 2026.pdf");
		expect(await ReadDocument(File1.Id, InA)).toBeNull();
		const Post = await Announce({ DocumentIds: [File1.Id], Entrance: "A" });
		expect((await GetPost(InA, Post.Id)).View).toMatchObject({ Documents: [{ Id: File1.Id, Name: "Zápisnica 2026.pdf" }], Media: [] });
		expect((await ReadDocument(File1.Id, InA))!.Body.subarray(0, 5).toString()).toBe("%PDF-");
		expect(await ReadDocument(File1.Id, InB)).toBeNull();
		expect(await ReadDocument(File1.Id, await MakeUser())).toBeNull();
		expect(await ReadDocument(File1.Id, null)).toBeNull();
		expect(await ReadMedia(File1.Id, Staff, 480)).toBeNull();
		await expect(Announce({ MediaIds: [(await StoreDocument(Staff, Pdf())).Id] })).rejects.toThrow("images");
		await expect(CreatePost(InA, { Kind: "post", CommunityId: Id, Body: "Look", DocumentIds: [File1.Id] })).rejects.toMatchObject({ Code: "forbidden" });
		await DeletePost(Staff, Post.Id);
		expect(await ReadDocument(File1.Id, InA)).toBeNull();
	});
});

describe("pictures", () => {
	const Picture = async (Width = 30) => new File([new Uint8Array(await sharp({ create: { width: Width, height: 30, channels: 3, background: "#888" } }).png().toBuffer())], "photo.png");

	it("explain what is wrong with a file", async () => {
		await expect(StoreImage(InA, new File([], "cloud.jpg"))).rejects.toThrow("empty");
		const Huge = await sharp({ create: { width: 8000, height: 8000, channels: 3, background: "#888" } }).png().toBuffer();
		await expect(StoreImage(InA, new File([new Uint8Array(Huge)], "huge.png"))).rejects.toMatchObject({ Params: { n: 64 } });
	});

	it("show profile photos only to people who are signed in", async () => {
		const Photo = await StoreImage(InA, await Picture());
		await UpdateProfile(InA, { PhotoId: Photo.Id });
		expect(await ReadMedia(Photo.Id, null, 160)).toBeNull();
		expect((await ReadMedia(Photo.Id, await MakeUser(), 160))!.Item.Scope).toBe("community");
	});

	it("open reported photos to platform staff only while the case is theirs", async () => {
		const Photo = await StoreImage(InA, await Picture());
		const Post = await CreatePost(InA, { Kind: "post", CommunityId: Id, Body: "Look", MediaIds: [Photo.Id] });
		const Platform = await MakeUser({ Profile: { PlatformRole: "moderator" } });
		const Support = await MakeUser({ Profile: { PlatformRole: "support" } });
		const Report = await CreateReport(InB, { Target: { PostId: Post.Id }, Reason: "hate" });
		expect(await ReadMedia(Photo.Id, Platform, null)).toBeNull();
		await DecideReport(Staff, Report.Id, { Action: "escalate", Reason: "Please look at this photo." });
		expect(await ReadMedia(Photo.Id, Platform, null)).not.toBeNull();
		expect(await ReadMedia(Photo.Id, Support, null)).toBeNull();
	});
});

it("publishes to several buildings with the day it is about", async () => {
	await Db.insert(Tables.Subscriptions).values({ CommunityId: Id, Plan: "organization", Status: "active" });
	await PublishToMany(Staff, { CommunityIds: [Id], Title: "Lift inspection", Body: "From 8 to 10.", AboutOn: Day(3) });
	expect((await ListNotices(InA, Id)).Rows[0]).toMatchObject({ AboutOn: Day(3) });
});
