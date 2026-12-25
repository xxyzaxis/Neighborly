import { and, eq } from "drizzle-orm";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";

import { MakeT } from "@/i18n";
import { Db, Tables } from "@/server/db";
import type { Viewer } from "@/server/session";
import { LoadViewer } from "@/server/session";
import { ApplyAsAmbassador, CountAttribution, DecideApplication, GetMyAmbassadorship, LeaveAmbassadors, ListAmbassadors, ListApplications } from "@/server/services/ambassadors";
import { DeleteFlag, IsEnabled, ListFlags, SaveFlag } from "@/server/services/flags";
import { CountMeaningful, GetFunnel, GetMetrics } from "@/server/services/metrics";
import { AnswerTicket, CloseCommunity, CountQueues, GetHealth, GetPlatformOverview, GetRevenue, GetUser, ListAbuseSignals, ListAudit, ListCommunitiesForPlatform, ListOrganizationsForPlatform, ListPaymentFailures, ListSubscriptions, ListTickets, ListUsers, ListWebhooks, RestoreCommunity, SetPlatformRole, SetTicketStatus, SuspendUser, UnsuspendUser, VerifyCommunity, VerifyOrganization } from "@/server/services/platform";
import { RequireGoodStanding } from "@/server/permissions";

import { MakeCommunity, MakeMember, MakePost, MakeUser } from "../support/factory";

const Staff = (Role: Viewer["PlatformRole"]) => MakeUser({ Profile: { PlatformRole: Role } });
const NextWeek = () => new Date(Date.now() + 7 * 86_400_000);
const LastAudit = async (Action: string, TargetId: string) => (await Db.select().from(Tables.AuditLogs).where(and(eq(Tables.AuditLogs.Action, Action), eq(Tables.AuditLogs.TargetId, TargetId)))).at(-1);
let Admin: Viewer, Moderator: Viewer, Support: Viewer, Person: Viewer;

beforeAll(async () => {
	[Admin, Moderator, Support] = await Promise.all([Staff("admin"), Staff("moderator"), Staff("support")]);
});
beforeEach(async () => {
	Person = await MakeUser();
});

describe("access", () => {
	it("hides every service from people without a platform role, community owners included", async () => {
		const Community = await MakeCommunity();
		const Owner = await MakeMember(Community.Id, "owner");
		const Everything = [
			(Who: Viewer) => GetPlatformOverview(Who), (Who: Viewer) => CountQueues(Who), (Who: Viewer) => ListUsers(Who), (Who: Viewer) => GetUser(Who, Person.Id), (Who: Viewer) => SuspendUser(Who, Person.Id, { Reason: "A long enough reason", Until: NextWeek() }), (Who: Viewer) => UnsuspendUser(Who, Person.Id, "A long enough reason"),
			(Who: Viewer) => SetPlatformRole(Who, Owner.Id, "admin"), (Who: Viewer) => ListCommunitiesForPlatform(Who), (Who: Viewer) => VerifyCommunity(Who, Community.Id, true), (Who: Viewer) => CloseCommunity(Who, Community.Id, "A long enough reason"), (Who: Viewer) => RestoreCommunity(Who, Community.Id),
			(Who: Viewer) => ListOrganizationsForPlatform(Who), (Who: Viewer) => VerifyOrganization(Who, Community.Id, true), (Who: Viewer) => ListTickets(Who, "open"), (Who: Viewer) => AnswerTicket(Who, Community.Id, "Hello"), (Who: Viewer) => SetTicketStatus(Who, Community.Id, "closed"), (Who: Viewer) => GetRevenue(Who), (Who: Viewer) => ListSubscriptions(Who),
			(Who: Viewer) => ListPaymentFailures(Who), (Who: Viewer) => ListWebhooks(Who, false), (Who: Viewer) => GetHealth(Who), (Who: Viewer) => ListAbuseSignals(Who), (Who: Viewer) => ListAudit(Who), (Who: Viewer) => ListFlags(Who), (Who: Viewer) => SaveFlag(Who, { Key: "abc_def", Description: "Something", Enabled: true, Slugs: [] }), (Who: Viewer) => DeleteFlag(Who, "abc_def"),
			(Who: Viewer) => GetMetrics(Who), (Who: Viewer) => GetFunnel(Who), (Who: Viewer) => ListApplications(Who, "pending"), (Who: Viewer) => DecideApplication(Who, Person.Id, true),
		];
		for (const Work of Everything) await expect(Work(Owner), Work.toString()).rejects.toMatchObject({ Code: "not_found" });
	});

	it("keeps money, roles, flags, verification, and the audit log for administrators", async () => {
		const Community = await MakeCommunity();
		for (const Who of [Support, Moderator]) {
			for (const Work of [() => GetRevenue(Who), () => ListSubscriptions(Who), () => ListAudit(Who), () => SetPlatformRole(Who, Person.Id, "support"), () => ListFlags(Who), () => VerifyCommunity(Who, Community.Id, true), () => CloseCommunity(Who, Community.Id, "A long enough reason")]) await expect(Work()).rejects.toMatchObject({ Code: "not_found" });
			await GetPlatformOverview(Who);
			await ListUsers(Who);
			await GetHealth(Who);
		}
		await expect(SuspendUser(Support, Person.Id, { Reason: "A long enough reason", Until: NextWeek() })).rejects.toMatchObject({ Code: "not_found" });
		await expect(ListAbuseSignals(Support)).rejects.toMatchObject({ Code: "not_found" });
	});
});

