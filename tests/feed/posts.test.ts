import { and, eq } from "drizzle-orm";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";

import { Db, Tables } from "@/server/db";
import { ListFeed, ListHighlights, LoadAround } from "@/server/services/feed";
import { ClosePoll, LoadPolls, VoteInPoll } from "@/server/services/polls";
import { AnnouncePost, CountAnnouncementReads, CreatePost, DeletePost, EditPost, FindPost, FollowPost, GetPost, HidePost, ListPersonPosts, LockPost, MarkAnnouncement, PinPost, PublishDuePosts, ReactToPost, RestorePost, SharePost } from "@/server/services/posts";
import { ListSaved, SetSaved } from "@/server/services/saved";
import type { Viewer } from "@/server/session";

import { Join, MakeCommunity, MakeMember, MakePost, MakeUser, Reload } from "../support/factory";

type Post = typeof Tables.Posts.$inferSelect;
let Community: typeof Tables.Communities.$inferSelect;
let Staff: Viewer, Member: Viewer, Other: Viewer, Outsider: Viewer;
const Later = (Hours: number) => new Date(Date.now() + Hours * 3_600_000).toISOString();
const Base = () => ({ Kind: "post" as const, CommunityId: Community.Id, Body: `Hello ${Math.random()}` });
const NoticesOf = (Person: Viewer, Href: string) => Db.select().from(Tables.Notifications).where(and(eq(Tables.Notifications.UserId, Person.Id), eq(Tables.Notifications.Href, Href)));
const AddImage = async (OwnerId: string) => (await Db.insert(Tables.Media).values({ OwnerId, Key: crypto.randomUUID(), Mime: "image/webp", Bytes: 1, Width: 10, Height: 10 }).returning())[0]!.Id;
const Block = (First: Viewer, Second: Viewer) => Db.insert(Tables.Blocks).values({ BlockerId: First.Id, BlockedId: Second.Id });

beforeAll(async () => {
	Community = await MakeCommunity({ Privacy: "private" });
	Staff = await MakeMember(Community.Id, "admin");
	Member = await MakeMember(Community.Id);
	Other = await MakeMember(Community.Id);
	Outsider = await MakeUser();
});

beforeEach(() => Db.delete(Tables.RateLimits));

