import { and, eq } from "drizzle-orm";
import sharp from "sharp";
import { describe, expect, it } from "vitest";

import { Db, Tables } from "@/server/db";
import { ReadMedia, StoreImage } from "@/server/media";
import { LoadViewer } from "@/server/session";
import { AnswerRequest, ListConversationsWith, ReadThread, SendMessage, StartConversation } from "@/server/services/messages";
import { CreateReport } from "@/server/services/moderation";
import { ListPriorityUserIds, CreateTicket, ListMyTickets } from "@/server/services/support";
import { RemoveOrphanedMedia } from "@/server/services/retention";
import { GetProfile, ListIgnored, ListMorePosts, SetBlock, SetFollow, SetMute, UpdatePrivacy, UpdateProfile } from "@/server/services/profiles";

import { Join, MakeCommunity, MakeMember, MakePost, MakeUser } from "../support/factory";

async function Neighbors() {
	const Community = await MakeCommunity({ Name: "Lipová 12" });
	return { Community, Lucia: await MakeMember(Community.Id), Martin: await MakeMember(Community.Id, "member", { VerifiedAt: new Date() }) };
}

describe("messages from the profile", () => {
	it("follows the setting for people without a shared community", async () => {
		const [Stranger, Person] = [await MakeUser(), await MakeUser()];
		const See = async (Choice: "everyone" | "neighbors" | "nobody") => {
			await UpdatePrivacy(Person, { AllowMessages: Choice });
			const Seen = await GetProfile(Stranger, Person.Id);
			return [Seen.IsMinimal, Seen.CanMessage, Seen.IsRequest];
		};
		expect(await See("everyone")).toEqual([true, true, false]);
		expect(await See("neighbors")).toEqual([true, true, true]);
		expect(await See("nobody")).toEqual([true, false, true]);
	});

	it("leads to the conversation with someone you blocked", async () => {
		const { Lucia, Martin } = await Neighbors();
		const { ConversationId } = await StartConversation(Martin, { UserId: Lucia.Id, Body: "I know where you live" });
		await SetBlock(Lucia, Martin.Id, true);
		expect((await ListIgnored(Lucia)).Blocked).toMatchObject([{ Id: Martin.Id, ConversationId }]);
		expect(await GetProfile(Lucia, Martin.Id)).toMatchObject({ IsBlocked: true, CanMessage: false, ConversationId });
	});

	it("lists every conversation with someone you blocked, and takes messages from any of them as evidence", async () => {
		const { Community, Lucia, Martin } = await Neighbors();
		await StartConversation(Martin, { UserId: Lucia.Id, Body: "I know where you live" });
		const [Listing] = await Db.insert(Tables.Listings).values({ CommunityId: Community.Id, SellerId: Martin.Id, Type: "sale", Title: "Bike", Category: "vehicles", ExpiresAt: new Date(Date.now() + 86_400_000) }).returning();
		const Bike = await StartConversation(Lucia, { UserId: Martin.Id, Body: "Is it for sale?", Context: { ListingId: Listing!.Id } });
		await SetBlock(Lucia, Martin.Id, true);
		const { Items } = await ListConversationsWith(Lucia, Martin.Id);
		expect(Items.map((Item) => [Item.Subject, Item.Said.map((Message) => Message.Body)])).toEqual([["Bike", []], [null, ["I know where you live"]]]);
		await SendMessage(Martin, { ConversationId: Bike.ConversationId, Id: crypto.randomUUID(), Body: "Unseen" });
		expect(JSON.stringify(await ListConversationsWith(Lucia, Martin.Id))).not.toContain("Unseen");
		const { Id } = await CreateReport(Lucia, { Target: { UserId: Martin.Id }, Reason: "harassment", MessageIds: [Items[1]!.Said[0]!.Id] });
		const [Report] = await Db.select().from(Tables.Reports).where(eq(Tables.Reports.Id, Id));
		expect(Report!.Snapshot.Body).toContain("I know where you live");
		expect((await ListConversationsWith(await MakeUser(), Martin.Id)).Items).toEqual([]);
	});

	it("keeps a declined threat reachable after blocking", async () => {
		const [Stranger, Person] = [await MakeUser(), await MakeUser()];
		const { ConversationId } = await StartConversation(Stranger, { UserId: Person.Id, Body: "You will regret this" });
		await AnswerRequest(Person, ConversationId, false);
		expect((await GetProfile(Person, Stranger.Id)).ConversationId).toBeNull();
		await SetBlock(Person, Stranger.Id, true);
		expect((await GetProfile(Person, Stranger.Id)).ConversationId).toBe(ConversationId);
		expect((await ListConversationsWith(Person, Stranger.Id)).Items[0]!.Said).toMatchObject([{ Body: "You will regret this" }]);
	});

	it("attaches only the chosen messages of the reported person", async () => {
		const { Lucia, Martin } = await Neighbors();
		const { ConversationId } = await StartConversation(Martin, { UserId: Lucia.Id, Body: "I know where you live" });
		await SendMessage(Martin, { ConversationId, Id: crypto.randomUUID(), Body: "Private detail" });
		await SendMessage(Lucia, { ConversationId, Id: crypto.randomUUID(), Body: "My answer" });
		const Items = (await ReadThread(Lucia, ConversationId)).Messages;
		const Pick = (Body: string) => Items.find((Item) => Item.Body === Body)!.Id;
		const Send = (Actor: typeof Lucia, UserId: string, MessageIds: string[]) => CreateReport(Actor, { Target: { UserId }, Reason: "harassment", MessageIds });
		await expect(Send(await MakeUser(), Martin.Id, [Pick("I know where you live")])).rejects.toMatchObject({ Code: "not_found" });
		await expect(Send(Lucia, Martin.Id, [Pick("My answer")])).rejects.toMatchObject({ Code: "not_found" });
		const { Id } = await Send(Lucia, Martin.Id, [Pick("I know where you live"), Pick("My answer")]);
		const [Report] = await Db.select().from(Tables.Reports).where(eq(Tables.Reports.Id, Id));
		expect(Report).toMatchObject({ CommunityId: null, TargetUserId: Martin.Id });
		expect(Report!.Snapshot.Body).toContain("I know where you live");
		expect(Report!.Snapshot.Body).not.toMatch(/Private detail|My answer/);
	});
});