describe("users", () => {
	it("suspends with a reason and an end date, tells the person, logs it, and lifts it", async () => {
		await SuspendUser(Moderator, Person.Id, { Reason: "Repeated scam listings", Until: NextWeek() });
		const Suspended = (await LoadViewer(Person.Id))!;
		expect(() => RequireGoodStanding(Suspended)).toThrow("suspended");
		expect((await LastAudit("user.suspended", Person.Id))!.ActorId).toBe(Moderator.Id);
		const [Notice] = await Db.select().from(Tables.Notifications).where(eq(Tables.Notifications.UserId, Person.Id));
		expect(Notice).toMatchObject({ Kind: "moderation", Href: "/settings/appeals", Params: { reason: "Repeated scam listings" } });
		const [Action] = await Db.select().from(Tables.ModerationActions).where(eq(Tables.ModerationActions.TargetUserId, Person.Id));
		expect(Action).toMatchObject({ Kind: "suspend", CommunityId: null });
		expect((await ListUsers(Support, { Show: "suspended", Query: Person.Id })).Rows).toHaveLength(1);

		await UnsuspendUser(Moderator, Person.Id, "The appeal was right");
		expect((await LoadViewer(Person.Id))!.SuspendedUntil).toBeNull();
		await expect(UnsuspendUser(Moderator, Person.Id, "The appeal was right")).rejects.toMatchObject({ Code: "conflict" });
		expect(await LastAudit("user.unsuspended", Person.Id)).toBeDefined();
	});

	it("never lets staff act on themselves or on equal and higher roles", async () => {
		const Input = { Reason: "A long enough reason", Until: NextWeek() };
		await expect(SuspendUser(Admin, Admin.Id, Input)).rejects.toMatchObject({ Code: "forbidden" });
		await expect(SuspendUser(Moderator, Admin.Id, Input)).rejects.toMatchObject({ Code: "forbidden" });
		await expect(SuspendUser(Moderator, (await Staff("moderator")).Id, Input)).rejects.toMatchObject({ Code: "forbidden" });
		await expect(SetPlatformRole(Admin, Admin.Id, "user")).rejects.toMatchObject({ Code: "forbidden" });
		await expect(SuspendUser(Admin, "nobody", Input)).rejects.toMatchObject({ Code: "not_found" });
	});

	it("rejects a missing reason and impossible dates", async () => {
		await expect(SuspendUser(Admin, Person.Id, { Reason: "", Until: NextWeek() })).rejects.toThrow();
		await expect(SuspendUser(Admin, Person.Id, { Reason: "A long enough reason", Until: new Date(Date.now() - 1) })).rejects.toThrow("future");
		await expect(SuspendUser(Admin, Person.Id, { Reason: "A long enough reason", Until: new Date("nonsense") })).rejects.toThrow();
		await expect(SuspendUser(Admin, Person.Id, { Reason: "A long enough reason", Until: new Date(Date.now() + 9e11) })).rejects.toThrow("one year");
	});

	it("changes roles as administrator only, and logs the change", async () => {
		await SetPlatformRole(Admin, Person.Id, "support");
		expect((await LoadViewer(Person.Id))!.PlatformRole).toBe("support");
		expect((await LastAudit("user.role_changed", Person.Id))!.Data).toEqual({ From: "user", To: "support" });
		await SetPlatformRole(Admin, Person.Id, "user");
		await SuspendUser(Admin, Person.Id, { Reason: "A long enough reason", Until: NextWeek() });
		await expect(SetPlatformRole(Admin, Person.Id, "admin")).rejects.toThrow("Lift the suspension first.");
	});

	it("searches by name without accents, by email, and treats wildcards as text", async () => {
		const Unusual = await MakeUser({ Name: "Žofia Čerešňová" });
		expect((await ListUsers(Support, { Query: "zofia ceres" })).Rows.map((Row) => Row.Id)).toEqual([Unusual.Id]);
		expect((await ListUsers(Support, { Query: Unusual.Email.toUpperCase() })).Rows).toHaveLength(1);
		expect((await ListUsers(Support, { Query: "%" })).Rows).toHaveLength(0);
		expect((await ListUsers(Support, { Page: -5 })).Rows.length).toBeGreaterThan(0);
	});

	it("shows a person's record and logs that it was opened", async () => {
		const Record = await GetUser(Support, Person.Id);
		expect(Record).toMatchObject({ Email: Person.Email, CanSuspend: false, CanChangeRole: false });
		expect((await LastAudit("user.viewed", Person.Id))!.ActorId).toBe(Support.Id);
		await expect(GetUser(Support, "nobody")).rejects.toMatchObject({ Code: "not_found" });
	});
});

