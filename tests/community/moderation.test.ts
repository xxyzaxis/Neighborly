import { and, eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";

import { Db, Tables } from "@/server/db";
import { RequireWriter } from "@/server/permissions";
import { CountAppeals, CreateAppeal, DecideAppeal, ListAppeals, ListMyDecisions } from "@/server/services/appeals";
import { JoinCommunity, LeaveCommunity } from "@/server/services/communities";
import { CreateReport, DecideEscalation, DecideReport, DismissReports, LiftSanction, ListEscalations, ListMyReports, ListReports, ModerateContent, SanctionMember } from "@/server/services/moderation";
import type { Viewer } from "@/server/session";

import { Join, MakeCommunity, MakeMember, MakePost, MakeUser, Reload } from "../support/factory";

type Row = typeof Tables.Reports.$inferSelect;
const Reason = "This breaks rule number two of the community.";
let CommunityId: string;
let Owner: Viewer;
let Admin: Viewer;
let Moderator: Viewer;
let Author: Viewer;
let Reporter: Viewer;
let Staff: Viewer;

const Notices = (UserId: string) => Db.select().from(Tables.Notifications).where(eq(Tables.Notifications.UserId, UserId));
const Seat = async (UserId: string) => (await Db.select().from(Tables.Memberships).where(and(eq(Tables.Memberships.CommunityId, CommunityId), eq(Tables.Memberships.UserId, UserId))))[0];

beforeEach(async () => {
	CommunityId = (await MakeCommunity({ Privacy: "public" })).Id;
	Owner = await MakeMember(CommunityId, "owner");
	Admin = await MakeMember(CommunityId, "admin");
	Moderator = await MakeMember(CommunityId, "moderator");
	Author = await MakeMember(CommunityId);
	Reporter = await MakeMember(CommunityId);
	Staff = await MakeUser({ Profile: { PlatformRole: "admin" } });
});

describe("reports", () => {
	it("uses the community of the target, not the one the client sends", async () => {
		const Elsewhere = await MakeCommunity();
		const Post = await MakePost(Author, CommunityId, { Title: "Hello", Body: "Original" });
		const { Id } = await CreateReport(Reporter, { Target: { PostId: Post.Id }, CommunityId: Elsewhere.Id, Reason: "spam" });
		const Saved = await Reload<Row>("Reports", Id);
		expect(Saved.CommunityId).toBe(CommunityId);
		expect(Saved.TargetUserId).toBe(Author.Id);
		expect(Saved.Snapshot).toEqual({ Title: "Hello", Body: "Original", MediaIds: [] });
	});

	it("hides targets the reporter cannot see", async () => {
		const Outsider = await MakeUser();
		const Post = await MakePost(Author, CommunityId);
		await expect(CreateReport(Outsider, { Target: { PostId: Post.Id }, Reason: "spam" })).rejects.toMatchObject({ Code: "not_found" });
		await expect(CreateReport(Outsider, { Target: { UserId: Author.Id }, Reason: "spam" })).rejects.toMatchObject({ Code: "not_found" });
		const Pending = await MakeMember(CommunityId, "member", { Status: "pending" });
		await expect(CreateReport(Pending, { Target: { PostId: Post.Id }, Reason: "spam" })).rejects.toMatchObject({ Code: "not_found" });
		await expect(CreateReport(Author, { Target: { PostId: Post.Id }, Reason: "spam" })).rejects.toThrow("yourself");
	});

	it("merges repeats from one person and groups several people into one case", async () => {
		const Post = await MakePost(Author, CommunityId);
		const First = await CreateReport(Reporter, { Target: { PostId: Post.Id }, Reason: "spam", Details: "One" });
		const Again = await CreateReport(Reporter, { Target: { PostId: Post.Id }, Reason: "hate", Details: "Two" });
		expect(Again).toEqual({ Id: First.Id, IsNew: false });
		const Other = await MakeMember(CommunityId);
		await CreateReport(Other, { Target: { PostId: Post.Id }, Reason: "spam" });
		const { Cases } = await ListReports(Moderator, CommunityId);
		expect(Cases).toHaveLength(1);
		expect(Cases[0]!.Reports).toHaveLength(2);
		expect(Cases[0]!.Level).toBe("high");
		expect(JSON.stringify(Cases)).not.toContain(Reporter.Id);
		expect(Cases[0]!.Reports.every((Item) => Item.ReporterName === null)).toBe(true);
	});

	it("keeps the original words when the author edits later", async () => {
		const Post = await MakePost(Author, CommunityId, { Body: "Bad words" });
		await CreateReport(Reporter, { Target: { PostId: Post.Id }, Reason: "hate" });
		await Db.update(Tables.Posts).set({ Body: "Nothing to see" }).where(eq(Tables.Posts.Id, Post.Id));
		const { Cases } = await ListReports(Moderator, CommunityId);
		expect(Cases[0]).toMatchObject({ IsChanged: true, Snapshot: { Body: "Bad words" } });
	});

	it("sends messages, and reports nobody local can judge, to the platform", async () => {
		const [Talk] = await Db.insert(Tables.Conversations).values({ PairKey: crypto.randomUUID() }).returning();
		await Db.insert(Tables.ConversationMembers).values([{ ConversationId: Talk!.Id, UserId: Author.Id }, { ConversationId: Talk!.Id, UserId: Reporter.Id }]);
		const [Message] = await Db.insert(Tables.Messages).values({ ConversationId: Talk!.Id, SenderId: Author.Id, Body: "Pay me first" }).returning();
		await expect(CreateReport(Moderator, { Target: { MessageId: Message!.Id }, Reason: "scam" })).rejects.toMatchObject({ Code: "not_found" });
		const Sent = await CreateReport(Reporter, { Target: { MessageId: Message!.Id }, Reason: "scam" });
		expect((await Reload<Row>("Reports", Sent.Id)).CommunityId).toBeNull();
		const AboutOwner = await CreateReport(Reporter, { Target: { UserId: Owner.Id }, CommunityId, Reason: "harassment" });
		expect((await Reload<Row>("Reports", AboutOwner.Id)).Status).toBe("escalated");
		const { Cases } = await ListEscalations(Staff);
		expect(Cases.map((Item) => Item.Id)).toEqual(expect.arrayContaining([Sent.Id, AboutOwner.Id]));
		await expect(ListEscalations(Owner)).rejects.toMatchObject({ Code: "not_found" });
	});

	it("shows the queue to moderators only, and never the target or lower ranks", async () => {
		await expect(ListReports(Author, CommunityId)).rejects.toMatchObject({ Code: "forbidden" });
		await expect(ListReports(await MakeUser(), CommunityId)).rejects.toMatchObject({ Code: "forbidden" });
		await CreateReport(Reporter, { Target: { UserId: Moderator.Id }, CommunityId, Reason: "harassment" });
		expect((await ListReports(Moderator, CommunityId)).Cases).toHaveLength(0);
		expect((await ListReports(Admin, CommunityId)).Cases).toHaveLength(1);
	});
});

describe("decisions", () => {
	const Report = async (Kind: "spam" | "hate" = "spam") => {
		const Post = await MakePost(Author, CommunityId);
		return { Post, ...(await CreateReport(Reporter, { Target: { PostId: Post.Id }, Reason: Kind })) };
	};

	it("needs a reason, tells the person, closes the case, and can be restored", async () => {
		const { Post, Id } = await Report();
		await expect(DecideReport(Moderator, Id, { Action: "remove", Reason: "no" })).rejects.toThrow();
		await DecideReport(Moderator, Id, { Action: "remove", Reason });
		expect((await Reload<{ Id: string; RemovedAt: Date | null }>("Posts", Post.Id)).RemovedAt).not.toBeNull();
		const [Statement] = await Notices(Author.Id);
		expect(Statement).toMatchObject({ Kind: "moderation", Href: "/settings/appeals", ActorId: null, Params: { reason: Reason } });
		expect(JSON.stringify(Statement)).not.toContain(Reporter.Id);
		expect((await Notices(Reporter.Id))[0]!.Template).toContain("action was taken");
		await expect(DecideReport(Admin, Id, { Action: "dismiss", Reason })).rejects.toMatchObject({ Code: "conflict" });
		await DecideReport(Admin, Id, { Action: "restore", Reason });
		expect((await Reload<{ Id: string; RemovedAt: Date | null }>("Posts", Post.Id)).RemovedAt).toBeNull();
		expect((await ListMyReports(Reporter))[0]!.Status).toBe("resolved");
	});

	it("blocks own reports, equals, higher ranks, residents, and outsiders", async () => {
		const { Id } = await Report();
		await expect(DecideReport(Author, Id, { Action: "dismiss", Reason })).rejects.toMatchObject({ Code: "not_found" });
		await expect(DecideReport(await MakeUser(), Id, { Action: "dismiss", Reason })).rejects.toMatchObject({ Code: "not_found" });
		const ByStaff = await MakePost(Author, CommunityId);
		const Mine = await CreateReport(Moderator, { Target: { PostId: ByStaff.Id }, Reason: "spam" });
		await expect(DecideReport(Moderator, Mine.Id, { Action: "remove", Reason })).rejects.toThrow("yourself");
		await expect(ModerateContent(Moderator, { PostId: ByStaff.Id }, { Action: "remove", Reason })).rejects.toThrow("yourself");
		await expect(SanctionMember(Moderator, CommunityId, Admin.Id, { Kind: "ban", Reason })).rejects.toMatchObject({ Code: "forbidden" });
		await expect(SanctionMember(Admin, CommunityId, Owner.Id, { Kind: "warn", Reason })).rejects.toMatchObject({ Code: "forbidden" });
		await expect(SanctionMember(Moderator, CommunityId, Moderator.Id, { Kind: "warn", Reason })).rejects.toMatchObject({ Code: "forbidden" });
		await expect(SanctionMember(await MakeMember(CommunityId, "moderator", { RestrictedUntil: new Date(Date.now() + 1e7) }), CommunityId, Author.Id, { Kind: "warn", Reason })).rejects.toMatchObject({ Code: "forbidden" });
		const Suspended = await MakeUser({ Profile: { SuspendedUntil: new Date(Date.now() + 1e7) } });
		await Join(Suspended, CommunityId, "moderator");
		await expect(DecideReport(Suspended, Id, { Action: "dismiss", Reason })).rejects.toThrow("suspended");
	});

	it("restricts for a time and survives leaving and rejoining", async () => {
		const { Id } = await Report();
		await expect(DecideReport(Moderator, Id, { Action: "restrict", Reason })).rejects.toThrow("how long");
		await DecideReport(Moderator, Id, { Action: "restrict", Reason, Days: 7, AlsoRemove: true });
		await expect(RequireWriter(Author, CommunityId)).rejects.toMatchObject({ Code: "forbidden" });
		await LeaveCommunity(Author, CommunityId);
		await JoinCommunity(Author, CommunityId);
		await expect(RequireWriter(Author, CommunityId)).rejects.toMatchObject({ Code: "forbidden" });
		await LiftSanction(Moderator, CommunityId, Author.Id, "restrict");
		await expect(RequireWriter(Author, CommunityId)).resolves.toBeTruthy();
	});

	it("bans, tells the owner, prevents rejoining, and caps bans per day", async () => {
		for (let Index = 0; Index < 3; Index++) await SanctionMember(Moderator, CommunityId, (await MakeMember(CommunityId)).Id, { Kind: "ban", Reason });
		await expect(SanctionMember(Moderator, CommunityId, Author.Id, { Kind: "ban", Reason })).rejects.toMatchObject({ Code: "rate_limited" });
		await SanctionMember(Admin, CommunityId, Author.Id, { Kind: "ban", Reason });
		expect((await Notices(Owner.Id)).filter((Item) => Item.Template.includes("banned"))).toHaveLength(4);
		await expect(JoinCommunity(Author, CommunityId)).rejects.toMatchObject({ Code: "forbidden" });
		await expect(LeaveCommunity(Author, CommunityId)).rejects.toMatchObject({ Code: "not_found" });
		await LiftSanction(Admin, CommunityId, Author.Id, "ban");
		expect((await JoinCommunity(Author, CommunityId)).Status).toBe("active");
	});

	it("escalates to the platform, whose decision the community cannot undo", async () => {
		const { Post, Id } = await Report("hate");
		await DecideReport(Moderator, Id, { Action: "escalate", Reason });
		await expect(DecideReport(Admin, Id, { Action: "dismiss", Reason })).rejects.toMatchObject({ Code: "conflict" });
		await expect(DecideEscalation(Owner, Id, { Action: "remove", Reason })).rejects.toMatchObject({ Code: "not_found" });
		await DecideEscalation(Staff, Id, { Action: "suspend", Reason, Days: 3, AlsoRemove: true });
		const [Profile] = await Db.select().from(Tables.Profiles).where(eq(Tables.Profiles.UserId, Author.Id));
		expect(Profile!.SuspendedUntil!.getTime()).toBeGreaterThan(Date.now());
		await expect(ModerateContent(Owner, { PostId: Post.Id }, { Action: "restore", Reason })).rejects.toMatchObject({ Code: "forbidden" });
		expect((await ListEscalations(Staff, { Filter: "decided" })).Cases.map((Item) => Item.Id)).toContain(Id);
	});

	it("keeps bulk decisions behind the plan", async () => {
		const { Id } = await Report();
		await expect(DismissReports(Moderator, CommunityId, [Id], Reason)).rejects.toMatchObject({ Code: "upgrade_required" });
		await Db.insert(Tables.Subscriptions).values({ CommunityId, Plan: "pro", Status: "active" });
		await DismissReports(Moderator, CommunityId, [Id], Reason);
		expect((await Reload<Row>("Reports", Id)).Status).toBe("dismissed");
	});
});

describe("appeals", () => {
	const Ban = async () => {
		await SanctionMember(Admin, CommunityId, Author.Id, { Kind: "ban", Reason });
		return (await ListMyDecisions(Author))[0]!;
	};

	it("gives the person a statement and one appeal, decided by someone else", async () => {
		const Decision = await Ban();
		expect(Decision).toMatchObject({ Kind: "ban", Reason, CanAppeal: true });
		await expect(CreateAppeal(Reporter, Decision.Id, "I want to appeal this for them.")).rejects.toMatchObject({ Code: "not_found" });
		const { Id } = await CreateAppeal(Author, Decision.Id, "I never wrote that, please look again.");
		await expect(CreateAppeal(Author, Decision.Id, "I never wrote that, please look again.")).rejects.toMatchObject({ Code: "conflict" });
		await expect(DecideAppeal(Admin, Id, { Outcome: "upheld", Decision: Reason })).rejects.toMatchObject({ Code: "forbidden" });
		await expect(DecideAppeal(Moderator, Id, { Outcome: "upheld", Decision: Reason })).rejects.toMatchObject({ Code: "not_found" });
		await expect(DecideAppeal(Author, Id, { Outcome: "overturned", Decision: Reason })).rejects.toMatchObject({ Code: "not_found" });
		await expect(DecideAppeal(Staff, Id, { Outcome: "upheld", Decision: Reason })).rejects.toThrow("seven days");
		expect((await ListAppeals(Owner, { CommunityId })).Appeals).toHaveLength(1);
		await DecideAppeal(Owner, Id, { Outcome: "overturned", Decision: Reason });
		expect((await Seat(Author.Id))!.Status).toBe("active");
		await expect(DecideAppeal(Owner, Id, { Outcome: "upheld", Decision: Reason })).rejects.toMatchObject({ Code: "conflict" });
		expect((await ListMyDecisions(Author))[0]).toMatchObject({ IsReversed: true, CanAppeal: false });
	});

	it("goes to the platform when nobody else in the community can decide", async () => {
		const Small = await MakeCommunity();
		const Lone = await MakeMember(Small.Id, "owner");
		const Person = await MakeMember(Small.Id);
		await SanctionMember(Lone, Small.Id, Person.Id, { Kind: "remove_member", Reason });
		const [Decision] = await ListMyDecisions(Person);
		const { Id } = await CreateAppeal(Person, Decision!.Id, "The owner and I had an argument, that is all.");
		expect((await ListAppeals(Staff)).Appeals.map((Item) => Item.Id)).toContain(Id);
		await expect(DecideAppeal(Lone, Id, { Outcome: "upheld", Decision: Reason })).rejects.toMatchObject({ Code: "forbidden" });
		await DecideAppeal(Staff, Id, { Outcome: "overturned", Decision: Reason });
		const [Back] = await Db.select().from(Tables.Memberships).where(and(eq(Tables.Memberships.CommunityId, Small.Id), eq(Tables.Memberships.UserId, Person.Id)));
		expect(Back!.Status).toBe("active");
	});

	it("lets a suspended person appeal", async () => {
		const Post = await MakePost(Author, CommunityId);
		const { Id } = await CreateReport(Reporter, { Target: { PostId: Post.Id }, Reason: "hate" });
		await DecideReport(Moderator, Id, { Action: "escalate", Reason });
		await DecideEscalation(Staff, Id, { Action: "suspend", Reason, Days: 3 });
		const Other = await MakeUser({ Profile: { PlatformRole: "moderator" } });
		const Suspended = { ...Author, SuspendedUntil: new Date(Date.now() + 1e8) };
		const [Decision] = await ListMyDecisions(Suspended);
		const Appeal = await CreateAppeal(Suspended, Decision!.Id, "This was a misunderstanding between friends.");
		await expect(DecideAppeal(Staff, Appeal.Id, { Outcome: "overturned", Decision: Reason })).rejects.toMatchObject({ Code: "forbidden" });
		await DecideAppeal(Other, Appeal.Id, { Outcome: "overturned", Decision: Reason });
		const [Profile] = await Db.select().from(Tables.Profiles).where(eq(Tables.Profiles.UserId, Author.Id));
		expect(Profile!.SuspendedUntil).toBeNull();
	});
});

describe("who may decide an appeal", () => {
	it("is never the reporter, and the owner hears when nobody is left", async () => {
		const Small = await MakeCommunity();
		const Lead = await MakeMember(Small.Id, "owner");
		const Second = await MakeMember(Small.Id, "admin");
		const Person = await MakeMember(Small.Id);
		const Post = await MakePost(Person, Small.Id);
		const Report = await CreateReport(Second, { Target: { PostId: Post.Id }, Reason: "hate" });
		await DecideReport(Lead, Report.Id, { Action: "restrict", Reason, Days: 7, AlsoRemove: true });
		const Decisions = await ListMyDecisions(Person);
		expect(Decisions).toHaveLength(2);
		for (const Decision of Decisions) {
			const { Id } = await CreateAppeal(Person, Decision.Id, "I only quoted somebody else, please look again.");
			await expect(DecideAppeal(Second, Id, { Outcome: "upheld", Decision: Reason })).rejects.toThrow("reported this yourself");
			await expect(DecideAppeal(Lead, Id, { Outcome: "upheld", Decision: Reason })).rejects.toMatchObject({ Code: "forbidden" });
			await DecideAppeal(Staff, Id, { Outcome: "overturned", Decision: Reason });
		}
		expect((await ListAppeals(Second, { CommunityId: Small.Id, Filter: "decided" })).Appeals[0]).toMatchObject({ IsOwnReport: true });
		expect((await Notices(Lead.Id)).map((Row) => Row.Template).join()).toContain("every administrator there made the decision or reported it");
		expect((await CountAppeals(Lead, Small.Id)).HasOthers).toBe(true);
	});

	it("explains who reads a reason", async () => {
		const Post = await MakePost(Author, CommunityId);
		const { Id } = await CreateReport(Reporter, { Target: { PostId: Post.Id }, Reason: "spam" });
		await expect(DecideReport(Moderator, Id, { Action: "dismiss", Reason: "" })).rejects.toThrow("Other administrators will read it");
		await expect(DecideReport(Moderator, Id, { Action: "warn", Reason: "" })).rejects.toThrow("The person will read it");
	});

	it("says which business a reported review is about and that the owner reported it", async () => {
		const Shop = await MakeUser();
		const [Business] = await Db.insert(Tables.Businesses).values({ Slug: `shop-${Date.now()}`, Name: "Corner shop", Category: "other", OwnerId: Shop.Id }).returning();
		const [Review] = await Db.insert(Tables.BusinessReviews).values({ BusinessId: Business!.Id, AuthorId: Author.Id, Rating: 1, Body: "Bad" }).returning();
		const { Id } = await CreateReport(Shop, { Target: { ReviewId: Review!.Id }, Reason: "other" });
		expect((await ListEscalations(Staff)).Cases.find((Item) => Item.Id === Id)).toMatchObject({ Business: { Name: "Corner shop" }, IsRemoved: false, Reports: [{ IsOwner: true }] });
	});
});