describe("writing posts", () => {
	it("lets members post and keeps outsiders, pending, suspended, restricted, and unconfirmed people out", async () => {
		const { Id } = await CreatePost(Member, Base());
		expect((await GetPost(Other, Id)).View).toMatchObject({ IsMine: false, CanEdit: false, Category: "general" });
		await expect(GetPost(Outsider, Id)).rejects.toMatchObject({ Code: "not_found" });
		await expect(CreatePost(Outsider, Base())).rejects.toMatchObject({ Code: "forbidden" });
		const Pending = await MakeMember(Community.Id, "member", { Status: "pending" });
		await expect(CreatePost(Pending, Base())).rejects.toMatchObject({ Code: "forbidden" });
		await expect(GetPost(Pending, Id)).rejects.toMatchObject({ Code: "not_found" });
		await expect(CreatePost({ ...Member, SuspendedUntil: new Date(Date.now() + 1e6) }, Base())).rejects.toMatchObject({ Code: "forbidden" });
		await expect(CreatePost({ ...Member, EmailVerified: false }, Base())).rejects.toMatchObject({ Code: "forbidden" });
		const Restricted = await MakeMember(Community.Id, "member", { RestrictedUntil: new Date(Date.now() + 1e6) });
		await expect(CreatePost(Restricted, Base())).rejects.toMatchObject({ Code: "forbidden" });
	});
	it("validates content", async () => {
		await expect(CreatePost(Member, { ...Base(), Body: "  " })).rejects.toThrow("Write something first.");
		await expect(CreatePost(Member, { ...Base(), Kind: "question" })).rejects.toMatchObject({ Field: "Title" });
		await expect(CreatePost(Member, { ...Base(), Title: "x".repeat(141) })).rejects.toThrow();
		await expect(CreatePost(Member, { ...Base(), Body: "same" }).then(() => CreatePost(Member, { ...Base(), Body: "same" }))).rejects.toMatchObject({ Code: "conflict" });
	});
	it("attaches only my own images, up to eight", async () => {
		const Mine = await AddImage(Member.Id);
		const { Id } = await CreatePost(Member, { ...Base(), Body: "", MediaIds: [Mine] });
		expect((await GetPost(Other, Id)).View.Media).toHaveLength(1);
		await expect(CreatePost(Other, { ...Base(), MediaIds: [Mine] })).rejects.toThrow();
		await expect(CreatePost(Member, { ...Base(), MediaIds: Array.from({ length: 9 }, () => crypto.randomUUID()) })).rejects.toThrow();
		await EditPost(Member, Id, { Body: "Now with text", MediaIds: [Mine] });
		await EditPost(Member, Id, { Body: "No photo", MediaIds: [] });
		expect((await GetPost(Other, Id)).View).toMatchObject({ Body: "No photo", Media: [] });
	});
	it("allows only the author to edit and delete, with a way back", async () => {
		const { Id } = await CreatePost(Member, Base());
		await expect(EditPost(Other, Id, { Body: "Hacked" })).rejects.toMatchObject({ Code: "forbidden" });
		await expect(EditPost(Staff, Id, { Body: "Hacked" })).rejects.toMatchObject({ Code: "forbidden" });
		await expect(DeletePost(Other, Id)).rejects.toMatchObject({ Code: "forbidden" });
		await expect(DeletePost(Staff, Id)).rejects.toMatchObject({ Code: "forbidden" });
		await DeletePost(Member, Id);
		await expect(GetPost(Member, Id)).rejects.toMatchObject({ Code: "not_found" });
		await expect(RestorePost(Other, Id)).rejects.toMatchObject({ Code: "not_found" });
		await RestorePost(Member, Id);
		expect((await GetPost(Member, Id)).View.Id).toBe(Id);
		await Db.update(Tables.Posts).set({ RemovedAt: new Date(), DeletedAt: new Date() }).where(eq(Tables.Posts.Id, Id));
		await expect(RestorePost(Member, Id)).rejects.toMatchObject({ Code: "not_found" });
	});
	it("keeps blocked people apart, except for official announcements", async () => {
		const First = await MakeMember(Community.Id, "moderator");
		const Second = await MakeMember(Community.Id);
		await Block(Second, First);
		const Plain = await MakePost(First, Community.Id);
		const Official = await MakePost(First, Community.Id, { IsOfficial: true, Title: "Water off" });
		await expect(FindPost(Second, Plain.Id)).rejects.toMatchObject({ Code: "not_found" });
		await expect(ReactToPost(Second, Plain.Id, "like")).rejects.toMatchObject({ Code: "not_found" });
		expect((await FindPost(Second, Official.Id)).Post.Id).toBe(Official.Id);
		const Seen = (await ListFeed(Second, { Mode: "latest" })).Items.map((Item) => Item.Id);
		expect(Seen).toContain(Official.Id);
		expect(Seen).not.toContain(Plain.Id);
	});
	it("notifies people who are mentioned, once, and only members", async () => {
		const Zuzana = await Join(await MakeUser({ Name: "Zuzana Žltá" }), Community.Id);
		const Stranger = await MakeUser({ Name: "Cudzia Osoba" });
		const { Id } = await CreatePost(Member, { ...Base(), Body: "Thanks @Zuzana Zlta and @Cudzia Osoba and @Zuzana" });
		expect((await NoticesOf(Zuzana, `/p/${Id}`)).map((Row) => Row.Kind)).toEqual(["mention"]);
		expect(await NoticesOf(Stranger, `/p/${Id}`)).toEqual([]);
		expect((await GetPost(Other, Id)).View.Mentions.map((Person) => Person.Id)).toEqual([Zuzana.Id, Zuzana.Id]);
	});
});