describe("communities and organizations", () => {
	it("verifies, closes with a reason, and restores", async () => {
		const Community = await MakeCommunity();
		const Owner = await MakeMember(Community.Id, "owner");
		await VerifyCommunity(Admin, Community.Id, true);
		expect((await ListCommunitiesForPlatform(Support, { Query: Community.Slug, Show: "verified" })).Rows).toHaveLength(1);
		await CloseCommunity(Admin, Community.Id, "Pretended to be the town office");
		expect((await ListCommunitiesForPlatform(Support, { Query: Community.Slug })).Rows).toHaveLength(0);
		expect((await ListCommunitiesForPlatform(Support, { Query: Community.Slug, Show: "closed" })).Rows).toHaveLength(1);
		await expect(VerifyCommunity(Admin, Community.Id, true)).rejects.toMatchObject({ Code: "not_found" });
		await RestoreCommunity(Admin, Community.Id);
		await expect(RestoreCommunity(Admin, Community.Id)).rejects.toMatchObject({ Code: "not_found" });
		expect((await Db.select().from(Tables.Notifications).where(eq(Tables.Notifications.UserId, Owner.Id))).length).toBe(3);
		for (const Action of ["community.verified", "community.closed", "community.restored"]) expect(await LastAudit(Action, Community.Id)).toBeDefined();
	});
});

