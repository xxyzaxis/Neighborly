import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";

import { AddDays, Today } from "@/lib/zoned";
import { Db, Tables } from "@/server/db";
import { GetBusinessPlan, GetCommunityPlan, HasOrganizationPlan } from "@/server/plans";
import { CreateAppeal } from "@/server/services/appeals";
import { GetBilling } from "@/server/services/billing";
import { CreateOrganization, LinkCommunity } from "@/server/services/organizations";
import { DeclinePilot, GrantPilot, ListPilotRequests, ListPilots, RequestPilot, RevokePilot } from "@/server/services/pilots";
import { CountQueues, ListOrganizationsForPlatform, SetTicketStatus, SuspendUser, UnsuspendUser } from "@/server/services/platform";
import type { Viewer } from "@/server/session";

import { MakeCommunity, MakeMember, MakeUser } from "../support/factory";

let Admin: Viewer;
let Owner: Viewer;
let Resident: Viewer;
let Target: { Kind: "community"; Id: string };
const In = (Days: number) => AddDays(Today(), Days);

beforeEach(async () => {
	Admin = await MakeUser({ Profile: { PlatformRole: "admin" } });
	const { Id } = await MakeCommunity();
	Target = { Kind: "community", Id };
	[Owner, Resident] = [await MakeMember(Id, "owner"), await MakeMember(Id)];
});

describe("a pilot", () => {
	it("switches the tools on until its date, ends by itself, and can be revoked", async () => {
		const { Id } = await GrantPilot(Admin, Target, { Plan: "pro", Until: In(30), Reason: "First pilot house" });
		expect(await GetCommunityPlan(Target.Id)).toMatchObject({ Plan: "pro", Entitlements: { Facilities: true } });
		expect((await GetBilling(Owner, Target)).Pilot).toMatchObject({ Plan: "pro" });
		expect(await Db.select().from(Tables.Subscriptions).where(eq(Tables.Subscriptions.CommunityId, Target.Id))).toEqual([]);
		await Db.update(Tables.PlanGrants).set({ EndsAt: new Date(Date.now() - 1000) }).where(eq(Tables.PlanGrants.Id, Id));
		expect((await GetCommunityPlan(Target.Id)).Plan).toBe("free");
		expect(await GetBilling(Owner, Target)).toMatchObject({ Pilot: null, PilotEnded: { Plan: "pro" } });
		const Next = await GrantPilot(Admin, Target, { Plan: "plus", Until: In(30), Reason: "Once more" });
		await RevokePilot(Admin, Next.Id, "They stopped using it");
		expect((await GetCommunityPlan(Target.Id)).Plan).toBe("free");
		await expect(RevokePilot(Admin, Next.Id, "Again")).rejects.toMatchObject({ Code: "conflict" });
		const Logged = await Db.select().from(Tables.AuditLogs).where(eq(Tables.AuditLogs.CommunityId, Target.Id));
		expect(Logged.map((Row) => Row.Action).sort()).toEqual(["pilot.granted", "pilot.granted", "pilot.revoked"]);
	});

	it("is granted once by a double click", async () => {
		const Give = () => GrantPilot(Admin, Target, { Plan: "pro", Until: In(30), Reason: "First pilot house" });
		const [First, Second] = await Promise.all([Give(), Give()]);
		expect(First.Id).toBe(Second.Id);
		expect((await Db.select().from(Tables.Notifications).where(eq(Tables.Notifications.UserId, Owner.Id))).filter((Row) => Row.Template.includes("pilot"))).toHaveLength(1);
	});

	it("does nothing beside a paid plan", async () => {
		await GrantPilot(Admin, Target, { Plan: "plus", Until: In(30), Reason: "First pilot house" });
		await Db.insert(Tables.Subscriptions).values({ CommunityId: Target.Id, Plan: "pro", Status: "active" });
		expect(await GetCommunityPlan(Target.Id)).toMatchObject({ Plan: "pro", PilotUntil: null });
		expect((await GetBilling(Owner, Target)).Pilot).toBeNull();
		await expect(GrantPilot(Admin, Target, { Plan: "pro", Until: In(60), Reason: "Longer" })).rejects.toMatchObject({ Code: "conflict" });
	});

	it("needs a platform administrator, a reason, and a sensible date", async () => {
		const Support = await MakeUser({ Profile: { PlatformRole: "moderator" } });
		await expect(GrantPilot(Support, Target, { Plan: "pro", Until: In(30), Reason: "No right" })).rejects.toMatchObject({ Code: "not_found" });
		await expect(GrantPilot(Owner, Target, { Plan: "pro", Until: In(30), Reason: "No right" })).rejects.toMatchObject({ Code: "not_found" });
		await expect(GrantPilot(Admin, Target, { Plan: "pro", Until: In(30), Reason: "" })).rejects.toThrow();
		await expect(GrantPilot(Admin, Target, { Plan: "pro", Until: In(500), Reason: "Too long" })).rejects.toMatchObject({ Field: "Until" });
		await expect(GrantPilot(Admin, Target, { Plan: "business_pro", Until: In(30), Reason: "Wrong kind" })).rejects.toMatchObject({ Field: "Plan" });
	});

	it("of an organization covers its buildings, and of a business gives it the paid page", async () => {
		const { Slug } = await CreateOrganization(Owner, { Name: "House care", Kind: "property_manager" });
		await LinkCommunity(Owner, Slug, Target.Id);
		const Row = (await ListOrganizationsForPlatform(Admin)).find((Item) => Item.Name === "House care" && Item.Owner === Owner.Name && Item.Communities === 1)!;
		await GrantPilot(Admin, { Kind: "organization", Id: Row.Id }, { Plan: "organization", Until: In(30), Reason: "Property manager pilot" });
		expect(await HasOrganizationPlan(Row.Id)).toBe(true);
		expect(await GetCommunityPlan(Target.Id)).toMatchObject({ Plan: "organization", Entitlements: { LinkedCommunities: true } });
		expect(await GetBilling(Owner, Target)).toMatchObject({ CoveredBy: "House care", CanAskForPilot: false });
		const [Shop] = await Db.insert(Tables.Businesses).values({ Slug: `pilot-${Date.now()}`, Name: "Pilot shop", Category: "repair", OwnerId: Owner.Id, Address: "Main 1" }).returning();
		await GrantPilot(Admin, { Kind: "business", Id: Shop!.Id }, { Plan: "business_pro", Until: In(30), Reason: "Shop pilot" });
		expect((await GetBusinessPlan(Shop!.Id)).Plan).toBe("business_pro");
	});

	it("can be asked for while payments are closed, once, and is answered", async () => {
		await expect(RequestPilot(Resident, Target, "We want to book the laundry room")).rejects.toMatchObject({ Code: "forbidden" });
		await Promise.all([RequestPilot(Owner, Target, "We want to book the laundry room"), RequestPilot(Owner, Target, "We want to book the laundry room")]);
		const Mine = async () => (await ListPilotRequests(Admin)).filter((Row) => Row.Target.Id === Target.Id);
		expect(await Mine()).toHaveLength(1);
		expect(await GetBilling(Owner, Target)).toMatchObject({ CanAskForPilot: false, PilotRequest: { Status: "pending" } });
		await DeclinePilot(Admin, (await Mine())[0]!.Id, "Full for now");
		expect(await GetBilling(Owner, Target)).toMatchObject({ CanAskForPilot: true, PilotRequest: { DecisionNote: "Full for now" } });
		await RequestPilot(Owner, Target, "Please, we have 24 flats");
		await GrantPilot(Admin, Target, { Plan: "pro", Until: In(30), Reason: "Asked twice" });
		expect(await Mine()).toEqual([]);
		expect((await ListPilots(Admin, "running")).Rows.some((Row) => Row.Target.Id === Target.Id)).toBe(true);
	});
});

