import { and, eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";

import { CleanCode } from "@/features/community/code";
import { Db, Tables } from "@/server/db";
import { ListMyCommunities, RequireReader } from "@/server/permissions";
import { AdmitConfirmed } from "@/server/services/admission";
import { CreateCommunity, FindCommunities, GetCommunityPage, JoinCommunity, LeaveCommunity, UpdateCommunity } from "@/server/services/communities";
import { ExportCsv, GetFirstSteps, GetOverview } from "@/server/services/community-analytics";
import { EraseContributions } from "@/server/services/departure";
import { AcceptInvitation, CreateInvitation, ImportMembers, InviteByEmail, ListInvitations, PreviewImport, PreviewInvitation } from "@/server/services/invitations";
import { DecideRequests, EndMembership, ListCommunityMembers, ListManagedMembers, SetHome, SetRole } from "@/server/services/members";
import { SanctionMember } from "@/server/services/moderation";
import { CreatePost, FindPost } from "@/server/services/posts";
import { LoadViewer } from "@/server/session";

import { MakeCommunity, MakeMember, MakePost, MakeUser } from "../support/factory";

const Seat = async (CommunityId: string, UserId: string) => (await Db.select().from(Tables.Memberships).where(and(eq(Tables.Memberships.CommunityId, CommunityId), eq(Tables.Memberships.UserId, UserId))))[0];
const Notices = (UserId: string) => Db.select().from(Tables.Notifications).where(eq(Tables.Notifications.UserId, UserId));
const Confirm = async (UserId: string) => {
	await Db.update(Tables.user).set({ emailVerified: true }).where(eq(Tables.user.id, UserId));
	await AdmitConfirmed(UserId);
	return (await LoadViewer(UserId))!;
};

describe("unconfirmed accounts", () => {
	it("wait outside private communities and come in when they confirm", async () => {
		for (const Privacy of ["private", "invite"] as const) {
			const Home = await MakeCommunity({ Privacy });
			const Admin = await MakeMember(Home.Id, "admin");
			const Code = await CreateInvitation(Admin, Home.Id, { Label: "Letter", GrantsVerified: true });
			const Person = await MakeUser({ EmailVerified: false });
			expect(await AcceptInvitation(Person, Code.Code)).toMatchObject({ Status: "pending", AwaitsEmail: true });
			await expect(ListCommunityMembers(Person, Home.Id)).rejects.toMatchObject({ Code: "forbidden" });
			expect(await ListMyCommunities(Person.Id)).toHaveLength(0);
			expect((await GetCommunityPage(Person, Home.Slug)).Request).toMatchObject({ AwaitsEmail: true });
			expect((await ListManagedMembers(Admin, Home.Id, { View: "requests" })).Rows).toHaveLength(0);
			expect((await ListManagedMembers(Admin, Home.Id, { View: "unconfirmed" })).Rows).toHaveLength(1);
			expect(await AcceptInvitation(Person, Code.Code)).toMatchObject({ Status: "pending", AwaitsEmail: true });
			await AdmitConfirmed(Person.Id);
			expect((await Seat(Home.Id, Person.Id))!.Status).toBe("pending");
			await Confirm(Person.Id);
			expect(await Seat(Home.Id, Person.Id)).toMatchObject({ Status: "active", AwaitsEmail: false, VerifiedMethod: "invitation" });
			expect((await Seat(Home.Id, Person.Id))!.VerifiedAt).not.toBeNull();
			expect((await Notices(Admin.Id)).map((Row) => Row.Template)).toContain("{name} joined {community}. Say hello.");
		}
	});

	it("are not let in by an approval alone, or by closing an open community", async () => {
		const Home = await MakeCommunity({ Privacy: "private" });
		const Owner = await MakeMember(Home.Id, "owner");
		const Person = await MakeUser({ EmailVerified: false });
		expect(await JoinCommunity(Person, Home.Id, "Flat 4")).toMatchObject({ Status: "pending", AwaitsEmail: false });
		await DecideRequests(Owner, Home.Id, [Person.Id], true, true);
		expect(await Seat(Home.Id, Person.Id)).toMatchObject({ Status: "pending", AwaitsEmail: true, VerifiedAt: null });
		await Confirm(Person.Id);
		expect(await Seat(Home.Id, Person.Id)).toMatchObject({ Status: "active", VerifiedMethod: "manual" });
		const Open = await MakeCommunity({ Privacy: "public" });
		const Founder = await MakeMember(Open.Id, "owner");
		const Early = await MakeUser({ EmailVerified: false });
		expect((await JoinCommunity(Early, Open.Id)).Status).toBe("active");
		await UpdateCommunity(Founder, Open.Id, { Privacy: "private" });
		expect(await Seat(Open.Id, Early.Id)).toMatchObject({ Status: "pending", AwaitsEmail: true });
		await UpdateCommunity(Founder, Open.Id, { Privacy: "public" });
		expect((await Seat(Open.Id, Early.Id))!.Status).toBe("active");
	});

	it("do not see private communities in search", async () => {
		const [Place] = await Db.insert(Tables.Places).values({ Name: "Skrytov", PostalCode: "99999", Region: "Test", Lat: 48.4, Lng: 17.4 }).returning();
		await MakeCommunity({ Privacy: "private", Name: "Quiet house", PlaceId: Place!.Id });
		const Names = async (IsConfirmed: boolean) => (await FindCommunities(await MakeUser({ EmailVerified: IsConfirmed }), { Query: "quiet house" })).Rows.map((Row) => Row.Name);
		expect(await Names(true)).toContain("Quiet house");
		expect(await Names(false)).not.toContain("Quiet house");
	});
});

describe("former members", () => {
	it("need approval whatever code they use, and lose the old verification", async () => {
		for (const Kind of ["removed", "moved_out"] as const) {
			const Home = await MakeCommunity({ Privacy: "private" });
			const Admin = await MakeMember(Home.Id, "admin");
			const Letter = await CreateInvitation(Admin, Home.Id, { Label: "Letter", GrantsVerified: true });
			const Person = await MakeUser();
			expect((await AcceptInvitation(Person, Letter.Code)).Status).toBe("active");
			if (Kind === "removed") await SanctionMember(Admin, Home.Id, Person.Id, { Kind: "remove_member", Reason: "Sold the flat and still argues here." });
			else await EndMembership(Admin, Home.Id, Person.Id);
			expect(await PreviewInvitation(Person, Letter.Code, "a")).toMatchObject({ NeedsApproval: true });
			expect((await AcceptInvitation(Person, Letter.Code)).Status).toBe("pending");
			expect(await Seat(Home.Id, Person.Id)).toMatchObject({ Status: "pending", VerifiedAt: null });
			expect((await ListManagedMembers(Admin, Home.Id, { View: "requests" })).Rows[0]).toMatchObject({ Former: Kind });
			await DecideRequests(Admin, Home.Id, [Person.Id], true);
			expect((await Seat(Home.Id, Person.Id))!.Status).toBe("active");
		}
	});

	it("moving out is neutral: no decision, no appeal, a friendly message", async () => {
		const Home = await MakeCommunity({ Privacy: "private" });
		const Admin = await MakeMember(Home.Id, "admin");
		const Moderator = await MakeMember(Home.Id, "moderator");
		const Person = await MakeMember(Home.Id);
		await expect(EndMembership(Moderator, Home.Id, Person.Id)).rejects.toMatchObject({ Code: "forbidden" });
		await expect(EndMembership(Admin, Home.Id, (await MakeMember(Home.Id, "owner")).Id)).rejects.toMatchObject({ Code: "forbidden" });
		await EndMembership(Admin, Home.Id, Person.Id);
		expect(await Db.select().from(Tables.ModerationActions).where(eq(Tables.ModerationActions.TargetUserId, Person.Id))).toHaveLength(0);
		expect((await Notices(Person.Id)).map((Row) => Row.Kind)).toEqual(["membership"]);
	});

	it("a declined person sees why and stays behind approval", async () => {
		const Home = await MakeCommunity({ Privacy: "private" });
		const Admin = await MakeMember(Home.Id, "admin");
		const Poster = await CreateInvitation(Admin, Home.Id, { Label: "Poster", SkipsApproval: true });
		const Person = await MakeUser();
		await JoinCommunity(Person, Home.Id, "Hello");
		await DecideRequests(Admin, Home.Id, [Person.Id], false, false, "We do not know this flat.");
		expect((await GetCommunityPage(Person, Home.Slug)).Past).toMatchObject({ Kind: "declined", Reason: "We do not know this flat." });
		expect((await AcceptInvitation(Person, Poster.Code)).Status).toBe("pending");
	});
});

describe("codes", () => {
	it("respect approval unless marked, and never verify on their own", async () => {
		const Home = await MakeCommunity({ Privacy: "private" });
		const Admin = await MakeMember(Home.Id, "admin");
		const Plain = await CreateInvitation(Admin, Home.Id, { Label: "Poster" });
		const Direct = await CreateInvitation(Admin, Home.Id, { Label: "Door", SkipsApproval: true });
		const [First, Second] = [await MakeUser(), await MakeUser()];
		expect(await PreviewInvitation(First, Plain.Code, "a")).toMatchObject({ NeedsApproval: true });
		expect((await AcceptInvitation(First, Plain.Code)).Status).toBe("pending");
		expect((await AcceptInvitation(Second, Direct.Code)).Status).toBe("active");
		expect((await Seat(Home.Id, Second.Id))!.VerifiedAt).toBeNull();
		const { Rows } = await ListManagedMembers(Admin, Home.Id, { InvitationId: Direct.Id });
		expect(Rows).toMatchObject([{ Id: Second.Id, CameWith: "Door" }]);
		await InviteByEmail(Admin, Home.Id, { Emails: "friend@post.test" });
		const Mailed = (await ListInvitations(Admin, Home.Id, 0, "friend")).Rows;
		expect(Mailed).toHaveLength(1);
		expect((await AcceptInvitation(await MakeUser(), Mailed[0]!.Code)).Status).toBe("active");
	});

	it("are read with diacritics, spaces, lower case, and as links", () => {
		for (const Text of ["LIPOVÁ12", "lipova 12", "lipová-12", "https://x.test/join/LIPOVA12"]) expect(CleanCode(Text)).toBe("LIPOVA12");
	});
});

describe("flat and entrance", () => {
	it("come from joining, import, or staff, and are seen only by staff and the person", async () => {
		const Home = await MakeCommunity({ Privacy: "private" });
		await Db.insert(Tables.Subscriptions).values({ CommunityId: Home.Id, Plan: "pro", Status: "active" });
		const Admin = await MakeMember(Home.Id, "admin");
		const Neighbor = await MakeMember(Home.Id);
		const Person = await MakeUser();
		await JoinCommunity(Person, Home.Id, "", { Flat: " 7 ", Entrance: "Vchod A" });
		await DecideRequests(Admin, Home.Id, [Person.Id], true);
		expect(await Seat(Home.Id, Person.Id)).toMatchObject({ Flat: "7", Entrance: "A" });
		expect(JSON.stringify(await ListCommunityMembers(Neighbor, Home.Id))).not.toContain("Entrance");
		expect((await GetCommunityPage(Person, Home.Slug)).Member).toMatchObject({ Flat: "7", Entrance: "A" });
		await expect(SetHome(Neighbor, Home.Id, Person.Id, { Flat: "8" })).rejects.toMatchObject({ Code: "forbidden" });
		await SetHome(Admin, Home.Id, Neighbor.Id, { Flat: "12", Entrance: "B" });
		expect((await ListManagedMembers(Admin, Home.Id, { Query: "12" })).Rows.map((Row) => Row.Id)).toEqual([Neighbor.Id]);
		const Csv = "Meno;Byt;Vchod;E-mail\nJana;3;C;jana@post.test\nPeter;4;C;\nJana;3;C;JANA@post.test\n";
		expect(await PreviewImport(Admin, Home.Id, Csv)).toMatchObject({ Total: 1, HasHomes: true, Skipped: [{ Line: 3, Reason: "no_email" }, { Line: 4, Reason: "duplicate" }] });
		expect(await ImportMembers(Admin, Home.Id, { Csv, HasPermission: true })).toEqual({ Sent: 1, Skipped: 0, Unreadable: 2 });
		const Code = (await ListInvitations(Admin, Home.Id, 0, "jana")).Rows[0]!.Code;
		const Jana = await MakeUser({ Name: "Jana" });
		await AcceptInvitation(Jana, Code);
		expect(await Seat(Home.Id, Jana.Id)).toMatchObject({ Flat: "3", Entrance: "C", Status: "active" });
		expect((await ExportCsv(Admin, Home.Id, "members")).Body).toContain("Jana,3,C,member");
	});
});

describe("founders", () => {
	it("hear about the first ten joins one by one, then once a day", async () => {
		const Home = await MakeCommunity({ Privacy: "public" });
		const Owner = await MakeMember(Home.Id, "owner");
		for (let Index = 0; Index < 13; Index++) await JoinCommunity(await MakeUser(), Home.Id);
		const Told = await Notices(Owner.Id);
		expect(Told).toHaveLength(11);
		expect(Told.filter((Row) => Row.GroupKey!.startsWith("joins:")).map((Row) => Row.Params.n)).toEqual(["13"]);
	});

	it("get a checklist that ticks only real work", async () => {
		const Founder = await MakeUser();
		const [Place] = await Db.insert(Tables.Places).values({ Name: "Zaciatok", PostalCode: "99998", Region: "Test", Lat: 48.4, Lng: 17.4 }).returning();
		const { Id } = await CreateCommunity(Founder, { Kind: "building", Name: "Prva 1", PlaceId: Place!.Id, Privacy: "public", WelcomeMessage: "Welcome", Starters: [{ Category: "announcement", Title: "Welcome", Body: "Hello" }] });
		const Code = await CreateInvitation(Founder, Id, { Label: "First neighbors" });
		const Done = async () => (await GetOverview(Founder, Id)).Checklist.filter((Item) => Item.IsDone).map((Item) => Item.Key);
		expect(await Done()).toEqual([]);
		expect(await GetFirstSteps(Founder, [Id])).toMatchObject({ Members: 1, Next: "description" });
		const Neighbor = await MakeUser();
		await AcceptInvitation(Neighbor, Code.Code);
		await CreatePost(Founder, { Kind: "announcement", CommunityId: Id, Title: "Water off", Body: "Tuesday" });
		const Hello = await MakePost(Neighbor, Id);
		await Db.insert(Tables.Comments).values({ PostId: Hello.Id, AuthorId: Founder.Id, Body: "Welcome" });
		expect(await Done()).toEqual(["welcome", "invite", "announcement"]);
		expect(await GetFirstSteps(Neighbor, [Id])).toBeNull();
	});
});

describe("leaving", () => {
	it("ends what is running and lets the person keep or delete the rest", async () => {
		const Home = await MakeCommunity({ Privacy: "private" });
		const Neighbor = await MakeMember(Home.Id);
		const Person = await MakeMember(Home.Id);
		const Post = await MakePost(Person, Home.Id);
		const Theirs = await MakePost(Neighbor, Home.Id, { CommentCount: 1 });
		await Db.insert(Tables.Comments).values({ PostId: Theirs.Id, AuthorId: Person.Id, Body: "Me too" });
		const [Listing] = await Db.insert(Tables.Listings).values({ CommunityId: Home.Id, SellerId: Person.Id, Type: "free", Title: "Chair", Category: "home", ExpiresAt: new Date(Date.now() + 1e9) }).returning();
		const [Help] = await Db.insert(Tables.HelpRequests).values({ CommunityId: Home.Id, AuthorId: Person.Id, Title: "Ladder", Category: "other" }).returning();
		const [Event] = await Db.insert(Tables.Events).values({ CommunityId: Home.Id, OrganizerId: Neighbor.Id, Title: "Punch", Capacity: 1, StartsAt: new Date(Date.now() + 1e8), EndsAt: new Date(Date.now() + 2e8) }).returning();
		const Waiting = await MakeMember(Home.Id);
		await Db.insert(Tables.EventAttendees).values([{ EventId: Event!.Id, UserId: Person.Id, Status: "going" }, { EventId: Event!.Id, UserId: Waiting.Id, Status: "waitlist" }]);
		await LeaveCommunity(Person, Home.Id);
		expect((await Db.select().from(Tables.Listings).where(eq(Tables.Listings.Id, Listing!.Id)))[0]!.Status).toBe("expired");
		expect((await Db.select().from(Tables.HelpRequests).where(eq(Tables.HelpRequests.Id, Help!.Id)))[0]!.Status).toBe("cancelled");
		expect(await Db.select().from(Tables.EventAttendees).where(eq(Tables.EventAttendees.EventId, Event!.Id))).toMatchObject([{ UserId: Waiting.Id, Status: "going" }]);
		expect((await FindPost(Person, Post.Id)).IsMine).toBe(true);
		await expect(RequireReader(Person, { CommunityId: Home.Id, AuthorId: Neighbor.Id })).rejects.toMatchObject({ Code: "not_found" });
		expect((await GetCommunityPage(Person, Home.Slug)).Left).toEqual({ Posts: 1, Comments: 1 });
		await EraseContributions(Person, Home.Id);
		await expect(FindPost(Neighbor, Post.Id)).rejects.toMatchObject({ Code: "not_found" });
		expect((await Db.select().from(Tables.Posts).where(eq(Tables.Posts.Id, Theirs.Id)))[0]).toMatchObject({ CommentCount: 0, DeletedAt: null });
	});

	it("keeps the way back for staff roles closed", async () => {
		const Home = await MakeCommunity({ Privacy: "private" });
		const Owner = await MakeMember(Home.Id, "owner");
		const Helper = await MakeMember(Home.Id, "moderator");
		await EndMembership(Owner, Home.Id, Helper.Id);
		await expect(SetRole(Owner, Home.Id, Helper.Id, "moderator")).rejects.toMatchObject({ Code: "not_found" });
	});
});