describe("support tickets", () => {
	it("answers by email, closes once, and can reopen", async () => {
		const [Ticket] = await Db.insert(Tables.SupportTickets).values({ Email: "someone@example.test", Topic: "Help", Body: "How do I <b>leave</b>?" }).returning();
		await AnswerTicket(Support, Ticket!.Id, "Open the community and choose Leave.");
		const [Mail] = await Db.select().from(Tables.EmailOutbox).where(eq(Tables.EmailOutbox.ToAddress, "someone@example.test"));
		expect(Mail!.Text).toContain("Open the community and choose Leave.");
		expect(Mail!.Html).not.toContain("<b>leave</b>");
		await expect(AnswerTicket(Support, Ticket!.Id, "Again")).rejects.toMatchObject({ Code: "conflict" });
		await SetTicketStatus(Support, Ticket!.Id, "open");
		expect((await ListTickets(Support, "open")).Rows.some((Row) => Row.Id === Ticket!.Id)).toBe(true);
		expect(await LastAudit("ticket.answered", Ticket!.Id)).toBeDefined();
	});
});

describe("feature flags", () => {
	it("is off by default, on for everyone, or on for chosen communities", async () => {
		const [First, Second] = [await MakeCommunity(), await MakeCommunity()];
		expect(await IsEnabled("not_there", First.Id)).toBe(false);
		await SaveFlag(Admin, { Key: "test_flag", Description: "For a test", Enabled: true, Slugs: [First.Slug] });
		expect([await IsEnabled("test_flag", First.Id), await IsEnabled("test_flag", Second.Id), await IsEnabled("test_flag")]).toEqual([true, false, false]);
		await SaveFlag(Admin, { Key: "test_flag", Description: "For a test", Enabled: true, Slugs: [] });
		expect(await IsEnabled("test_flag", Second.Id)).toBe(true);
		await SaveFlag(Admin, { Key: "test_flag", Description: "For a test", Enabled: false, Slugs: [First.Slug] });
		expect(await IsEnabled("test_flag", First.Id)).toBe(false);
		await expect(SaveFlag(Admin, { Key: "test_flag", Description: "For a test", Enabled: true, Slugs: ["nowhere-at-all"] })).rejects.toMatchObject({ Field: "Slugs" });
		await expect(SaveFlag(Admin, { Key: "Bad Key", Description: "For a test", Enabled: true, Slugs: [] })).rejects.toThrow();
		await DeleteFlag(Admin, "test_flag");
		expect(await LastAudit("flag.deleted", "test_flag")).toBeDefined();
	});
});

describe("revenue", () => {
	it("counts recurring revenue and churn from rows", async () => {
		await Db.delete(Tables.Subscriptions);
		await Db.delete(Tables.AuditLogs).where(eq(Tables.AuditLogs.Action, "subscription.canceled"));
		await Db.delete(Tables.AuditLogs).where(eq(Tables.AuditLogs.Action, "subscription.activated"));
		const Ids = await Promise.all([1, 2, 3, 4].map(async () => (await MakeCommunity()).Id));
		await Db.insert(Tables.Subscriptions).values([
			{ CommunityId: Ids[0], Plan: "pro", Interval: "month", Status: "active" },
			{ CommunityId: Ids[1], Plan: "plus", Interval: "year", Status: "active", CancelAtPeriodEnd: true },
			{ CommunityId: Ids[2], Plan: "pro", Interval: "month", Status: "past_due" },
			{ CommunityId: Ids[3], Plan: "plus", Interval: "month", Status: "canceled" },
		]);
		await Db.insert(Tables.AuditLogs).values({ Action: "subscription.canceled", Data: { PreviousMonthlyCents: 3900 } });
		const Revenue = await GetRevenue(Admin);
		expect(Revenue).toMatchObject({ MonthlyCents: 1900 + 3250 + 1900, AtRiskCents: 1900, EndingCents: 3250, Paying: 3, Ended: 1, LostCents: 3900, ChurnRate: 0.25 });
		expect(Revenue.Months).toHaveLength(12);
		expect((await ListSubscriptions(Admin, { Show: "failing" })).Rows).toHaveLength(1);
		expect((await ListSubscriptions(Admin, { Show: "ended" })).Rows).toHaveLength(1);
		expect((await ListSubscriptions(Admin)).Rows).toHaveLength(3);
	});
});