describe("your own content after leaving", () => {
	it("stays on your profile for you", async () => {
		const { Community, Lucia, Martin } = await Neighbors();
		await MakePost(Martin, Community.Id, { Body: "Old post" });
		await Db.delete(Tables.Memberships).where(eq(Tables.Memberships.UserId, Martin.Id));
		const Mine = await GetProfile(Martin, Martin.Id);
		if (Mine.IsMinimal) throw new Error("expected a full profile");
		expect(Mine.Posts?.Rows.map((Row) => Row.Body)).toEqual(["Old post"]);
		expect((await GetProfile(Lucia, Martin.Id)).IsMinimal).toBe(true);
	});
});

describe("profile visibility", () => {
	it("shows a full profile to people who share a community", async () => {
		const { Community, Lucia, Martin } = await Neighbors();
		await MakePost(Martin, Community.Id, { Body: "Free firewood" });
		await MakePost(Martin, Community.Id, { Body: "Removed", RemovedAt: new Date() });
		await MakePost(Martin, Community.Id, { Body: "Later", PublishAt: new Date(Date.now() + 3_600_000) });
		const Seen = await GetProfile(Lucia, Martin.Id);
		if (Seen.IsMinimal) throw new Error("expected a full profile");
		expect(Seen.Shared).toMatchObject([{ Name: "Lipová 12", IsVerified: true }]);
		expect(Seen.Posts?.Rows.map((Row) => Row.Body)).toEqual(["Free firewood"]);
		expect(JSON.stringify(Seen)).not.toContain(Martin.Email);
		expect(Object.keys(Seen)).not.toContain("LastSeenAt");
	});

	it("shows only a name to outsiders, pending, and banned members", async () => {
		const { Community, Martin } = await Neighbors();
		for (const Person of [await MakeUser(), await MakeMember(Community.Id, "member", { Status: "pending" }), await MakeMember(Community.Id, "member", { Status: "banned" })]) {
			const Seen = await GetProfile(Person, Martin.Id);
			expect(Seen.IsMinimal).toBe(true);
			expect(Object.keys(Seen).sort()).toEqual(["CanMessage", "ConversationId", "Id", "Image", "IsBlocked", "IsFollowing", "IsMinimal", "IsMuted", "IsRequest", "IsSelf", "Name"]);
			await expect(SetFollow(Person, Martin.Id, true)).rejects.toMatchObject({ Code: "forbidden" });
		}
	});

	it("does not leak posts from communities that are not shared", async () => {
		const { Lucia, Martin } = await Neighbors();
		const Secret = await MakeCommunity({ Name: "Secret club", Privacy: "private" });
		await Join(Martin, Secret.Id);
		await MakePost(Martin, Secret.Id, { Body: "Hush" });
		await UpdatePrivacy(Martin, { ShowCommunities: true });
		const Seen = await GetProfile(Lucia, Martin.Id);
		expect(JSON.stringify(Seen)).not.toMatch(/Hush|Secret club/);
		expect((await ListMorePosts(Lucia, Martin.Id, new Date())).Rows).toEqual([]);
	});

	it("honors the privacy switches", async () => {
		const { Community, Lucia, Martin } = await Neighbors();
		await MakePost(Martin, Community.Id);
		const Open = await MakeCommunity({ Name: "Runners", Privacy: "public" });
		await Join(Martin, Open.Id);
		const Before = await GetProfile(Lucia, Martin.Id);
		expect(JSON.stringify(Before)).not.toContain("Runners");
		await UpdatePrivacy(Martin, { ShowPosts: false, ShowListings: false, ShowCommunities: true, AllowMessages: "nobody" });
		const After = await GetProfile(Lucia, Martin.Id);
		expect(After).toMatchObject({ Posts: null, Listings: null, Others: [{ Name: "Runners" }], CanMessage: false });
		await expect(ListMorePosts(Lucia, Martin.Id, new Date())).rejects.toMatchObject({ Code: "not_found" });
		const Self = await GetProfile((await LoadViewer(Martin.Id))!, Martin.Id);
		expect(Self).toMatchObject({ IsSelf: true, Hidden: { Posts: true, Listings: true, Communities: false } });
	});

	it("hides a profile from someone the person blocked and keeps an unblock page for the blocker", async () => {
		const { Lucia, Martin } = await Neighbors();
		await SetFollow(Lucia, Martin.Id, true);
		await SetBlock(Martin, Lucia.Id, true);
		await expect(GetProfile(Lucia, Martin.Id)).rejects.toMatchObject({ Code: "not_found" });
		expect(await GetProfile(Martin, Lucia.Id)).toMatchObject({ IsMinimal: true, IsBlocked: true });
		expect(await Db.select().from(Tables.UserFollows).where(eq(Tables.UserFollows.FollowerId, Lucia.Id))).toEqual([]);
		await expect(SetFollow(Lucia, Martin.Id, true)).rejects.toMatchObject({ Code: "forbidden" });
		expect((await ListIgnored(Martin)).Blocked).toMatchObject([{ Id: Lucia.Id }]);
		await SetBlock(Martin, Lucia.Id, false);
		expect((await GetProfile(Lucia, Martin.Id)).IsMinimal).toBe(false);
	});

	it("lets nobody block, mute, or follow themselves", async () => {
		const Person = await MakeUser();
		for (const Work of [SetBlock, SetMute, SetFollow]) await expect(Work(Person, Person.Id, true)).rejects.toThrow();
	});
});