describe("posts that belong to something else", () => {
	it("cannot be edited, deleted, or restored as plain posts", async () => {
		const Space = await MakeCommunity();
		await Join(Member, Space.Id);
		await Join(Staff, Space.Id, "admin");
		const Soon = { StartsAt: new Date(Date.now() + 1e7), EndsAt: new Date(Date.now() + 2e7) };
		const [Event] = await Db.insert(Tables.Events).values({ CommunityId: Space.Id, OrganizerId: Member.Id, Title: "Picnic", ...Soon }).returning();
		const [Listing] = await Db.insert(Tables.Listings).values({ CommunityId: Space.Id, SellerId: Member.Id, Type: "free", Title: "Lamp", Category: "home", ExpiresAt: new Date(Date.now() + 1e9) }).returning();
		const [Help] = await Db.insert(Tables.HelpRequests).values({ CommunityId: Space.Id, AuthorId: Member.Id, Title: "Shelf", Category: "repairs" }).returning();
		const [Issue] = await Db.insert(Tables.Issues).values({ CommunityId: Space.Id, ReporterId: Member.Id, Title: "Dark street", Category: "lighting" }).returning();
		const [Item] = await Db.insert(Tables.LostItems).values({ CommunityId: Space.Id, AuthorId: Member.Id, Kind: "lost", Subject: "keys", Title: "Keys" }).returning();
		for (const Link of [{ EventId: Event!.Id }, { ListingId: Listing!.Id }, { HelpRequestId: Help!.Id }, { IssueId: Issue!.Id }, { LostItemId: Item!.Id }]) {
			const Linked = await MakePost(Member, Space.Id, Link);
			await expect(DeletePost(Member, Linked.Id)).rejects.toMatchObject({ Code: "conflict" });
			await expect(EditPost(Member, Linked.Id, { Title: "New", Body: "Text" })).rejects.toMatchObject({ Code: "conflict" });
			expect((await Reload<Post>("Posts", Linked.Id)).DeletedAt).toBeNull();
			await Db.update(Tables.Posts).set({ DeletedAt: new Date() }).where(eq(Tables.Posts.Id, Linked.Id));
			await expect(RestorePost(Member, Linked.Id)).rejects.toMatchObject({ Code: "conflict" });
		}
		const Official = await MakePost(Staff, Space.Id, { IsOfficial: true, EventId: (await Db.insert(Tables.Events).values({ CommunityId: Space.Id, Title: "Meeting", ...Soon }).returning())[0]!.Id });
		await expect(DeletePost(Staff, Official.Id)).rejects.toThrow("everyone who is going is told");
	});
});

describe("reactions, follow, pin, lock", () => {
	it("keeps one reaction per person and counts right under concurrency", async () => {
		const Item = await MakePost(Member, Community.Id);
		const People = await Promise.all(Array.from({ length: 6 }, () => MakeMember(Community.Id)));
		await Promise.all(People.map((Person) => ReactToPost(Person, Item.Id, "like")));
		await Promise.all([ReactToPost(People[0]!, Item.Id, "thanks"), ReactToPost(People[0]!, Item.Id, "same")]);
		expect((await Reload<Post>("Posts", Item.Id)).ReactionCount).toBe(6);
		await ReactToPost(People[0]!, Item.Id, null);
		const { View } = await GetPost(People[1]!, Item.Id);
		expect(View).toMatchObject({ MyReaction: "like", Reactions: [{ Kind: "like", Count: 5 }] });
		await expect(ReactToPost(Outsider, Item.Id, "like")).rejects.toMatchObject({ Code: "not_found" });
		await expect(ReactToPost(Member, Item.Id, "angry" as "like")).rejects.toThrow();
	});
	it("reserves pinning and locking for staff and limits pins", async () => {
		const Space = await MakeCommunity();
		const Boss = await MakeMember(Space.Id, "moderator");
		const Plain = await MakeMember(Space.Id);
		const Items = await Promise.all([1, 2, 3, 4].map(() => MakePost(Plain, Space.Id)));
		await expect(PinPost(Plain, Items[0]!.Id, true)).rejects.toMatchObject({ Code: "forbidden" });
		await expect(LockPost(Plain, Items[0]!.Id, true)).rejects.toMatchObject({ Code: "forbidden" });
		for (const Item of Items.slice(0, 3)) await PinPost(Boss, Item.Id, true);
		await expect(PinPost(Boss, Items[3]!.Id, true)).rejects.toMatchObject({ Code: "conflict" });
		await LockPost(Boss, Items[0]!.Id, true);
		expect(await ListHighlights(Plain)).toHaveLength(3);
		expect((await GetPost(Plain, Items[0]!.Id)).View.IsLocked).toBe(true);
	});
});