describe("abuse signals", () => {
	it("flags people reported by three, fast posting, and many first contacts, not ordinary use", async () => {
		const Community = await MakeCommunity();
		const [Reported, Fast, Writer] = [await MakeMember(Community.Id), await MakeMember(Community.Id), await MakeUser()];
		await Db.insert(Tables.Reports).values(await Promise.all([1, 2, 3].map(async () => ({ TargetUserId: Reported.Id, ReporterId: (await MakeUser()).Id, Reason: "spam" }))));
		await Db.insert(Tables.Reports).values([1, 2, 3, 4].map(() => ({ TargetUserId: Person.Id, ReporterId: Reported.Id, Reason: "spam" })));
		for (let Count = 0; Count < 20; Count++) await MakePost(Fast, Community.Id);
		for (let Count = 0; Count < 10; Count++) {
			const [Thread] = await Db.insert(Tables.Conversations).values({ PairKey: `${Writer.Id}:${Count}` }).returning();
			await Db.insert(Tables.Messages).values({ ConversationId: Thread!.Id, SenderId: Writer.Id, Body: "Hi" });
		}
		const Signals = await ListAbuseSignals(Moderator);
		const Of = (Id: string) => Signals.filter((Row) => Row.UserId === Id).map((Row) => Row.Kind);
		expect([Of(Reported.Id), Of(Fast.Id), Of(Writer.Id), Of(Person.Id)]).toEqual([["reports"], ["posting"], ["contacts"], []]);
	});
});

describe("metrics", () => {
	it("counts each kind of meaningful interaction once, for one community or all", async () => {
		const Community = await MakeCommunity();
		const [Asker, Helper] = [await MakeMember(Community.Id), await MakeMember(Community.Id)];
		const Question = await MakePost(Asker, Community.Id, { Category: "question" });
		await Db.insert(Tables.Comments).values([{ PostId: Question.Id, AuthorId: Asker.Id, Body: "Anyone?" }]);
		expect((await CountMeaningful(2, Community.Id)).at(-1)!.Answered).toBe(0);
		await Db.insert(Tables.Comments).values([{ PostId: Question.Id, AuthorId: Helper.Id, Body: "Yes" }, { PostId: Question.Id, AuthorId: Helper.Id, Body: "Also this" }]);
		const Now = new Date();
		await Db.insert(Tables.HelpRequests).values({ CommunityId: Community.Id, AuthorId: Asker.Id, Title: "Sofa", Category: "carrying", Status: "completed", ClosedAt: Now });
		await Db.insert(Tables.Listings).values({ CommunityId: Community.Id, SellerId: Asker.Id, Type: "free", Title: "Chair", Category: "furniture", Status: "given_away", ExpiresAt: Now });
		const [Event] = await Db.insert(Tables.Events).values({ CommunityId: Community.Id, Title: "Coffee", StartsAt: new Date(Now.getTime() - 3000), EndsAt: new Date(Now.getTime() - 1000) }).returning();
		await Db.insert(Tables.EventAttendees).values([{ EventId: Event!.Id, UserId: Helper.Id, Status: "going" }, { EventId: Event!.Id, UserId: Asker.Id, Status: "declined" }]);
		const Notice = await MakePost(Asker, Community.Id, { Category: "announcement" });
		await Db.insert(Tables.AnnouncementReads).values({ PostId: Notice.Id, UserId: Helper.Id });
		const Weeks = await CountMeaningful(4, Community.Id);
		expect(Weeks).toHaveLength(4);
		expect(Weeks.at(-1)).toMatchObject({ Answered: 1, Attended: 1, Helped: 1, Exchanged: 1, Read: 1, Total: 5 });
		expect((await CountMeaningful(1)).at(-1)!.Total).toBeGreaterThanOrEqual(5);
	});

	it("has a funnel that only narrows, and hides small groups in usage numbers", async () => {
		const Funnel = (await GetFunnel(Support)).map((Step) => Step.People);
		expect(Funnel).toEqual([...Funnel].sort((First, Second) => Second - First));
		await Db.insert(Tables.AnalyticsEvents).values([{ Kind: "tiny_event", UserId: Person.Id }, { Kind: "tiny_event" }]);
		expect((await GetMetrics(Support)).Usage.find((Row) => Row.Kind === "tiny_event")).toEqual({ Kind: "tiny_event", Total: 2, People: null });
	});
});

