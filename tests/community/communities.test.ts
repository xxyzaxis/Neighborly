import { and, eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";

import { Db, Tables } from "@/server/db";
import { ChangeAnnouncement, CloseCommunity, CreateCommunity, FindCommunities, GetCommunityPage, GetManagedCommunity, JoinCommunity, LeaveCommunity, ListAnnouncements, ListNotices, PublishToMany, SetMuted, UpdateCommunity } from "@/server/services/communities";
import { ComputeHealth, ExportCsv, GetAnalytics, GetOverview, ListAudit, ToCsv } from "@/server/services/community-analytics";
import { AcceptInvitation, CreateInvitation, GetPersonalInvitation, ImportMembers, InviteByEmail, ListInvitations, PreviewInvitation, ReadImport, RevokeInvitation } from "@/server/services/invitations";
import { DecideRequests, GetMemberHistory, HandOver, ListCommunityMembers, ListManagedMembers, SetRole, SetVerified } from "@/server/services/members";
import { SanctionMember } from "@/server/services/moderation";

import { Join, MakeCommunity, MakeMember, MakePost, MakeUser } from "../support/factory";

const Seat = async (CommunityId: string, UserId: string) => (await Db.select().from(Tables.Memberships).where(and(eq(Tables.Memberships.CommunityId, CommunityId), eq(Tables.Memberships.UserId, UserId))))[0];
const Upgrade = (CommunityId: string, Plan = "pro") => Db.insert(Tables.Subscriptions).values({ CommunityId, Plan, Status: "active" });
const MakePlace = async (Name: string, Lat = 48.15, Lng = 17.17) => (await Db.insert(Tables.Places).values({ Name, PostalCode: Math.random().toString().slice(2, 8), Region: "Test", Lat, Lng }).returning())[0]!;

describe("communities", () => {
	it("creates a community with an owner, starter posts, and a unique address", async () => {
		const Founder = await MakeUser();
		const Place = await MakePlace("Žltá Lehota", 48.123456, 17.123456);
		const Input = { Kind: "building" as const, Name: "Žltá 7", PlaceId: Place.Id, Privacy: "private" as const, Starters: [{ Category: "announcement" as const, Title: "Welcome", Body: "Hello" }] };
		const First = await CreateCommunity(Founder, Input);
		const Second = await CreateCommunity(Founder, { ...Input, Description: "The other house with this name." });
		expect(First.Slug).toBe("zlta-7");
		expect(Second.Slug).not.toBe(First.Slug);
		expect((await Seat(First.Id, Founder.Id))!.Role).toBe("owner");
		const [Saved] = await Db.select().from(Tables.Communities).where(eq(Tables.Communities.Id, First.Id));
		expect(Saved!.Lat).toBe(48.123);
		expect((await ListNotices(Founder, First.Id)).Rows).toHaveLength(1);
		await expect(CreateCommunity(Founder, { ...Input, PlaceId: null })).rejects.toMatchObject({ Field: "PlaceId" });
		await expect(CreateCommunity(await MakeUser({ EmailVerified: false }), Input)).rejects.toMatchObject({ Code: "forbidden" });
	});

	it("shows outsiders only the public card and hides invite-only communities completely", async () => {
		const Place = await MakePlace("Testovce");
		const Outsider = await MakeUser({ Profile: { PlaceId: Place.Id } });
		const Private = await MakeCommunity({ Privacy: "private", Name: "Private house", PlaceId: Place.Id, Rules: "Secret rules", WelcomeMessage: "Secret welcome" });
		const Hidden = await MakeCommunity({ Privacy: "invite", Name: "Hidden house", PlaceId: Place.Id });
		const Page = await GetCommunityPage(Outsider, Private.Slug);
		expect(Page.Member).toBeNull();
		expect(JSON.stringify(Page)).not.toContain("Secret");
		await expect(GetCommunityPage(Outsider, Hidden.Slug)).rejects.toMatchObject({ Code: "not_found" });
		await expect(JoinCommunity(Outsider, Hidden.Id)).rejects.toMatchObject({ Code: "not_found" });
		const Names = async (Query: string) => (await FindCommunities(Outsider, { Query })).Rows.map((Row) => Row.Name);
		expect(await Names("")).toContain("Private house");
		expect(await Names("privat hous")).toContain("Private house");
		expect(await Names("hidden")).not.toContain("Hidden house");
		await expect(ListCommunityMembers(Outsider, Private.Id)).rejects.toMatchObject({ Code: "forbidden" });
		await expect(ListNotices(Outsider, Private.Id)).rejects.toMatchObject({ Code: "forbidden" });
		await expect(GetManagedCommunity(Outsider, Private.Slug)).rejects.toMatchObject({ Code: "not_found" });
		await expect(GetManagedCommunity(await MakeMember(Private.Id), Private.Slug)).rejects.toMatchObject({ Code: "not_found" });
	});

	it("joins public communities at once and asks for approval in private ones", async () => {
		const Public = await MakeCommunity({ Privacy: "public" });
		const Private = await MakeCommunity({ Privacy: "private" });
		const Admin = await MakeMember(Private.Id, "admin");
		const Person = await MakeUser();
		expect((await JoinCommunity(Person, Public.Id)).Status).toBe("active");
		expect((await JoinCommunity(Person, Private.Id, "Flat 4")).Status).toBe("pending");
		await JoinCommunity(Person, Private.Id, "Flat 4");
		expect(await Db.select().from(Tables.Notifications).where(eq(Tables.Notifications.UserId, Admin.Id))).toHaveLength(1);
		await expect(DecideRequests(Person, Private.Id, [Person.Id], true)).rejects.toMatchObject({ Code: "forbidden" });
		await DecideRequests(Admin, Private.Id, [Person.Id], true, true);
		expect(await Seat(Private.Id, Person.Id)).toMatchObject({ Status: "active", VerifiedMethod: "manual" });
		await expect(DecideRequests(Admin, Private.Id, [Person.Id], false)).rejects.toMatchObject({ Code: "conflict" });
		await SetMuted(Person, Private.Id, true);
		expect((await Seat(Private.Id, Person.Id))!.Muted).toBe(true);
	});

	it("verifies by email domain only when the email is confirmed", async () => {
		const Private = await MakeCommunity({ Privacy: "private" });
		const Owner = await MakeMember(Private.Id, "owner");
		await expect(UpdateCommunity(Owner, Private.Id, { Domains: ["gmail.com"] })).rejects.toMatchObject({ Field: "Domains" });
		await UpdateCommunity(Owner, Private.Id, { Domains: ["@Example.test"] });
		expect((await JoinCommunity(await MakeUser({ EmailVerified: false }), Private.Id)).Status).toBe("pending");
		const Known = await MakeUser();
		expect((await JoinCommunity(Known, Private.Id)).Status).toBe("active");
		expect((await Seat(Private.Id, Known.Id))!.VerifiedMethod).toBe("email_domain");
	});

	it("does not let the last owner leave, and hands over cleanly", async () => {
		const { Id } = await MakeCommunity();
		const Owner = await MakeMember(Id, "owner");
		const Next = await MakeMember(Id);
		await expect(LeaveCommunity(Owner, Id)).rejects.toMatchObject({ Code: "conflict" });
		await expect(SetRole(Owner, Id, Owner.Id, "member")).rejects.toMatchObject({ Code: "conflict" });
		await expect(HandOver(Next, Id, Next.Id)).rejects.toMatchObject({ Code: "forbidden" });
		await HandOver(Owner, Id, Next.Id);
		expect((await Seat(Id, Next.Id))!.Role).toBe("owner");
		expect((await Seat(Id, Owner.Id))!.Role).toBe("admin");
		await LeaveCommunity(Owner, Id);
		expect(await Seat(Id, Owner.Id)).toBeUndefined();
	});

	it("keeps branding behind the plan and privacy with the owner", async () => {
		const { Id, Name } = await MakeCommunity({ Privacy: "private" });
		const Owner = await MakeMember(Id, "owner");
		const Admin = await MakeMember(Id, "admin");
		await expect(UpdateCommunity(await MakeMember(Id, "moderator"), Id, { Description: "New" })).rejects.toMatchObject({ Code: "forbidden" });
		await expect(UpdateCommunity(Admin, Id, { Privacy: "public" })).rejects.toMatchObject({ Code: "forbidden" });
		await expect(UpdateCommunity(Owner, Id, { Accent: "plum" })).rejects.toMatchObject({ Code: "upgrade_required" });
		await UpdateCommunity(Admin, Id, { Description: "New", Accent: "green" });
		await Upgrade(Id);
		await expect(UpdateCommunity(Owner, Id, { Shortcuts: [{ Label: "Bad", Url: "javascript:alert(1)" }] })).rejects.toThrow("https");
		await expect(UpdateCommunity(Owner, Id, { Shortcuts: [{ Label: "Bad", Url: "//evil.test" }] })).rejects.toThrow("https");
		await UpdateCommunity(Owner, Id, { Accent: "plum", Shortcuts: [{ Label: "Manager", Url: "https://example.com" }] });
		await expect(CloseCommunity(Owner, Id, Name)).rejects.toMatchObject({ Code: "conflict" });
		await Db.delete(Tables.Subscriptions).where(eq(Tables.Subscriptions.CommunityId, Id));
		await expect(CloseCommunity(Owner, Id, "wrong")).rejects.toMatchObject({ Field: "Name" });
		await CloseCommunity(Owner, Id, Name);
		await expect(JoinCommunity(await MakeUser(), Id)).rejects.toMatchObject({ Code: "not_found" });
	});
});

describe("roles", () => {
	it("follows rank and plan limits", async () => {
		const { Id } = await MakeCommunity();
		const Owner = await MakeMember(Id, "owner");
		const Admin = await MakeMember(Id, "admin");
		const Moderator = await MakeMember(Id, "moderator");
		const Member = await MakeMember(Id);
		await expect(SetRole(Moderator, Id, Member.Id, "moderator")).rejects.toMatchObject({ Code: "forbidden" });
		await expect(SetRole(Member, Id, Member.Id, "owner")).rejects.toMatchObject({ Code: "forbidden" });
		await expect(SetRole(Moderator, Id, Moderator.Id, "admin")).rejects.toMatchObject({ Code: "forbidden" });
		await expect(SetRole(Admin, Id, Member.Id, "admin")).rejects.toMatchObject({ Code: "forbidden" });
		await expect(SetRole(Admin, Id, Owner.Id, "member")).rejects.toMatchObject({ Code: "forbidden" });
		await expect(SetRole(Owner, Id, Member.Id, "admin")).rejects.toMatchObject({ Code: "upgrade_required", Params: { n: 2 } });
		await SetRole(Admin, Id, Member.Id, "moderator");
		await SetRole(Admin, Id, (await MakeMember(Id)).Id, "moderator");
		await expect(SetRole(Admin, Id, (await MakeMember(Id)).Id, "moderator")).rejects.toMatchObject({ Code: "upgrade_required" });
		await Upgrade(Id);
		await SetRole(Owner, Id, Member.Id, "admin");
		await SetRole(Admin, Id, Admin.Id, "member");
		expect((await Seat(Id, Admin.Id))!.Role).toBe("member");
		await expect(SetVerified(Moderator, Id, Moderator.Id, true)).rejects.toMatchObject({ Code: "forbidden" });
		await SetVerified(Moderator, Id, Admin.Id, true);
	});

	it("does not exceed the limit when two promotions race", async () => {
		const { Id } = await MakeCommunity();
		const Owner = await MakeMember(Id, "owner");
		const People = [await MakeMember(Id), await MakeMember(Id), await MakeMember(Id)];
		const Outcomes = await Promise.allSettled(People.map((Person) => SetRole(Owner, Id, Person.Id, "admin")));
		expect(Outcomes.filter((Outcome) => Outcome.status === "fulfilled")).toHaveLength(1);
	});

	it("lists members without private data and respects blocks", async () => {
		const { Id } = await MakeCommunity();
		const Admin = await MakeMember(Id, "admin");
		const Person = await MakeMember(Id);
		const Blocked = await MakeMember(Id);
		await Db.insert(Tables.Blocks).values({ BlockerId: Blocked.Id, BlockedId: Person.Id });
		const { Rows } = await ListCommunityMembers(Person, Id);
		expect(Rows.map((Row) => Row.Id)).not.toContain(Blocked.Id);
		const Managed = await ListManagedMembers(Admin, Id);
		expect(JSON.stringify([Rows, Managed])).not.toContain("@example.test");
		await expect(ListManagedMembers(Person, Id)).rejects.toMatchObject({ Code: "forbidden" });
		await expect(GetMemberHistory(Person, Id, Admin.Id)).rejects.toMatchObject({ Code: "forbidden" });
		expect((await GetMemberHistory(await MakeMember(Id, "moderator"), Id, Admin.Id)).IsHidden).toBe(true);
	});
});

describe("invitations", () => {
	it("counts uses, respects limits under a race, and stops when revoked or expired", async () => {
		const { Id, Slug } = await MakeCommunity({ Privacy: "invite" });
		const Moderator = await MakeMember(Id, "moderator");
		await expect(CreateInvitation(await MakeMember(Id), Id, { Label: "Mine" })).rejects.toMatchObject({ Code: "forbidden" });
		const Limited = await CreateInvitation(Moderator, Id, { Label: "Two", MaxUses: 2, GrantsVerified: true });
		const People = await Promise.all([MakeUser(), MakeUser(), MakeUser(), MakeUser()]);
		const Outcomes = await Promise.allSettled(People.map((Person) => AcceptInvitation(Person, Limited.Code.toLowerCase())));
		expect(Outcomes.filter((Outcome) => Outcome.status === "fulfilled")).toHaveLength(2);
		const Lucky = People[Outcomes.findIndex((Outcome) => Outcome.status === "fulfilled")]!;
		expect(await Seat(Id, Lucky.Id)).toMatchObject({ Status: "active", VerifiedMethod: "invitation", InvitedBy: Moderator.Id });
		expect(await AcceptInvitation(Lucky, Limited.Code)).toEqual({ Status: "active", AwaitsEmail: false, Slug });
		const Open = await CreateInvitation(Moderator, Id, { Label: "Open" });
		expect(await PreviewInvitation(null, Open.Code, "a")).toMatchObject({ State: "active", Inviter: null });
		await RevokeInvitation(Moderator, Open.Id);
		await expect(AcceptInvitation(await MakeUser(), Open.Code)).rejects.toMatchObject({ Code: "conflict" });
		expect(await PreviewInvitation(null, Open.Code, "a")).toMatchObject({ State: "revoked", Community: null });
		const Old = await CreateInvitation(Moderator, Id, { Label: "Old", Days: 1 });
		await Db.update(Tables.Invitations).set({ ExpiresAt: new Date(Date.now() - 1000) }).where(eq(Tables.Invitations.Id, Old.Id));
		await expect(AcceptInvitation(await MakeUser(), Old.Code)).rejects.toMatchObject({ Code: "conflict" });
	});

	it("limits guessing", async () => {
		const Person = await MakeUser();
		for (let Index = 0; Index < 20; Index++) await expect(AcceptInvitation(Person, "WRONGONE")).rejects.toMatchObject({ Code: "not_found" });
		await expect(AcceptInvitation(Person, "WRONGONE")).rejects.toMatchObject({ Code: "rate_limited" });
	});

	it("does not let a resident's link skip approval, or a banned person return", async () => {
		const { Id } = await MakeCommunity({ Privacy: "private" });
		const Admin = await MakeMember(Id, "admin");
		const Member = await MakeMember(Id);
		const Personal = await GetPersonalInvitation(Member, Id);
		expect((await GetPersonalInvitation(Member, Id)).Code).toBe(Personal.Code);
		const Friend = await MakeUser();
		expect((await AcceptInvitation(Friend, Personal.Code)).Status).toBe("pending");
		expect((await Seat(Id, Friend.Id))!.InvitedBy).toBe(Member.Id);
		const Poster = await CreateInvitation(Admin, Id, { Label: "Poster", GrantsVerified: true });
		expect((await AcceptInvitation(Friend, Poster.Code)).Status).toBe("active");
		await SanctionMember(Admin, Id, Friend.Id, { Kind: "ban", Reason: "Repeated threats in the hallway." });
		await expect(AcceptInvitation(Friend, Poster.Code)).rejects.toMatchObject({ Code: "forbidden" });
		const Hidden = await MakeCommunity({ Privacy: "invite" });
		await expect(GetPersonalInvitation(await MakeMember(Hidden.Id), Hidden.Id)).rejects.toMatchObject({ Code: "forbidden" });
	});

	it("revokes the links of someone who is banned", async () => {
		const { Id } = await MakeCommunity();
		const Owner = await MakeMember(Id, "owner");
		const Admin = await MakeMember(Id, "admin");
		const Link = await CreateInvitation(Admin, Id, { Label: "Back door" });
		await SanctionMember(Owner, Id, Admin.Id, { Kind: "ban", Reason: "Shared the member list outside." });
		await expect(AcceptInvitation(await MakeUser(), Link.Code)).rejects.toMatchObject({ Code: "conflict" });
	});

	it("emails single-use invitations and imports a list on paid plans", async () => {
		const { Id } = await MakeCommunity({ Privacy: "invite" });
		const Admin = await MakeMember(Id, "admin");
		await expect(InviteByEmail(Admin, Id, { Emails: "not-an-address" })).rejects.toMatchObject({ Field: "Emails" });
		expect(await InviteByEmail(Admin, Id, { Emails: "a@post.test, B@post.test; a@post.test" })).toEqual({ Sent: 2, Skipped: 0 });
		expect((await InviteByEmail(Admin, Id, { Emails: "a@post.test" })).Skipped).toBe(1);
		const [Mail] = await Db.select().from(Tables.EmailOutbox).where(eq(Tables.EmailOutbox.ToAddress, "a@post.test"));
		expect(Mail!.Text).toContain("/join/");
		const Code = (await ListInvitations(Admin, Id)).Rows.find((Row) => Row.Email === "a@post.test")!.Code;
		await AcceptInvitation(await MakeUser(), Code);
		await expect(AcceptInvitation(await MakeUser(), Code)).rejects.toMatchObject({ Code: "conflict" });
		const Csv = "name;email\nAnna;anna@post.test\n\"Pavol\";\"pavol@post.test\"\nbroken;nothing\n";
		expect(ReadImport(Csv)).toMatchObject({ Rows: [{ Line: 2, Email: "anna@post.test" }, { Line: 3, Email: "pavol@post.test" }], Skipped: [{ Line: 4, Reason: "no_email" }], HasHomes: false });
		await expect(ImportMembers(Admin, Id, { Csv, HasPermission: true })).rejects.toMatchObject({ Code: "upgrade_required" });
		await Upgrade(Id);
		await expect(ImportMembers(Admin, Id, { Csv, HasPermission: false })).rejects.toMatchObject({ Field: "HasPermission" });
		expect(await ImportMembers(Admin, Id, { Csv, HasPermission: true })).toEqual({ Sent: 2, Skipped: 0, Unreadable: 1 });
	});
});

describe("administration", () => {
	it("publishes to several communities only with the plan and the role", async () => {
		const [First, Second] = [await MakeCommunity(), await MakeCommunity()];
		const Manager = await MakeMember(First.Id, "admin");
		await Join(Manager, Second.Id, "admin");
		const Resident = await MakeMember(Second.Id);
		const Input = { CommunityIds: [First.Id, Second.Id], Title: "Water off", Body: "Tuesday from 8 to 12." };
		await expect(PublishToMany(Manager, Input)).rejects.toMatchObject({ Code: "upgrade_required" });
		await Upgrade(First.Id, "organization");
		await expect(PublishToMany(Manager, Input)).rejects.toMatchObject({ Code: "upgrade_required" });
		await Upgrade(Second.Id, "organization");
		await expect(PublishToMany(await MakeMember(First.Id, "owner"), Input)).rejects.toMatchObject({ Code: "forbidden" });
		expect(await PublishToMany(Manager, Input)).toEqual({ Total: 2 });
		expect(await Db.select().from(Tables.Notifications).where(eq(Tables.Notifications.UserId, Resident.Id))).toHaveLength(1);
		expect((await ListNotices(Resident, Second.Id, { Query: "utorok" })).Rows).toHaveLength(0);
		expect((await ListNotices(Resident, Second.Id, { Query: "WATER" })).Rows).toHaveLength(1);
		await PublishToMany(Manager, { ...Input, Title: "Later", PublishAt: new Date(Date.now() + 1e7).toISOString() });
		expect((await ListNotices(Resident, Second.Id)).Rows).toHaveLength(1);
		const Scheduled = await ListAnnouncements(Manager, Second.Id, "scheduled");
		expect(Scheduled.Rows).toHaveLength(1);
		await expect(ChangeAnnouncement(Resident, Scheduled.Rows[0]!.Id, "delete")).rejects.toMatchObject({ Code: "forbidden" });
		await ChangeAnnouncement(Manager, Scheduled.Rows[0]!.Id, "delete");
		expect((await ListAnnouncements(Manager, Second.Id, "scheduled")).Rows).toHaveLength(0);
	});

	it("counts activity and keeps analytics, exports, and the log for administrators", async () => {
		const { Id } = await MakeCommunity({ CreatedAt: new Date(Date.now() - 60 * 86_400_000) });
		const Admin = await MakeMember(Id, "admin");
		const Moderator = await MakeMember(Id, "moderator");
		const Member = await MakeMember(Id);
		const Post = await MakePost(Member, Id, { Category: "question", CreatedAt: new Date(Date.now() - 5 * 86_400_000) });
		await Db.insert(Tables.Comments).values({ PostId: Post.Id, AuthorId: Admin.Id, Body: "Yes", CreatedAt: new Date(Date.now() - 5 * 86_400_000 + 3_600_000) });
		const Overview = await GetOverview(Admin, Id);
		expect(Overview).toMatchObject({ Members: { Now: 3 }, Active: { Now: 2 }, Posts: { Now: 1 } });
		expect((await GetOverview(Moderator, Id)).Health).toBeNull();
		await expect(GetOverview(Member, Id)).rejects.toMatchObject({ Code: "forbidden" });
		await expect(GetAnalytics(Admin, Id)).rejects.toMatchObject({ Code: "upgrade_required" });
		await expect(ExportCsv(Admin, Id, "members")).rejects.toMatchObject({ Code: "upgrade_required" });
		await Upgrade(Id);
		await expect(GetAnalytics(Moderator, Id)).rejects.toMatchObject({ Code: "forbidden" });
		const Data = await GetAnalytics(Admin, Id);
		expect(Data.Weeks).toHaveLength(12);
		expect(Data).toMatchObject({ Asked: 1, Answered: 1, TookPart: 2 });
		expect(Data.MedianReplyHours).toBeCloseTo(1, 1);
		const File = await ExportCsv(Admin, Id, "members");
		expect(File.Body.split("\r\n")).toHaveLength(5);
		expect(File.Body).not.toContain("@");
		for (const Kind of ["activity", "announcements", "audit"]) expect((await ExportCsv(Admin, Id, Kind)).Body.length).toBeGreaterThan(10);
		await expect(ExportCsv(Admin, Id, "constructor")).rejects.toMatchObject({ Code: "not_found" });
		expect((await ListAudit(Admin, Id, { Area: "settings" })).Rows.length).toBeGreaterThan(0);
		await expect(ListAudit(Moderator, Id)).rejects.toMatchObject({ Code: "forbidden" });
	});

	it("neutralizes spreadsheet formulas", () => {
		expect(ToCsv(["name"], [["=HYPERLINK(\"x\")"], ["a,b"]])).toContain("\"'=HYPERLINK(\"\"x\"\")\"");
	});

	it("scores health only with enough evidence", () => {
		const Fresh = { Members: 2, Weekly: 2, Questions: 0, Answered: 0, AnnouncementReach: null, Announcements: 0, LivelyWeeks: 0, AgeWeeks: 0, WaitingDays: null };
		expect(ComputeHealth(Fresh).Score).toBeNull();
		const Good = ComputeHealth({ Members: 100, Weekly: 45, Questions: 10, Answered: 10, AnnouncementReach: 0.7, Announcements: 4, LivelyWeeks: 8, AgeWeeks: 30, WaitingDays: null });
		expect(Good).toMatchObject({ Score: 100, Level: "thriving", Weakest: null });
		const Slow = ComputeHealth({ Members: 100, Weekly: 4, Questions: 10, Answered: 2, AnnouncementReach: 0.1, Announcements: 4, LivelyWeeks: 1, AgeWeeks: 30, WaitingDays: 12 });
		expect(Slow).toMatchObject({ Level: "struggling", Weakest: "care" });
	});
});
