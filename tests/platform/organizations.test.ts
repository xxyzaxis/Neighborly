import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";

import { Db, Tables } from "@/server/db";
import { GetCommunityPlan } from "@/server/plans";
import type { Viewer } from "@/server/session";
import { GetBilling, StartCheckout } from "@/server/services/billing";
import { AddColleague, CreateOrganization, DeleteOrganization, GetPortal, LinkCommunity, ListMyOrganizations, RemoveColleague, SearchColleagues, SetColleagueRole, UnlinkCommunity, UpdateOrganization } from "@/server/services/organizations";

import { MakeCommunity, MakeMember, MakeUser } from "../support/factory";

let Owner: Viewer;
let Resident: Viewer;
let CommunityId: string;
let Slug: string;

beforeEach(async () => {
	CommunityId = (await MakeCommunity()).Id;
	Owner = await MakeMember(CommunityId, "owner");
	Resident = await MakeMember(CommunityId);
	Slug = (await CreateOrganization(Owner, { Name: "Správa Lipa", Kind: "property_manager" })).Slug;
});

async function Subscribe(Overrides = {}) {
	const [Row] = await Db.select().from(Tables.Organizations).where(eq(Tables.Organizations.Slug, Slug));
	await Db.insert(Tables.Subscriptions).values({ OrganizationId: Row!.Id, Plan: "organization", Status: "active", CurrentPeriodEnd: new Date(Date.now() + 1e9), ...Overrides });
}