describe("the platform queues", () => {
	it("count only appeals that the platform decides", async () => {
		const Before = (await CountQueues(Admin)).Appeals;
		await MakeMember(Target.Id, "admin");
		const Warn = async (CommunityId: string | null) => (await Db.insert(Tables.ModerationActions).values({ CommunityId, ModeratorId: CommunityId ? Owner.Id : Admin.Id, TargetUserId: Resident.Id, Kind: "warn", Reason: "Because" }).returning())[0]!.Id;
		await CreateAppeal(Resident, await Warn(Target.Id), "This was not me at all");
		expect((await CountQueues(Admin)).Appeals).toBe(Before);
		await CreateAppeal(Resident, await Warn(null), "This was not me at all");
		expect((await CountQueues(Admin)).Appeals).toBe(Before + 1);
	});

	it("settle an appeal when the decision itself is lifted", async () => {
		await SuspendUser(Admin, Resident.Id, { Reason: "Spam in three communities", Until: new Date(Date.now() + 7 * 86_400_000) });
		const [Action] = await Db.select().from(Tables.ModerationActions).where(eq(Tables.ModerationActions.TargetUserId, Resident.Id));
		const { Id } = await CreateAppeal(Resident, Action!.Id, "It was my nephew on my phone");
		await UnsuspendUser(Admin, Resident.Id, "Explained and believable");
		const [Appeal] = await Db.select().from(Tables.Appeals).where(eq(Tables.Appeals.Id, Id));
		expect(Appeal).toMatchObject({ Status: "overturned" });
	});

	it("tell the person that a ticket was closed without an answer, once", async () => {
		const [Ticket] = await Db.insert(Tables.SupportTickets).values({ UserId: Resident.Id, Email: Resident.Email, Topic: "other", Body: "Hello, is anybody there" }).returning();
		await SetTicketStatus(Admin, Ticket!.Id, "closed");
		await SetTicketStatus(Admin, Ticket!.Id, "closed");
		expect((await Db.select().from(Tables.Notifications).where(eq(Tables.Notifications.UserId, Resident.Id))).filter((Row) => Row.Template.includes("closed without an answer"))).toHaveLength(1);
	});
});