describe("announcements", () => {
	const Announce = (Actor: Viewer, Extra: object = {}) => CreatePost(Actor, { ...Base(), Kind: "announcement", Title: "Water off", ...Extra });
	it("is for staff and notifies every member once", async () => {
		await expect(Announce(Member)).rejects.toMatchObject({ Code: "forbidden" });
		const { Id } = await Announce(Staff, { Priority: "urgent", Category: "safety" });
		const [Row, ...Rest] = await NoticesOf(Member, `/p/${Id}`);
		expect(Row).toMatchObject({ Kind: "safety", Priority: "urgent", WantsPush: true, Template: "Urgent from {community}: {title}" });
		expect(Rest).toEqual([]);
		expect(await NoticesOf(Staff, `/p/${Id}`)).toEqual([]);
		await AnnouncePost(Id);
		await PublishDuePosts();
		expect(await NoticesOf(Member, `/p/${Id}`)).toHaveLength(1);
	});
	it("schedules only with the entitlement, stays private until due, then publishes once", async () => {
		await expect(Announce(Staff, { PublishAt: Later(5) })).rejects.toMatchObject({ Code: "upgrade_required" });
		await expect(CreatePost(Member, { ...Base(), PublishAt: Later(5) })).rejects.toMatchObject({ Field: "PublishAt" });
		await Db.insert(Tables.Subscriptions).values({ CommunityId: Community.Id, Plan: "pro", Status: "active" });
		await expect(Announce(Staff, { PublishAt: Later(5), ExpiresAt: Later(2) })).rejects.toMatchObject({ Field: "ExpiresAt" });
		const { Id, IsScheduled } = await Announce(Staff, { PublishAt: Later(5) });
		expect(IsScheduled).toBe(true);
		await expect(GetPost(Member, Id)).rejects.toMatchObject({ Code: "not_found" });
		expect((await ListFeed(Member, { Mode: "announcements" })).Items.map((Item) => Item.Id)).not.toContain(Id);
		await PublishDuePosts();
		expect(await NoticesOf(Member, `/p/${Id}`)).toEqual([]);
		await Db.update(Tables.Posts).set({ PublishAt: new Date(Date.now() - 86_400_000) }).where(eq(Tables.Posts.Id, Id));
		await Promise.all([PublishDuePosts(), PublishDuePosts()]);
		expect(await NoticesOf(Member, `/p/${Id}`)).toHaveLength(1);
		expect((await GetPost(Member, Id)).View.IsScheduled).toBe(false);
	});
	it("tracks reading and confirming, and shows the numbers to staff only", async () => {
		const { Id } = await Announce(Staff, { Priority: "important" });
		expect((await ListHighlights(Member)).map((Item) => Item.Id)).toContain(Id);
		await MarkAnnouncement(Member, Id, false);
		await MarkAnnouncement(Member, Id, true);
		await MarkAnnouncement(Member, Id, false);
		expect((await ListHighlights(Member)).map((Item) => Item.Id)).not.toContain(Id);
		expect(await CountAnnouncementReads(Staff, Id)).toMatchObject({ Read: 1, Acknowledged: 1 });
		expect(await CountAnnouncementReads(Member, Id)).toBeNull();
	});
	it("leaves the home page after it expires, but stays in Announcements", async () => {
		const Old = await MakePost(Staff, Community.Id, { IsOfficial: true, Priority: "urgent", Title: "Old", ExpiresAt: new Date(Date.now() - 1000) });
		expect((await ListHighlights(Member)).map((Item) => Item.Id)).not.toContain(Old.Id);
		expect((await ListFeed(Member, { Mode: "latest" })).Items.map((Item) => Item.Id)).not.toContain(Old.Id);
		expect((await ListFeed(Member, { Mode: "announcements" })).Items.find((Item) => Item.Id === Old.Id)?.IsExpired).toBe(true);
	});
});

