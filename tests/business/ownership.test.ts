import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";

import { Db, Tables } from "@/server/db";
import { AddUpdate, GetBusiness, HandOverBusiness, LeaveBusiness, RemoveOwner, SaveHours, SavePhotos, SaveServices, SearchSuccessors, SubmitClaim } from "@/server/services/businesses";
import { ListMySponsorships, SubmitSponsorship } from "@/server/services/sponsorships";
import type { Viewer } from "@/server/session";

import { MakeCommunity, MakeMember, MakeUser } from "../support/factory";

let Owner: Viewer;
let Friend: Viewer;
let Stranger: Viewer;
let Shop: typeof Tables.Businesses.$inferSelect;
const Load = async () => (await Db.select().from(Tables.Businesses).where(eq(Tables.Businesses.Id, Shop.Id)))[0]!;

beforeEach(async () => {
	const { Id } = await MakeCommunity({ Kind: "neighborhood", Privacy: "public" });
	[Owner, Friend, Stranger] = [await MakeMember(Id), await Named(Id), await MakeUser()];
	Shop = (await Db.insert(Tables.Businesses).values({ Slug: `own-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, Name: "Corner bakery", Category: "food", OwnerId: Owner.Id, VerifiedAt: new Date(), Address: "Main 1" }).returning())[0]!;
	await SubmitSponsorship(Owner, Shop.Id, { CommunityId: Id, Title: "Fresh bread", Body: "", StartsOn: new Date().toISOString().slice(0, 10), Weeks: 2 });
});

async function Named(CommunityId: string) {
	const Person = await MakeMember(CommunityId);
	await Db.update(Tables.user).set({ name: "Zuzana Nová" }).where(eq(Tables.user.id, Person.Id));
	return Person;
}

describe("managing a shop", () => {
	it("can be handed over to a neighbor", async () => {
		expect((await SearchSuccessors(Owner, Shop.Id, "nova")).map((Row) => Row.Id)).toEqual([Friend.Id]);
		await expect(HandOverBusiness(Owner, Shop.Id, Stranger.Id)).rejects.toMatchObject({ Code: "forbidden" });
		await expect(HandOverBusiness(Friend, Shop.Id, Friend.Id)).rejects.toThrow();
		await HandOverBusiness(Owner, Shop.Id, Friend.Id);
		expect((await Load()).OwnerId).toBe(Friend.Id);
		await expect(HandOverBusiness(Owner, Shop.Id, Friend.Id)).rejects.toMatchObject({ Code: "not_found" });
		expect(await ListMySponsorships(Friend, Shop.Id)).toHaveLength(1);
	});

	it("can be given up, after which someone else can claim it", async () => {
		await LeaveBusiness(Owner, Shop.Id);
		expect(await Load()).toMatchObject({ OwnerId: null, VerifiedAt: null });
		expect(await Db.select().from(Tables.Sponsorships).where(eq(Tables.Sponsorships.BusinessId, Shop.Id))).toEqual([]);
		await SubmitClaim(Friend, Shop.Id, { Evidence: "I bought the bakery last week." });
	});

	it("waits for a running subscription to be cancelled first", async () => {
		await Db.insert(Tables.Subscriptions).values({ BusinessId: Shop.Id, Plan: "business_pro", Status: "active", StripeSubscriptionId: `sub_${Math.random()}` });
		await expect(LeaveBusiness(Owner, Shop.Id)).rejects.toMatchObject({ Code: "conflict" });
	});

	it("can be taken away by staff, with a reason the person reads", async () => {
		const Staff = await MakeUser({ Profile: { PlatformRole: "moderator" } });
		await expect(RemoveOwner(Friend, Shop.Id, "I want it")).rejects.toMatchObject({ Code: "not_found" });
		await expect(RemoveOwner(Staff, Shop.Id, "")).rejects.toThrow();
		await RemoveOwner(Staff, Shop.Id, "The trade license belongs to someone else");
		expect((await Load()).OwnerId).toBeNull();
		const [Notice] = await Db.select().from(Tables.Notifications).where(eq(Tables.Notifications.UserId, Owner.Id));
		expect(Notice).toMatchObject({ Kind: "moderation", Params: { reason: "The trade license belongs to someone else" } });
		await expect(RemoveOwner(Staff, Shop.Id, "Once more")).rejects.toMatchObject({ Code: "conflict" });
	});
});

describe("saving a shop page", () => {
	it("refuses hours and services from an old tab", async () => {
		const Start = { Hours: {}, HourExceptions: [] };
		await SaveHours(Owner, Shop.Id, { 1: [{ Open: "08:00", Close: "16:00" }] }, [], Start);
		await expect(SaveHours(Owner, Shop.Id, { 1: null }, [], Start)).rejects.toMatchObject({ Code: "changed" });
		const Saved = await SaveHours(Owner, Shop.Id, { 1: null }, [], await Load());
		await SaveHours(Owner, Shop.Id, { 2: null }, [], Saved);
		await SaveServices(Owner, Shop.Id, [{ Name: "Cake", Description: "", PriceLabel: "20" }], { Services: [] });
		await expect(SaveServices(Owner, Shop.Id, [], { Services: [] })).rejects.toMatchObject({ Code: "changed" });
	});

	it("keeps photos and services beyond the free plan when a paid plan ends", async () => {
		const Services = Array.from({ length: 5 }, (_Unused, Position) => ({ Name: `Service ${Position}`, Description: "", PriceLabel: "" }));
		const Pilot = (await Db.insert(Tables.PlanGrants).values({ BusinessId: Shop.Id, Plan: "business_pro", Reason: "Pilot", EndsAt: new Date(Date.now() + 1e9) }).returning())[0]!;
		await SaveServices(Owner, Shop.Id, Services);
		const Media = await Db.insert(Tables.Media).values(Array.from({ length: 5 }, () => ({ OwnerId: Owner.Id, Key: crypto.randomUUID(), Mime: "image/webp", Bytes: 1 }))).returning();
		await SavePhotos(Owner, Shop.Id, { LogoId: null, CoverId: null, GalleryIds: Media.map((Row) => Row.Id) });
		await Db.update(Tables.PlanGrants).set({ EndsAt: new Date(0) }).where(eq(Tables.PlanGrants.Id, Pilot.Id));
		const Seen = Services.slice(0, 3);
		await SaveServices(Owner, Shop.Id, [{ ...Seen[0]!, Name: "Renamed" }, ...Seen.slice(1)], { Services: Seen });
		await SavePhotos(Owner, Shop.Id, { LogoId: null, CoverId: null, GalleryIds: Media.slice(0, 2).map((Row) => Row.Id) }, { LogoId: null, CoverId: null, GalleryIds: Media.slice(0, 3).map((Row) => Row.Id) });
		await Db.update(Tables.PlanGrants).set({ EndsAt: new Date(Date.now() + 1e9) }).where(eq(Tables.PlanGrants.Id, Pilot.Id));
		const Page = await GetBusiness(Shop.Slug);
		expect(Page!.Services.map((Row) => Row.Name)).toEqual(["Renamed", "Service 1", "Service 2", "Service 3", "Service 4"]);
		expect(Page!.Gallery).toHaveLength(4);
		await Promise.all([AddUpdate(Owner, Shop.Id, "Open on Sunday"), AddUpdate(Owner, Shop.Id, "Open on Sunday")]);
		expect(await Db.select().from(Tables.BusinessUpdates).where(eq(Tables.BusinessUpdates.BusinessId, Shop.Id))).toHaveLength(1);
	});
});