describe("profile photos", () => {
	const Photograph = async (Person: Awaited<ReturnType<typeof MakeUser>>) => {
		const { Id } = await StoreImage(Person, new File([await sharp({ create: { width: 8, height: 8, channels: 3, background: "#1f6b52" } }).png().toBuffer()], "me.png"));
		await UpdateProfile(Person, { PhotoId: Id });
		return Id;
	};
	const Sees = async (Reader: Awaited<ReturnType<typeof MakeUser>> | null, Id: string) => (await ReadMedia(Id, Reader, null)) !== null;

	it("are served to neighbors and to people you write with, and to nobody else", async () => {
		const { Community, Lucia, Martin } = await Neighbors();
		const Photo = await Photograph(Martin);
		const [Stranger, Pending, Writer] = [await MakeUser(), await MakeMember(Community.Id, "member", { Status: "pending" }), await MakeUser()];
		expect([await Sees(null, Photo), await Sees(Stranger, Photo), await Sees(Pending, Photo), await Sees(Writer, Photo)]).toEqual([false, false, false, false]);
		expect([await Sees(Martin, Photo), await Sees(Lucia, Photo)]).toEqual([true, true]);
		await StartConversation(Writer, { UserId: Martin.Id, Body: "Hello" });
		expect(await Sees(Writer, Photo)).toBe(true);
	});

	it("show people who ask to join to the staff only", async () => {
		const Community = await MakeCommunity();
		const [Admin, Member, Asking] = [await MakeMember(Community.Id, "admin"), await MakeMember(Community.Id), await MakeMember(Community.Id, "member", { Status: "pending" })];
		const Photo = await Photograph(Asking);
		expect([await Sees(Admin, Photo), await Sees(Member, Photo)]).toEqual([true, false]);
	});

	it("are visible where the person appears in public, unless one blocked the other", async () => {
		const { Community, Martin } = await Neighbors();
		const Stranger = await MakeUser();
		const Photo = await Photograph(Martin);
		const Moment = { StartsAt: new Date(), EndsAt: new Date(Date.now() + 3_600_000) };
		const [Event] = await Db.insert(Tables.Events).values({ CommunityId: Community.Id, OrganizerId: Martin.Id, Title: "Coffee", Category: "gathering", ...Moment }).returning();
		expect(await Sees(Stranger, Photo)).toBe(false);
		await Db.update(Tables.Events).set({ Visibility: "public" }).where(eq(Tables.Events.Id, Event!.Id));
		expect(await Sees(Stranger, Photo)).toBe(true);
		await SetBlock(Martin, Stranger.Id, true);
		expect(await Sees(Stranger, Photo)).toBe(false);
		const Shop = (await Db.insert(Tables.Businesses).values({ Slug: `shop-${Martin.Id}`, Name: "Bakery", Category: "food" }).returning())[0]!;
		await Db.delete(Tables.Events).where(eq(Tables.Events.Id, Event!.Id));
		await Db.insert(Tables.BusinessReviews).values({ BusinessId: Shop.Id, AuthorId: Martin.Id, Rating: 5, Body: "Good bread" });
		expect([await Sees(Stranger, Photo), await Sees(await MakeUser(), Photo)]).toEqual([false, true]);
	});
});