describe("feed", () => {
	it("pages through every mode without gaps or repeats", async () => {
		const Space = await MakeCommunity();
		const Reader = await MakeMember(Space.Id);
		const Second = await MakeCommunity();
		await Join(Reader, Second.Id);
		const Authors = await Promise.all([MakeMember(Space.Id), MakeMember(Second.Id)]);
		const Moment = new Date(Date.now() - 3_600_000);
		await Promise.all(Array.from({ length: 31 }, (_Unused, Position) => MakePost(Authors[Position % 2]!, Position % 2 ? Second.Id : Space.Id, { Title: `Post ${Position}`, PublishAt: Position < 5 ? Moment : new Date(Moment.getTime() - Position * 60_000) })));
		for (const Mode of ["latest", "for_you"] as const) {
			const Seen: string[] = [];
			let Cursor: string | null = null;
			do {
				const Page: Awaited<ReturnType<typeof ListFeed>> = await ListFeed(Reader, { Mode, Cursor });
				Seen.push(...Page.Items.map((Item) => Item.Id));
				Cursor = Page.Next;
			} while (Cursor);
			expect(Seen).toHaveLength(31);
			expect(new Set(Seen).size).toBe(31);
		}
		expect((await ListFeed(Reader, { Mode: "latest", CommunityId: Space.Id })).Items.every((Item) => Item.Community.Id === Space.Id)).toBe(true);
		await expect(ListFeed(Reader, { CommunityId: Community.Id })).rejects.toMatchObject({ Code: "forbidden" });
		await expect(ListFeed(Reader, { Cursor: "bm9wZQ" })).rejects.toMatchObject({ Code: "invalid" });
		expect((await ListFeed(Reader, { Mode: "latest", Category: "question" })).Items).toEqual([]);
		expect(await ListFeed(Outsider, {})).toEqual({ Items: [], Next: null });
	});
	it("continues past the ranked pool", async () => {
		const Space = await MakeCommunity();
		const Reader = await MakeMember(Space.Id);
		await Db.insert(Tables.Posts).values(Array.from({ length: 320 }, (_Unused, Position) => ({ CommunityId: Space.Id, AuthorId: Staff.Id, Body: `Bulk ${Position}`, PublishAt: new Date(Date.now() - (Position + 1) * 60_000), NotifiedAt: new Date() })));
		const Seen = new Set<string>();
		let Cursor: string | null = null;
		do {
			const Page: Awaited<ReturnType<typeof ListFeed>> = await ListFeed(Reader, { Cursor });
			for (const Item of Page.Items) Seen.add(Item.Id);
			Cursor = Page.Next;
		} while (Cursor);
		expect(Seen.size).toBe(320);
	});
	it("hides hidden posts and muted people, and shows what I follow", async () => {
		const Author = await MakeMember(Community.Id);
		const Reader = await MakeMember(Community.Id);
		const [First, Second] = await Promise.all([MakePost(Author, Community.Id), MakePost(Member, Community.Id)]);
		const Ids = async (Mode: "latest" | "following") => (await ListFeed(Reader, { Mode })).Items.map((Item) => Item.Id);
		await FollowPost(Reader, First.Id, true);
		expect(await Ids("following")).toEqual([First.Id]);
		await Db.insert(Tables.UserFollows).values({ FollowerId: Reader.Id, FollowedId: Member.Id });
		expect(await Ids("following")).toContain(Second.Id);
		await HidePost(Reader, Second.Id, true);
		expect(await Ids("latest")).not.toContain(Second.Id);
		await HidePost(Reader, Second.Id, false);
		expect(await Ids("latest")).toContain(Second.Id);
		await Db.insert(Tables.Mutes).values({ MuterId: Reader.Id, MutedId: Author.Id });
		expect(await Ids("latest")).not.toContain(First.Id);
	});
	it("lists one person's posts only from communities we share", async () => {
		const Private = await MakeCommunity();
		await Join(Member, Private.Id);
		const Hidden = await MakePost(Member, Private.Id);
		const Ids = (await ListPersonPosts(Other, Member.Id, { Limit: 30 })).Items.map((Item) => Item.Id);
		expect(Ids.length).toBeGreaterThan(0);
		expect(Ids).not.toContain(Hidden.Id);
		expect((await ListPersonPosts(Outsider, Member.Id)).Items).toEqual([]);
	});
	it("collects what is around without outsiders' or removed content", async () => {
		const Event = { CommunityId: Community.Id, OrganizerId: Member.Id, StartsAt: new Date(Date.now() + 86_400_000), EndsAt: new Date(Date.now() + 90_000_000) };
		await Db.insert(Tables.Events).values([{ ...Event, Title: "Barbecue" }, { ...Event, Title: "Removed", RemovedAt: new Date() }, { ...Event, Title: "Cancelled", CancelledAt: new Date() }]);
		await Db.insert(Tables.HelpRequests).values({ CommunityId: Community.Id, AuthorId: Member.Id, Title: "Carry a sofa", Category: "carrying" });
		const Around = await LoadAround(Other);
		expect(Around.Events.map((Item) => Item.Title)).toEqual(["Barbecue"]);
		expect(Around).toMatchObject({ WeekEvents: 1, OpenHelp: 1 });
		expect((await LoadAround(Outsider)).Events).toEqual([]);
	});
});

