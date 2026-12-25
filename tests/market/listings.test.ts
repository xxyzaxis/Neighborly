import { and, eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";

import { Db, Tables } from "@/server/db";
import { LoadViewer, type Viewer } from "@/server/session";
import { CreateListing, DeleteListing, ExpireListings, GetListing, ListListings, ListMyListings, RenewListing, SetListingStatus, UpdateListing, type ListingInput } from "@/server/services/listings";

import { Join, MakeCommunity, MakeMember, MakeUser } from "../support/factory";

let CommunityId: string;
let Seller: Viewer;
let Neighbor: Viewer;
const Desk: ListingInput = { Type: "sale", Title: "Oak writing desk", Description: "Solid, some scratches", PriceCents: 6000, Category: "furniture", Condition: "good", Area: "Near the school" };
const Row = async (Id: string) => (await Db.select().from(Tables.Listings).where(eq(Tables.Listings.Id, Id)))[0]!;
const MakeMedia = async (Owner: Viewer) => (await Db.insert(Tables.Media).values({ OwnerId: Owner.Id, Key: crypto.randomUUID(), Mime: "image/webp", Bytes: 1 }).returning())[0]!.Id;

beforeEach(async () => {
	CommunityId = (await MakeCommunity()).Id;
	Seller = await MakeMember(CommunityId);
	Neighbor = await MakeMember(CommunityId);
});

describe("listings", () => {
	it("creates a listing with photos and one companion post", async () => {
		const MediaId = await MakeMedia(Seller);
		const { Id } = await CreateListing(Seller, { ...Desk, CommunityId, MediaIds: [MediaId] });
		const Found = await GetListing(Neighbor, Id);
		expect(Found).toMatchObject({ Title: "Oak writing desk", PriceCents: 6000, Status: "available", IsMine: false });
		expect(Found.Images.map((Image) => Image.Id)).toEqual([MediaId]);
		const Posts = await Db.select().from(Tables.Posts).where(eq(Tables.Posts.ListingId, Id));
		expect(Posts).toHaveLength(1);
		expect(Posts[0]).toMatchObject({ Category: "marketplace", CommunityId });
		expect((await Db.select().from(Tables.Media).where(eq(Tables.Media.Id, MediaId)))[0]).toMatchObject({ Scope: "community", ScopeId: CommunityId });
	});

	it("never exposes the seller's email", async () => {
		const { Id } = await CreateListing(Seller, { ...Desk, CommunityId });
		expect(JSON.stringify(await GetListing(Neighbor, Id))).not.toContain(Seller.Email);
	});

	it("applies the price rules of each type", async () => {
		await expect(CreateListing(Seller, { ...Desk, PriceCents: null, CommunityId })).rejects.toMatchObject({ Field: "PriceCents" });
		const Gift = await CreateListing(Seller, { ...Desk, Type: "free", CommunityId });
		expect((await Row(Gift.Id)).PriceCents).toBeNull();
		const Wish = await CreateListing(Seller, { ...Desk, Type: "wanted", CommunityId });
		expect(await Row(Wish.Id)).toMatchObject({ PriceCents: 6000, Condition: null });
		const Lesson = await CreateListing(Seller, { ...Desk, Type: "service", PriceCents: 1500, PriceNote: "per hour", CommunityId });
		expect(await Row(Lesson.Id)).toMatchObject({ PriceCents: 1500, PriceNote: "per hour" });
	});

	it("keeps outsiders, pending, suspended, restricted, and unconfirmed people out", async () => {
		const { Id } = await CreateListing(Seller, { ...Desk, CommunityId });
		const Outsider = await MakeUser();
		const Pending = await MakeMember(CommunityId, "member", { Status: "pending" });
		for (const Person of [Outsider, Pending]) {
			await expect(GetListing(Person, Id)).rejects.toMatchObject({ Code: "not_found" });
			expect((await ListListings(Person, { CommunityIds: [CommunityId] })).Items).toEqual([]);
			await expect(CreateListing(Person, { ...Desk, CommunityId })).rejects.toMatchObject({ Code: "forbidden" });
		}
		const Suspended = await Join(await MakeUser({ Profile: { SuspendedUntil: new Date(Date.now() + 1e8) } }), CommunityId);
		const Unconfirmed = await Join(await MakeUser({ EmailVerified: false }), CommunityId);
		const Restricted = await MakeMember(CommunityId, "member", { RestrictedUntil: new Date(Date.now() + 1e8) });
		for (const Person of [Suspended, Unconfirmed, Restricted]) await expect(CreateListing(Person, { ...Desk, CommunityId })).rejects.toMatchObject({ Code: "forbidden" });
	});

	it("only lets the seller change a listing, not even staff", async () => {
		const { Id } = await CreateListing(Seller, { ...Desk, CommunityId });
		const Admin = await MakeMember(CommunityId, "admin");
		for (const Person of [Neighbor, Admin]) {
			await expect(UpdateListing(Person, Id, Desk)).rejects.toMatchObject({ Code: "not_found" });
			await expect(SetListingStatus(Person, Id, "sold")).rejects.toMatchObject({ Code: "not_found" });
			await expect(DeleteListing(Person, Id)).rejects.toMatchObject({ Code: "not_found" });
			await expect(RenewListing(Person, Id)).rejects.toMatchObject({ Code: "not_found" });
		}
	});

	it("refuses another person's photo", async () => {
		await expect(CreateListing(Seller, { ...Desk, CommunityId, MediaIds: [await MakeMedia(Neighbor)] })).rejects.toThrow("no longer available");
		expect((await ListMyListings(Seller)).length).toBe(0);
	});

	it("hides listings between blocked people and after moderation", async () => {
		const { Id } = await CreateListing(Seller, { ...Desk, CommunityId });
		await Db.insert(Tables.Blocks).values({ BlockerId: Seller.Id, BlockedId: Neighbor.Id });
		await expect(GetListing(Neighbor, Id)).rejects.toMatchObject({ Code: "not_found" });
		expect((await ListListings(Neighbor, { CommunityIds: [CommunityId] })).Total).toBe(0);
		const Third = await MakeMember(CommunityId);
		expect((await ListListings(Third, { CommunityIds: [CommunityId] })).Total).toBe(1);
		await Db.update(Tables.Posts).set({ RemovedAt: new Date() }).where(eq(Tables.Posts.ListingId, Id));
		await expect(GetListing(Third, Id)).rejects.toMatchObject({ Code: "not_found" });
		await expect(SetListingStatus(Seller, Id, "sold")).rejects.toMatchObject({ Code: "not_found" });
	});

	it("filters by type, price, condition, text with typos and accents, and saved", async () => {
		const Table = await CreateListing(Seller, { ...Desk, CommunityId });
		await CreateListing(Seller, { ...Desk, Type: "free", Title: "Detská stolička", Category: "kids", Condition: "fair", CommunityId });
		const Bike = await CreateListing(Seller, { ...Desk, Title: "Mountain bicycle", Category: "vehicles", PriceCents: 18000, CommunityId });
		const Titles = async (Filter: object) => (await ListListings(Neighbor, { CommunityIds: [CommunityId], ...Filter })).Items.map((Item) => Item.Title);
		expect(await Titles({ Type: "free" })).toEqual(["Detská stolička"]);
		expect(await Titles({ MinCents: 10000 })).toEqual(["Mountain bicycle"]);
		expect(await Titles({ MaxCents: 7000, Type: "sale" })).toEqual(["Oak writing desk"]);
		expect(await Titles({ Query: "detska" })).toEqual(["Detská stolička"]);
		expect(await Titles({ Query: "bicicle" })).toEqual(["Mountain bicycle"]);
		expect(await Titles({ Query: "%" })).toEqual([]);
		expect(await Titles({ Sort: "price_high" })).toEqual(["Mountain bicycle", "Oak writing desk", "Detská stolička"]);
		await Db.insert(Tables.SavedItems).values({ UserId: Neighbor.Id, ListingId: Bike.Id });
		expect(await Titles({ IsSavedOnly: true })).toEqual(["Mountain bicycle"]);
		await SetListingStatus(Seller, Table.Id, "sold");
		expect(await Titles({ Type: "sale" })).toEqual(["Mountain bicycle"]);
	});

	it("accepts only statuses that fit the type", async () => {
		const { Id } = await CreateListing(Seller, { ...Desk, CommunityId });
		await expect(SetListingStatus(Seller, Id, "given_away")).rejects.toThrow("does not fit");
		await expect(SetListingStatus(Seller, Id, "expired")).rejects.toThrow("does not fit");
		await SetListingStatus(Seller, Id, "reserved");
		expect((await Row(Id)).Status).toBe("reserved");
	});

	it("expires old listings once, tells the seller, and renews them", async () => {
		const { Id } = await CreateListing(Seller, { ...Desk, CommunityId });
		await Db.update(Tables.Listings).set({ ExpiresAt: new Date(Date.now() - 1000) }).where(eq(Tables.Listings.Id, Id));
		expect((await ListListings(Neighbor, { CommunityIds: [CommunityId] })).Total).toBe(0);
		await ExpireListings();
		await ExpireListings();
		expect((await Row(Id)).Status).toBe("expired");
		expect(await Db.select().from(Tables.Notifications).where(and(eq(Tables.Notifications.UserId, Seller.Id), eq(Tables.Notifications.Kind, "listing")))).toHaveLength(1);
		await RenewListing(Seller, Id);
		expect((await Row(Id)).Status).toBe("available");
		expect((await Row(Id)).ExpiresAt.getTime()).toBeGreaterThan(Date.now() + 29 * 86_400_000);
	});

	it("deletes the companion post with the listing", async () => {
		const { Id } = await CreateListing(Seller, { ...Desk, CommunityId });
		await DeleteListing(Seller, Id);
		await expect(GetListing(Seller, Id)).rejects.toMatchObject({ Code: "not_found" });
		expect((await Db.select().from(Tables.Posts).where(eq(Tables.Posts.ListingId, Id)))[0]!.DeletedAt).not.toBeNull();
	});

	it("treats malformed ids as missing", async () => {
		await expect(GetListing(Seller, "nope")).rejects.toMatchObject({ Code: "not_found" });
		expect((await LoadViewer(Seller.Id))!.Id).toBe(Seller.Id);
	});

	it("tells people who saved it once when it is cheaper, reserved, or gone", async () => {
		const { Id } = await CreateListing(Seller, { ...Desk, CommunityId });
		const Left = await MakeMember(CommunityId, "member", { Status: "pending" });
		await Db.insert(Tables.SavedItems).values([{ UserId: Neighbor.Id, ListingId: Id }, { UserId: Left.Id, ListingId: Id }]);
		await Db.update(Tables.Profiles).set({ Language: "sk" }).where(eq(Tables.Profiles.UserId, Neighbor.Id));
		const Notes = async (Person: Viewer) => (await Db.select().from(Tables.Notifications).where(eq(Tables.Notifications.UserId, Person.Id)).orderBy(Tables.Notifications.CreatedAt)).map((Row) => [Row.GroupKey!.split(":")[2], Row.Params.price]);
		const Reprice = (PriceCents: number) => UpdateListing(Seller, Id, { ...Desk, PriceCents });
		const ReadAll = () => Db.update(Tables.Notifications).set({ ReadAt: new Date() });
		await Reprice(7000);
		expect(await Notes(Neighbor)).toEqual([]);
		await Reprice(5000);
		expect(await Notes(Neighbor)).toMatchObject([["price", expect.stringContaining("50\u00a0€")]]);
		await ReadAll();
		await Reprice(9000);
		await Reprice(5000);
		expect(await Notes(Neighbor)).toHaveLength(1);
		await Reprice(4000);
		expect(await Notes(Neighbor)).toHaveLength(2);
		await ReadAll();
		for (const Status of ["reserved", "available", "reserved", "sold", "available", "sold"]) {
			await SetListingStatus(Seller, Id, Status);
			await ReadAll();
		}
		expect((await Notes(Neighbor)).map(([Name]) => Name)).toEqual(["price", "price", "reserved", "gone"]);
		expect(await Notes(Left)).toEqual([]);
		expect((await Notes(Seller))).toEqual([]);
	});

	it("keeps your own listing visible and deletable after you leave", async () => {
		const { Id } = await CreateListing(Seller, { ...Desk, CommunityId });
		await Db.delete(Tables.Memberships).where(and(eq(Tables.Memberships.UserId, Seller.Id), eq(Tables.Memberships.CommunityId, CommunityId)));
		expect(await GetListing(Seller, Id)).toMatchObject({ IsMine: true, IsLeft: true });
		expect((await ListMyListings(Seller)).map((Item) => Item.Id)).toEqual([Id]);
		await expect(UpdateListing(Seller, Id, Desk)).rejects.toMatchObject({ Code: "forbidden" });
		await expect(SetListingStatus(Seller, Id, "reserved")).rejects.toMatchObject({ Code: "forbidden" });
		await SetListingStatus(Seller, Id, "sold");
		await DeleteListing(Seller, Id);
		expect(await ListMyListings(Seller)).toEqual([]);
		await expect(GetListing(await MakeUser(), Id)).rejects.toMatchObject({ Code: "not_found" });
	});
});