describe("editing", () => {
	it("validates names and interests", async () => {
		const Person = await MakeUser();
		for (const Name of ["", "A", "<b>Hi</b>", "Visit www.spam.example", "x".repeat(61)]) await expect(UpdateProfile(Person, { Name })).rejects.toThrow();
		await expect(UpdateProfile(Person, { Interests: ["drones" as "pets"] })).rejects.toThrow();
		await UpdateProfile(Person, { Name: "  Žofia Kráľová ", Bio: "Hi", Interests: ["pets", "pets"] });
		expect(await LoadViewer(Person.Id)).toMatchObject({ Name: "Žofia Kráľová", Interests: ["pets"] });
	});

	it("refuses a photo that belongs to someone else", async () => {
		const [First, Second] = [await MakeUser(), await MakeUser()];
		const [Photo] = await Db.insert(Tables.Media).values({ OwnerId: First.Id, Key: `x/${crypto.randomUUID()}.webp`, Mime: "image/webp", Bytes: 1 }).returning();
		await expect(UpdateProfile(Second, { PhotoId: Photo!.Id })).rejects.toThrow();
		await UpdateProfile(First, { PhotoId: Photo!.Id });
		expect(await LoadViewer(First.Id)).toMatchObject({ Image: Photo!.Id });
		await UpdateProfile((await LoadViewer(First.Id))!, { PhotoId: null });
		expect(await LoadViewer(First.Id)).toMatchObject({ Image: null });
		expect(await Db.select().from(Tables.Media).where(eq(Tables.Media.Id, Photo!.Id))).toMatchObject([{ Scope: "private" }]);
	});

	it("keeps the replaced photo for two days, so the change can be undone", async () => {
		const Person = await MakeUser();
		const Fields = { OwnerId: Person.Id, Mime: "image/webp", Bytes: 1, CreatedAt: new Date(Date.now() - 90 * 86_400_000) };
		const [Before, After] = await Db.insert(Tables.Media).values([{ ...Fields, Key: `x/${crypto.randomUUID()}.webp` }, { ...Fields, Key: `x/${crypto.randomUUID()}.webp` }]).returning();
		const Use = async (PhotoId: string | null) => UpdateProfile((await LoadViewer(Person.Id))!, { PhotoId });
		await Use(Before!.Id);
		await Use(After!.Id);
		await RemoveOrphanedMedia();
		await Use(Before!.Id);
		expect(await LoadViewer(Person.Id)).toMatchObject({ Image: Before!.Id });
		await Db.update(Tables.Media).set({ CreatedAt: new Date(Date.now() - 3 * 86_400_000) }).where(eq(Tables.Media.Id, After!.Id));
		await RemoveOrphanedMedia();
		expect(await Db.$count(Tables.Media, eq(Tables.Media.OwnerId, Person.Id))).toBe(1);
	});

	it("removes a photo that came from Google or Apple", async () => {
		const Person = await MakeUser();
		await Db.update(Tables.user).set({ image: "https://lh3.googleusercontent.com/a" }).where(eq(Tables.user.id, Person.Id));
		await UpdateProfile((await LoadViewer(Person.Id))!, { PhotoId: null });
		expect(await LoadViewer(Person.Id)).toMatchObject({ Image: null });
	});

	it("unlinks past usage data when consent is withdrawn", async () => {
		const Person = await MakeUser({ Profile: { AnalyticsConsent: true } });
		await Db.insert(Tables.AnalyticsEvents).values({ Kind: "post", UserId: Person.Id });
		await UpdatePrivacy(Person, { AnalyticsConsent: false });
		expect(await Db.$count(Tables.AnalyticsEvents, eq(Tables.AnalyticsEvents.UserId, Person.Id))).toBe(0);
	});
});