describe("organizations", () => {
	it("creates a unique address and is invisible to outsiders", async () => {
		expect((await CreateOrganization(Owner, { Name: "Správa Lipa", Kind: "other" })).Slug).not.toBe(Slug);
		expect((await ListMyOrganizations(Owner)).length).toBe(2);
		await expect(GetPortal(Resident, Slug)).rejects.toMatchObject({ Code: "not_found" });
		await expect(CreateOrganization({ ...Owner, SuspendedUntil: new Date(Date.now() + 1e9) }, { Name: "Another", Kind: "other" })).rejects.toMatchObject({ Code: "forbidden" });
		await expect(CreateOrganization(Owner, { Name: "x", Kind: "other" })).rejects.toThrow();
	});

	it("links only a community the person owns, once", async () => {
		const Foreign = await MakeCommunity();
		await MakeMember(Foreign.Id, "owner");
		await expect(LinkCommunity(Owner, Slug, Foreign.Id)).rejects.toMatchObject({ Code: "forbidden" });
		await Db.insert(Tables.Memberships).values({ CommunityId: Foreign.Id, UserId: Owner.Id, Role: "admin" });
		await expect(LinkCommunity(Owner, Slug, Foreign.Id)).rejects.toMatchObject({ Code: "forbidden" });
		await LinkCommunity(Owner, Slug, CommunityId);
		await expect(LinkCommunity(Owner, Slug, CommunityId)).rejects.toMatchObject({ Code: "conflict" });
		await UnlinkCommunity(Owner, Slug, CommunityId);
		await expect(UnlinkCommunity(Owner, Slug, CommunityId)).rejects.toMatchObject({ Code: "not_found" });
	});

	it("covers linked communities while the subscription runs, and stops when unlinked or ended", async () => {
		await LinkCommunity(Owner, Slug, CommunityId);
		expect((await GetCommunityPlan(CommunityId)).Plan).toBe("free");
		await Subscribe();
		expect((await GetCommunityPlan(CommunityId)).Plan).toBe("organization");
		expect((await GetBilling(Owner, { Kind: "community", Id: CommunityId })).CoveredBy).toBe("Správa Lipa");
		await expect(StartCheckout(Owner, { Kind: "community", Id: CommunityId }, { Plan: "pro", Interval: "month" })).rejects.toThrow("already covers");
		await UnlinkCommunity(Owner, Slug, CommunityId);
		expect((await GetCommunityPlan(CommunityId)).Plan).toBe("free");
	});

	it("shows the overview numbers only with the plan", async () => {
		await LinkCommunity(Owner, Slug, CommunityId);
		await MakeMember(CommunityId, "member", { Status: "pending" });
		await Db.insert(Tables.Reports).values({ CommunityId, Reason: "spam" });
		const Before = await GetPortal(Owner, Slug);
		expect([Before.HasPlan, Before.Communities[0]!.Numbers]).toEqual([false, null]);
		await Subscribe();
		expect((await GetPortal(Owner, Slug)).Communities[0]!.Numbers).toMatchObject({ Members: 2, Pending: 1, Reports: 1 });
		await Db.update(Tables.Subscriptions).set({ Status: "past_due", CurrentPeriodEnd: new Date(Date.now() - 15 * 86_400_000) });
		expect((await GetPortal(Owner, Slug)).HasPlan).toBe(false);
	});

	it("adds only people from communities the person administers", async () => {
		const Stranger = await MakeUser({ Name: "Total Stranger" });
		expect(await SearchColleagues(Owner, Slug, "Total Stranger")).toEqual([]);
		await expect(AddColleague(Owner, Slug, Stranger.Id, "member")).rejects.toMatchObject({ Code: "forbidden" });
		await AddColleague(Owner, Slug, Resident.Id, "member");
		await expect(AddColleague(Owner, Slug, Resident.Id, "member")).rejects.toMatchObject({ Code: "conflict" });
		expect((await GetPortal(Resident, Slug)).CanManage).toBe(false);
		await expect(LinkCommunity(Resident, Slug, CommunityId)).rejects.toMatchObject({ Code: "forbidden" });
		await expect(UpdateOrganization(Resident, Slug, { Name: "Mine now", Kind: "other" })).rejects.toMatchObject({ Code: "forbidden" });
		await expect(SearchColleagues(Resident, Slug, "Test")).rejects.toMatchObject({ Code: "forbidden" });
	});

	it("keeps at least one owner and lets only owners change roles", async () => {
		await AddColleague(Owner, Slug, Resident.Id, "admin");
		await expect(SetColleagueRole(Resident, Slug, Resident.Id, "owner")).rejects.toMatchObject({ Code: "forbidden" });
		await expect(RemoveColleague(Resident, Slug, Owner.Id)).rejects.toMatchObject({ Code: "forbidden" });
		await expect(RemoveColleague(Owner, Slug, Owner.Id)).rejects.toMatchObject({ Code: "conflict" });
		await expect(SetColleagueRole(Owner, Slug, Owner.Id, "member")).rejects.toMatchObject({ Code: "conflict" });
		await SetColleagueRole(Owner, Slug, Resident.Id, "owner");
		await RemoveColleague(Owner, Slug, Owner.Id);
		await expect(GetPortal(Owner, Slug)).rejects.toMatchObject({ Code: "not_found" });
	});

	it("loses the verified mark when renamed", async () => {
		await Db.update(Tables.Organizations).set({ VerifiedAt: new Date() }).where(eq(Tables.Organizations.Slug, Slug));
		await UpdateOrganization(Owner, Slug, { Name: "Správa Lipa", Kind: "property_manager", Description: "New words" });
		expect((await GetPortal(Owner, Slug)).Organization.IsVerified).toBe(true);
		await UpdateOrganization(Owner, Slug, { Name: "Mesto Lipová", Kind: "municipality" });
		expect((await GetPortal(Owner, Slug)).Organization.IsVerified).toBe(false);
	});

	it("cannot be deleted while it is paid for, and leaves communities alone", async () => {
		await LinkCommunity(Owner, Slug, CommunityId);
		await Subscribe();
		await expect(DeleteOrganization(Owner, Slug)).rejects.toMatchObject({ Code: "conflict" });
		await Db.update(Tables.Subscriptions).set({ Status: "canceled" });
		await DeleteOrganization(Owner, Slug);
		const [Community] = await Db.select().from(Tables.Communities).where(eq(Tables.Communities.Id, CommunityId));
		expect(Community).toMatchObject({ OrganizationId: null, DeletedAt: null });
	});
});
