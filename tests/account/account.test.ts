import { readFileSync } from "node:fs";

import { hashPassword, verifyPassword } from "better-auth/crypto";
import { eq, sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";

import { SafeNext } from "@/features/account/next";
import { Auth } from "@/server/auth";
import { Db, Tables } from "@/server/db";
import { AcceptTerms, ChangePassword, DeleteAccount, FinishOnboarding, ListSessions, ListSubscriptions, ParseRegistration, PlanDeletion, RemoveConnection, RevokeSession } from "@/server/services/account";
import { JoinCommunity, LeaveCommunity } from "@/server/services/communities";
import { StartExport } from "@/server/services/export";
import { LoadViewer, type Viewer } from "@/server/session";

import { MakeCommunity, MakeMember, MakePost, MakeUser } from "../support/factory";

async function GivePassword(Person: Viewer, Password = "correct horse battery") {
	await Db.insert(Tables.account).values({ id: crypto.randomUUID(), accountId: Person.Id, providerId: "credential", userId: Person.Id, password: await hashPassword(Password) });
	return Password;
}

async function GiveSession(Person: Viewer, MinutesAgo = 0) {
	const Id = crypto.randomUUID();
	await Db.insert(Tables.session).values({ id: Id, token: crypto.randomUUID(), userId: Person.Id, expiresAt: new Date(Date.now() + 86_400_000), createdAt: new Date(Date.now() - MinutesAgo * 60_000), userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X) Version/19.0 Mobile Safari/604.1" });
	return Id;
}

const ReadExport = async (Person: Viewer) => JSON.parse(await new Response(await StartExport(Person)).text());

describe("safe redirects", () => {
	it("accepts only internal paths", () => {
		for (const Bad of ["https://evil.test", "//evil.test", "/\\evil.test", "/\t/evil.test", "javascript:alert(1)", "/api/auth/sign-out", "/login?next=/x", "home", undefined, ["/a"], "/a\\b"]) expect(SafeNext(Bad)).toBe("/home");
		expect(SafeNext("/join/LIPOVA12?x=1#top")).toBe("/join/LIPOVA12?x=1#top");
	});
});

describe("registration", () => {
	const Valid = { Name: "Martin Hudák", Email: " Martin@Example.test ", Password: "a longer password", IsAdult: true, HasAccepted: true };

	it("needs age, terms, and a decent password", () => {
		expect(ParseRegistration(Valid).Email).toBe("martin@example.test");
		for (const Change of [{ IsAdult: false }, { HasAccepted: false }, { Password: "short" }, { Password: "aaaaaaaaaaaaaa" }, { Password: "xmartinx1234" }, { Email: "nope" }, { Name: "" }]) expect(() => ParseRegistration({ ...Valid, ...Change })).toThrow();
	});

	it("answers the same way for a new and an existing email, and tells the owner", async () => {
		const Body = { name: "Someone", email: `${crypto.randomUUID()}@example.test`, password: "a longer password" };
		const First = await Auth.api.signUpEmail({ body: Body, headers: new Headers({ cookie: "language=sk" }) });
		const Again = await Auth.api.signUpEmail({ body: Body, headers: new Headers() });
		expect([First.token, Again.token]).toEqual([null, null]);
		expect(Object.keys(First.user).sort()).toEqual(Object.keys(Again.user).sort());
		expect((await LoadViewer(First.user.id))?.Language).toBe("sk");
		const Mails = await Db.select().from(Tables.EmailOutbox).where(eq(Tables.EmailOutbox.ToAddress, Body.email));
		expect(Mails).toHaveLength(2);
		expect(Mails.filter((Mail) => Mail.Text.includes("/verify-email?token="))).toHaveLength(1);
	});

	it("closes the endpoints that would skip our checks", async () => {
		for (const Path of ["sign-up/email", "update-user", "change-email", "change-password"]) {
			const Response = await Auth.handler(new Request(`http://localhost:3000/api/auth/${Path}`, { method: "POST", headers: { "content-type": "application/json", origin: "http://localhost:3000" }, body: "{}" }));
			expect(Response.status, Path).toBe(404);
		}
	});

	it("finishes onboarding only after the terms are accepted", async () => {
		const Person = await MakeUser({ Profile: { OnboardedAt: null } });
		await expect(FinishOnboarding(Person)).rejects.toThrow();
		await expect(AcceptTerms(Person, { IsAdult: false, HasAccepted: true })).rejects.toThrow();
		await AcceptTerms(Person, { IsAdult: true, HasAccepted: true });
		await FinishOnboarding(Person);
		expect((await LoadViewer(Person.Id))?.OnboardedAt).toBeInstanceOf(Date);
	});
});

describe("security settings", () => {
	it("changes the password only with the current one and signs out other devices", async () => {
		const Person = await MakeUser();
		const Old = await GivePassword(Person);
		const [Here, Elsewhere] = [await GiveSession(Person), await GiveSession(Person)];
		await expect(ChangePassword(Person, { SessionId: Here, Password: "wrong password" }, "another good one")).rejects.toMatchObject({ Field: "Password" });
		await expect(ChangePassword(Person, { SessionId: Here, Password: Old }, "short")).rejects.toMatchObject({ Field: "NewPassword" });
		await ChangePassword(Person, { SessionId: Here, Password: Old }, "another good one");
		const [Stored] = await Db.select().from(Tables.account).where(eq(Tables.account.userId, Person.Id));
		expect(await verifyPassword({ hash: Stored!.password!, password: "another good one" })).toBe(true);
		const Left = await ListSessions(Person, Here);
		expect(Left).toMatchObject([{ Id: Here, IsCurrent: true, System: "iPhone", Browser: "Safari" }]);
		expect(Left.some((Row) => Row.Id === Elsewhere)).toBe(false);
	});

	it("limits password guessing", async () => {
		const Person = await MakeUser();
		await GivePassword(Person);
		const SessionId = await GiveSession(Person);
		for (let Attempt = 0; Attempt < 8; Attempt++) await expect(ChangePassword(Person, { SessionId, Password: "nope nope nope" }, "another good one")).rejects.toThrow();
		await expect(DeleteAccount(Person, { SessionId, Password: "nope nope nope" })).rejects.toMatchObject({ Code: "rate_limited" });
	});

	it("asks people without a password for a fresh session", async () => {
		const Person = await MakeUser();
		await Db.insert(Tables.account).values({ id: `google-${Person.Id}`, accountId: "1", providerId: "google", userId: Person.Id });
		const [Stale, Fresh] = [await GiveSession(Person, 60), await GiveSession(Person)];
		await expect(ChangePassword(Person, { SessionId: Stale }, "another good one")).rejects.toMatchObject({ Code: "forbidden" });
		await expect(RemoveConnection(Person, `google-${Person.Id}`, { SessionId: Fresh })).rejects.toMatchObject({ Code: "conflict" });
		await ChangePassword(Person, { SessionId: Fresh }, "another good one");
		await RemoveConnection(Person, `google-${Person.Id}`, { SessionId: Fresh, Password: "another good one" });
	});

	it("does not revoke another person's session", async () => {
		const [First, Second] = [await MakeUser(), await MakeUser()];
		const Theirs = await GiveSession(Second);
		await expect(RevokeSession(First, Theirs)).rejects.toMatchObject({ Code: "not_found" });
	});
});

describe("export", () => {
	it("contains the person's data and nobody else's private data", async () => {
		const Community = await MakeCommunity();
		const [Person, Other] = [await MakeMember(Community.Id), await MakeMember(Community.Id)];
		await GivePassword(Person);
		await MakePost(Person, Community.Id, { Body: "Mine \"quoted\"\nline" });
		await MakePost(Other, Community.Id, { Body: "Not mine" });
		const [Room] = await Db.insert(Tables.Conversations).values({ PairKey: `${Person.Id}:${Other.Id}` }).returning();
		await Db.insert(Tables.ConversationMembers).values([Person, Other].map((One) => ({ ConversationId: Room!.Id, UserId: One.Id })));
		await Db.insert(Tables.Messages).values([{ ConversationId: Room!.Id, SenderId: Person.Id, Body: "from me" }, { ConversationId: Room!.Id, SenderId: Other.Id, Body: "from them" }]);
		const Data = await ReadExport(Person);
		expect(Data.account[0].email).toBe(Person.Email);
		expect(Data.posts).toHaveLength(1);
		expect(Data.posts[0].body).toBe("Mine \"quoted\"\nline");
		expect(Data.messagesSent).toMatchObject([{ body: "from me" }]);
		const Text = JSON.stringify(Data);
		for (const Secret of ["Not mine", "from them", Other.Email, "\"password\"", "\"token\""]) expect(Text).not.toContain(Secret);
	});

	it("lists a community the person left when something of theirs is still there", async () => {
		const [Kept, Empty] = [await MakeCommunity({ Name: "Old house", Privacy: "public" }), await MakeCommunity({ Privacy: "public" })];
		const Person = await MakeMember(Kept.Id);
		await JoinCommunity(Person, Empty.Id);
		await MakePost(Person, Kept.Id, { Body: "Still here" });
		for (const Community of [Kept, Empty]) await LeaveCommunity(Person, Community.Id);
		expect((await ReadExport(Person)).communitiesYouLeft).toMatchObject([{ community: "Old house", kind: "left" }]);
	});

	it("has a place for every table that knows the person", async () => {
		const Source = readFileSync("src/server/services/export.ts", "utf8");
		const Known = await Db.execute<{ name: string }>(sql`select distinct tc.table_name as name from information_schema.table_constraints tc join information_schema.constraint_column_usage u using (constraint_name, constraint_schema) where tc.constraint_type = 'FOREIGN KEY' and u.table_name = 'user' and tc.table_schema = 'public'`);
		expect(Known.rows.map((Row) => Row.name).filter((Name) => !new RegExp(`(from|join) ${Name}\\b`).test(Source))).toEqual([]);
	});

	it("includes event answers, bookings, and the flat", async () => {
		const Community = await MakeCommunity();
		const Person = await MakeMember(Community.Id, "member", { Flat: "14" });
		const [Event] = await Db.insert(Tables.Events).values({ CommunityId: Community.Id, Title: "Picnic", StartsAt: new Date(), EndsAt: new Date(Date.now() + 3_600_000) }).returning();
		await Db.insert(Tables.EventAttendees).values({ EventId: Event!.Id, UserId: Person.Id, Status: "going" });
		const [Room] = await Db.insert(Tables.Facilities).values({ CommunityId: Community.Id, Name: "Laundry" }).returning();
		await Db.insert(Tables.FacilityBookings).values({ FacilityId: Room!.Id, UserId: Person.Id, StartsAt: new Date(), EndsAt: new Date(Date.now() + 3_600_000) });
		expect(await ReadExport(Person)).toMatchObject({ memberships: [{ flat: "14" }], eventResponses: [{ title: "Picnic", status: "going" }], facilityBookings: [{ facility: "Laundry" }] });
	});

	it("streams more than one page and is rate limited", async () => {
		const Community = await MakeCommunity();
		const Person = await MakeMember(Community.Id);
		await Db.insert(Tables.Posts).values(Array.from({ length: 1201 }, (_Unused, Position) => ({ CommunityId: Community.Id, AuthorId: Person.Id, Body: `Post ${Position}` })));
		const Data = await ReadExport(Person);
		expect(new Set(Data.posts.map((Post: { id: string }) => Post.id)).size).toBe(1201);
		for (let Attempt = 0; Attempt < 4; Attempt++) await (await StartExport(Person)).cancel();
		await expect(StartExport(Person)).rejects.toMatchObject({ Code: "rate_limited" });
	});
});

describe("deletion", () => {
	it("stops when the person is the only owner of a community with members, and works after a handover", async () => {
		const Community = await MakeCommunity({ Name: "Orphanage" });
		const Owner = await MakeMember(Community.Id, "owner");
		const Member = await MakeMember(Community.Id);
		const Proof = { SessionId: await GiveSession(Owner) };
		expect((await PlanDeletion(Owner)).Blockers).toMatchObject([{ Kind: "community", Name: "Orphanage", Href: `/c/${Community.Slug}/manage/members` }]);
		await expect(DeleteAccount(Owner, Proof)).rejects.toMatchObject({ Code: "conflict" });
		await Db.update(Tables.Memberships).set({ Role: "owner" }).where(eq(Tables.Memberships.UserId, Member.Id));
		await DeleteAccount(Owner, Proof);
		expect(await LoadViewer(Owner.Id)).toBeNull();
	});

	it("stops while a paid plan is running and allows one that is already cancelled", async () => {
		const Community = await MakeCommunity();
		const Owner = await MakeMember(Community.Id, "owner");
		const [Row] = await Db.insert(Tables.Subscriptions).values({ CommunityId: Community.Id, Plan: "pro", Status: "active", StripeSubscriptionId: `sub_${crypto.randomUUID()}`, BilledBy: Owner.Id }).returning();
		expect((await PlanDeletion(Owner)).Blockers).toMatchObject([{ Kind: "subscription" }]);
		expect(await ListSubscriptions(Owner)).toMatchObject([{ Plan: "pro", IsPayer: true }]);
		await Db.update(Tables.Subscriptions).set({ CancelAtPeriodEnd: true }).where(eq(Tables.Subscriptions.Id, Row!.Id));
		const Plan = await PlanDeletion(Owner);
		expect(Plan.Blockers).toEqual([]);
		expect(Plan.ClosingCommunities).toMatchObject([{ Id: Community.Id }]);
	});

	it("erases content, keeps official notices without a name, and leaves counters right", async () => {
		const Community = await MakeCommunity();
		const Person = await MakeMember(Community.Id, "admin");
		const Friend = await MakeMember(Community.Id, "owner");
		const Mine = await MakePost(Person, Community.Id, { Title: "Bike", Body: "My private story" });
		const Official = await MakePost(Person, Community.Id, { Body: "Water off on Tuesday", IsOfficial: true });
		const Theirs = await MakePost(Friend, Community.Id, { CommentCount: 2, ReactionCount: 1 });
		await Db.insert(Tables.Comments).values([{ PostId: Theirs.Id, AuthorId: Person.Id, Body: "my words" }, { PostId: Theirs.Id, AuthorId: Friend.Id, Body: "reply" }]);
		await Db.insert(Tables.Reactions).values({ PostId: Theirs.Id, UserId: Person.Id });
		const [Business] = await Db.insert(Tables.Businesses).values({ Slug: `b-${Person.Id}`, Name: "Bakery", Category: "food", RatingSum: 9, RatingCount: 2 }).returning();
		await Db.insert(Tables.BusinessReviews).values({ BusinessId: Business!.Id, AuthorId: Person.Id, Rating: 4, Body: "Nice" });
		const [Event] = await Db.insert(Tables.Events).values({ CommunityId: Community.Id, OrganizerId: Person.Id, Title: "Picnic", StartsAt: new Date(Date.now() + 86_400_000), EndsAt: new Date(Date.now() + 90_000_000) }).returning();
		await Db.insert(Tables.EventAttendees).values({ EventId: Event!.Id, UserId: Friend.Id, Status: "going" });
		const [Room] = await Db.insert(Tables.Conversations).values({ PairKey: `${Person.Id}:${Friend.Id}` }).returning();
		await Db.insert(Tables.Messages).values({ ConversationId: Room!.Id, SenderId: Person.Id, Body: "See you there" });
		expect((await PlanDeletion(Person)).Events).toMatchObject([{ Title: "Picnic" }]);
		await DeleteAccount(Person, { SessionId: await GiveSession(Person) });
		const Read = async (Id: string) => (await Db.select().from(Tables.Posts).where(eq(Tables.Posts.Id, Id)))[0]!;
		expect(await Read(Mine.Id)).toMatchObject({ Title: "", Body: "", AuthorId: null });
		expect((await Read(Mine.Id)).DeletedAt).not.toBeNull();
		expect(await Read(Official.Id)).toMatchObject({ Body: "Water off on Tuesday", AuthorId: null, DeletedAt: null });
		expect(await Read(Theirs.Id)).toMatchObject({ CommentCount: 1, ReactionCount: 0 });
		expect((await Db.select().from(Tables.Comments).where(eq(Tables.Comments.PostId, Theirs.Id))).map((Row) => Row.Body).sort()).toEqual(["", "reply"]);
		expect((await Db.select().from(Tables.Businesses).where(eq(Tables.Businesses.Id, Business!.Id)))[0]).toMatchObject({ RatingSum: 5, RatingCount: 1 });
		expect((await Db.select().from(Tables.Events).where(eq(Tables.Events.Id, Event!.Id)))[0]!.CancelledAt).not.toBeNull();
		expect(await Db.select().from(Tables.Notifications).where(eq(Tables.Notifications.UserId, Friend.Id))).toMatchObject([{ Kind: "event", ActorId: null }]);
		expect((await Db.select().from(Tables.Messages).where(eq(Tables.Messages.ConversationId, Room!.Id)))[0]).toMatchObject({ Body: "See you there", SenderId: null });
		expect(await Db.select().from(Tables.session).where(eq(Tables.session.userId, Person.Id))).toEqual([]);
	});
});