describe("ambassadors", () => {
	it("applies, is approved by someone else, is thanked publicly, and can leave", async () => {
		const Input = { Area: "Lipová", Motivation: "I would like to start a courtyard breakfast." };
		await ApplyAsAmbassador(Person, Input);
		await expect(ApplyAsAmbassador(Person, Input)).rejects.toMatchObject({ Code: "conflict" });
		expect((await ListApplications(Moderator, "pending")).some((Row) => Row.UserId === Person.Id)).toBe(true);
		expect((await ListAmbassadors(Admin)).some((Row) => Row.Id === Person.Id)).toBe(false);
		await DecideApplication(Moderator, Person.Id, true);
		await expect(DecideApplication(Moderator, Person.Id, false)).rejects.toMatchObject({ Code: "conflict" });
		expect((await ListAmbassadors(Admin)).some((Row) => Row.Id === Person.Id)).toBe(true);
		await LeaveAmbassadors(Person);
		expect((await GetMyAmbassadorship(Person)).Application).toBeNull();
	});

	it("does not let staff approve themselves, and makes a declined person wait", async () => {
		const Input = { Area: "Lipová", Motivation: "I would like to start a courtyard breakfast." };
		const Eager = await Staff("moderator");
		await ApplyAsAmbassador(Eager, Input);
		await expect(DecideApplication(Eager, Eager.Id, true)).rejects.toMatchObject({ Code: "forbidden" });
		await DecideApplication(Admin, Eager.Id, false);
		await expect(ApplyAsAmbassador(Eager, Input)).rejects.toThrow("30 days");
		await Db.update(Tables.AmbassadorApplications).set({ DecidedAt: new Date(Date.now() - 31 * 86_400_000) }).where(eq(Tables.AmbassadorApplications.UserId, Eager.Id));
		await ApplyAsAmbassador(Eager, Input);
	});

	it("attributes people through InvitedBy, once each", async () => {
		const [First, Second] = [await MakeCommunity(), await MakeCommunity()];
		const Joined = await MakeMember(First.Id, "member", { InvitedBy: Person.Id });
		await Db.insert(Tables.Memberships).values({ CommunityId: Second.Id, UserId: Joined.Id, InvitedBy: Person.Id });
		await MakeMember(First.Id, "member", { InvitedBy: Person.Id, Status: "pending" });
		expect(await CountAttribution(Person.Id)).toEqual({ Invited: 1, TookPart: 0, Communities: 2 });
		await MakePost(Joined, First.Id);
		expect((await CountAttribution(Person.Id)).TookPart).toBe(1);
	});
});

describe("reading", () => {
	it("builds health and overview numbers, and pages the audit log", async () => {
		const Health = await GetHealth(Support);
		expect(Health.Database.Bytes).toBeGreaterThan(0);
		expect(Health.Storage!.FreeBytes).toBeGreaterThan(0);
		expect((await GetPlatformOverview(Support)).Weeks).toHaveLength(12);
		const First = await ListAudit(Admin, { Area: "user" });
		expect(First.Rows.every((Row) => Row.Action.startsWith("user."))).toBe(true);
		expect((await ListAudit(Admin, { Query: "' or 1=1 --" })).Rows).toHaveLength(0);
	});

	it("speaks Slovak in the texts it sends", () => {
		expect(MakeT("sk")("Your account is suspended. Reason: {reason}", { reason: "spam" })).toBe("Váš účet je pozastavený. Dôvod: spam");
	});
});