describe("sharing", () => {
	it("shares from public communities, and only one's own posts from private ones", async () => {
		const Public = await MakeCommunity({ Privacy: "public" });
		const Target = await MakeCommunity();
		for (const Space of [Public, Target]) await Join(Other, Space.Id);
		await Join(Member, Target.Id);
		const Author = await MakeMember(Public.Id);
		const Original = await MakePost(Author, Public.Id, { Title: "Street party" });
		const { Id } = await SharePost(Other, Original.Id, { CommunityId: Target.Id, Note: "Look" });
		expect((await GetPost(Member, Id)).View.Shared).toMatchObject({ Title: "Street party", Href: null, MediaId: null });
		expect((await GetPost(Other, Id)).View.Shared).toMatchObject({ Href: `/p/${Original.Id}` });
		await expect(SharePost(Other, Original.Id, { CommunityId: Target.Id, Note: "" })).rejects.toMatchObject({ Code: "conflict" });
		await expect(SharePost(Other, Original.Id, { CommunityId: Public.Id, Note: "" })).rejects.toThrow();
		await DeletePost(Author, Original.Id);
		expect((await GetPost(Member, Id)).View.Shared).toBe("gone");
		const Secret = await MakePost(Member, Community.Id);
		await expect(SharePost(Other, Secret.Id, { CommunityId: Target.Id, Note: "" })).rejects.toMatchObject({ Code: "forbidden" });
		await SharePost(Member, Secret.Id, { CommunityId: Target.Id, Note: "" });
	});
});

