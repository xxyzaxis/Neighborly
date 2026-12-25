import { and, eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";

import { Db, Tables } from "@/server/db";
import { LoadViewer } from "@/server/session";
import { ListPriorityUserIds, CreateTicket, ListMyTickets } from "@/server/services/support";
import { GetProfile, ListIgnored, ListMorePosts, SetBlock, SetFollow, SetMute, UpdatePrivacy, UpdateProfile } from "@/server/services/profiles";

import { Join, MakeCommunity, MakeMember, MakePost, MakeUser } from "../support/factory";

async function Neighbors() {
	const Community = await MakeCommunity({ Name: "Lipová 12" });
	return { Community, Lucia: await MakeMember(Community.Id), Martin: await MakeMember(Community.Id, "member", { VerifiedAt: new Date() }) };
}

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
			expect(Object.keys(Seen).sort()).toEqual(["Id", "Image", "IsBlocked", "IsFollowing", "IsMinimal", "IsMuted", "IsSelf", "Name"]);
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
		expect(await Db.select().from(Tables.Media).where(eq(Tables.Media.Id, Photo!.Id))).toEqual([]);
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