describe("support", () => {
	it("keeps tickets private to their author and validates input", async () => {
		const [First, Second] = [await MakeUser(), await MakeUser()];
		await CreateTicket(First, { Email: "someone@else.test", Topic: "account", Body: "I cannot find the settings page." }, "test");
		const [Mine] = await ListMyTickets(First);
		expect(Mine).toMatchObject({ Topic: "account", Status: "open" });
		const [Stored] = await Db.select().from(Tables.SupportTickets).where(and(eq(Tables.SupportTickets.UserId, First.Id)));
		expect(Stored!.Email).toBe(First.Email);
		expect(await ListMyTickets(Second)).toEqual([]);
		await expect(CreateTicket(null, { Email: "nope", Topic: "account", Body: "A long enough message here." }, "test")).rejects.toThrow();
		await expect(CreateTicket(null, { Email: "a@b.test", Topic: "bogus", Body: "A long enough message here." }, "test")).rejects.toThrow();
	});

	it("gives priority only to administrators of plans that include it", async () => {
		const [Plus, Pro] = [await MakeCommunity(), await MakeCommunity()];
		const [PlusAdmin, PlusMember, ProAdmin] = [await MakeMember(Plus.Id, "admin"), await MakeMember(Plus.Id), await MakeMember(Pro.Id, "owner")];
		await Db.insert(Tables.Subscriptions).values([{ CommunityId: Plus.Id, Plan: "plus", Status: "active" }, { CommunityId: Pro.Id, Plan: "pro", Status: "active" }]);
		expect([...(await ListPriorityUserIds([PlusAdmin.Id, PlusMember.Id, ProAdmin.Id]))]).toEqual([PlusAdmin.Id]);
	});
});