describe("polls", () => {
	const Start = async (Extra: object = {}) => {
		const { Id } = await CreatePost(Member, { ...Base(), Kind: "poll", Title: `Which day ${Math.random()}?`, Poll: { Options: ["Saturday", "Sunday", ""], ClosesAt: Later(24), ...Extra } });
		return (await Reload<Post>("Posts", Id)).PollId!;
	};
	it("needs two different answers and a sensible deadline", async () => {
		await expect(Start({ Options: ["Only one", " "] })).rejects.toMatchObject({ Field: "Poll" });
		await expect(Start({ Options: ["Same", "same"] })).rejects.toMatchObject({ Field: "Poll" });
		await expect(Start({ ClosesAt: Later(-1) })).rejects.toMatchObject({ Field: "ClosesAt" });
		await expect(CreatePost(Member, { ...Base(), Kind: "poll", Title: "No answers" })).rejects.toMatchObject({ Field: "Poll" });
	});
	it("hides results until I vote, and accepts one ballot even when votes race", async () => {
		const PollId = await Start();
		const [Before] = await LoadPolls(Other, [PollId]);
		expect(Before!.Options.map((Option) => Option.Votes)).toEqual([null, null]);
		const [First, Second] = Before!.Options.map((Option) => Option.Id);
		await Promise.all([VoteInPoll(Other, PollId, [First!]), VoteInPoll(Other, PollId, [Second!]), VoteInPoll(Other, PollId, [First!])]);
		expect(await Db.select().from(Tables.PollVotes).where(and(eq(Tables.PollVotes.PollId, PollId), eq(Tables.PollVotes.UserId, Other.Id)))).toHaveLength(1);
		await expect(VoteInPoll(Other, PollId, [First!, Second!])).rejects.toThrow("Choose one answer.");
		await expect(VoteInPoll(Other, PollId, [crypto.randomUUID()])).rejects.toThrow();
		await expect(VoteInPoll(Outsider, PollId, [First!])).rejects.toMatchObject({ Code: "not_found" });
		expect((await VoteInPoll(Other, PollId, [Second!])).Options.map((Option) => Option.Votes)).toEqual([0, 1]);
	});
	it("supports several answers, verified voters, and closing", async () => {
		const Many = await Start({ Multiple: true });
		const Options = (await LoadPolls(Other, [Many]))[0]!.Options.map((Option) => Option.Id);
		expect(await VoteInPoll(Other, Many, Options)).toMatchObject({ Voters: 1, Options: [{ Votes: 1 }, { Votes: 1 }] });
		await expect(ClosePoll(Other, Many)).rejects.toMatchObject({ Code: "forbidden" });
		await ClosePoll(Member, Many);
		await expect(VoteInPoll(Staff, Many, [Options[0]!])).rejects.toMatchObject({ Code: "conflict" });
		expect((await LoadPolls(Staff, [Many]))[0]).toMatchObject({ IsClosed: true, Options: [{ Votes: 1 }, { Votes: 1 }] });
		const Strict = await Start({ VerifiedOnly: true });
		const [Choice] = (await LoadPolls(Other, [Strict]))[0]!.Options;
		await expect(VoteInPoll(Other, Strict, [Choice!.Id])).rejects.toMatchObject({ Code: "forbidden" });
		await VoteInPoll(await MakeMember(Community.Id, "member", { VerifiedAt: new Date() }), Strict, [Choice!.Id]);
	});
});

describe("saved", () => {
	it("saves only what I may see and forgets what I lose access to", async () => {
		const Item = await MakePost(Member, Community.Id, { Title: "Keep me" });
		await SetSaved(Other, { PostId: Item.Id }, true);
		await SetSaved(Other, { PostId: Item.Id }, true);
		expect((await ListSaved(Other)).Posts.map((Row) => Row.Id)).toEqual([Item.Id]);
		await expect(SetSaved(Outsider, { PostId: Item.Id }, true)).rejects.toMatchObject({ Code: "not_found" });
		const [Listing] = await Db.insert(Tables.Listings).values({ CommunityId: Community.Id, SellerId: Member.Id, Type: "free", Title: "Chair", Category: "furniture", ExpiresAt: new Date(Date.now() + 1e9) }).returning();
		await SetSaved(Other, { ListingId: Listing!.Id }, true);
		await expect(SetSaved(Outsider, { ListingId: Listing!.Id }, true)).rejects.toMatchObject({ Code: "not_found" });
		const [Event] = await Db.insert(Tables.Events).values({ CommunityId: Community.Id, Title: "Open day", Visibility: "public", StartsAt: new Date(Date.now() + 1e7), EndsAt: new Date(Date.now() + 2e7) }).returning();
		await SetSaved(Outsider, { EventId: Event!.Id }, true);
		expect((await ListSaved(Outsider)).Events).toHaveLength(1);
		await expect(SetSaved(Other, { PostId: Item.Id, EventId: Event!.Id } as never, true)).rejects.toThrow();
		await Db.delete(Tables.Memberships).where(and(eq(Tables.Memberships.UserId, Other.Id), eq(Tables.Memberships.CommunityId, Community.Id)));
		expect(await ListSaved(Other)).toMatchObject({ Posts: [], Listings: [] });
		await SetSaved(Other, { PostId: Item.Id }, false);
	});
});
