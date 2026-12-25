import { and, eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";

import { ClusterPoints } from "@/features/discover/geometry";
import { OpenStatus, type Hours } from "@/features/business/hours";
import { Db, Tables } from "@/server/db";
import { GetBusiness, GetBusinessAnalytics, AddUpdate, DecideClaim, ListBusinesses, ListClaims, OpenNow, RecordVisit, RemoveBusiness, SaveHours, SavePhotos, SaveServices, SubmitClaim, SuggestBusiness, UpdateBusiness } from "@/server/services/businesses";
import { GetDiscover, GetMapPoints } from "@/server/services/discover";
import { DeleteReview, ListReviews, ReplyToReview, SaveReview, SetReviewRemoved } from "@/server/services/reviews";
import { DecideSponsorship, HideSponsorship, ListSponsorships, PickSponsorship, RecordImpression, RecordSponsorshipPayment, SubmitSponsorship, WithdrawSponsorship } from "@/server/services/sponsorships";
import type { Viewer } from "@/server/session";

import { Join, MakeCommunity, MakeMember, MakeUser } from "../support/factory";

const Old = { CreatedAt: new Date(Date.now() - 30 * 86_400_000) };
const Spot = { Lat: 48.1484, Lng: 17.1716 };
let Counter = 0;
let PlaceId: string;
const Input = (Changes = {}) => ({ Name: `Test shop ${Counter++}`, Category: "food" as const, Address: "Main 1", PlaceId, ...Spot, ...Changes });
let Admin: Viewer;
let Community: { Id: string };
let Owner: Viewer;
let Neighbor: Viewer;

async function MakeBusiness(Person: Viewer | null, Changes: Partial<typeof Tables.Businesses.$inferInsert> = {}) {
	const Name = `Shop ${Counter++}`;
	const [Row] = await Db.insert(Tables.Businesses).values({ Slug: `shop-${Counter}-${Date.now()}`, Name, Category: "food", OwnerId: Person?.Id, Address: "Main 1", PlaceId, ...Spot, ...Changes }).returning();
	return Row!;
}
const GoPro = (BusinessId: string, Status: "active" | "canceled" = "active") => Db.insert(Tables.Subscriptions).values({ BusinessId, Plan: "business_pro", Status, CurrentPeriodEnd: new Date(Date.now() + 86_400_000) });
const Load = async (Id: string) => (await Db.select().from(Tables.Businesses).where(eq(Tables.Businesses.Id, Id)))[0]!;
const MakeImage = async (Person: Viewer, Scope: "private" | "community" = "private") => (await Db.insert(Tables.Media).values({ OwnerId: Person.Id, Key: crypto.randomUUID(), Mime: "image/webp", Bytes: 1, Scope }).returning())[0]!.Id;

beforeAll(async () => {
	PlaceId = (await Db.insert(Tables.Places).values({ Name: "Ružinov shops", ...Spot }).returning())[0]!.Id;
	Admin = await MakeUser({ Profile: { PlatformRole: "admin" } });
	Community = await MakeCommunity({ Kind: "neighborhood", ...Spot });
	Owner = await Join(await MakeUser({ Profile: Old }), Community.Id);
	Neighbor = await Join(await MakeUser({ Profile: Old }), Community.Id);
});

describe("opening hours", () => {
	const Week: Hours = { "1": { Open: "08:00", Close: "18:00" }, "5": { Open: "17:00", Close: "02:00" }, "7": { Open: "22:00", Close: "01:00" } };
	const Cases: [string, boolean][] = [
		["2026-12-28T06:59:00Z", false], ["2026-12-28T07:00:00Z", true], ["2026-12-28T16:59:00Z", true], ["2026-12-28T17:00:00Z", false],
		["2026-12-25T16:00:00Z", true], ["2026-12-26T00:59:00Z", true], ["2026-12-26T01:00:00Z", false],
		["2026-12-27T23:30:00Z", true], ["2026-12-28T00:00:00Z", false], ["2026-07-06T06:00:00Z", true], ["2026-07-06T05:59:00Z", false],
	];
	it("handles past midnight, the week boundary, and summer time the same way in code and in SQL", async () => {
		const Shop = await MakeBusiness(null, { Hours: Week });
		for (const [Moment, Expected] of Cases) {
			const [Row] = await Db.select({ IsOpen: OpenNow(new Date(Moment)) }).from(Tables.Businesses).where(eq(Tables.Businesses.Id, Shop.Id));
			expect(OpenStatus(Week, new Date(Moment)).IsOpen, Moment).toBe(Expected);
			expect(Row!.IsOpen, `sql ${Moment}`).toBe(Expected);
		}
	});
	it("names the next opening and stays silent when hours are unknown", () => {
		expect(OpenStatus(Week, new Date("2026-12-28T18:00:00Z"))).toMatchObject({ IsOpen: false, NextDay: 5, NextTime: "17:00" });
		expect(OpenStatus({}).IsKnown).toBe(false);
		expect(OpenStatus({ "1": { Open: "08:00", Close: "12:00" } }, new Date("2026-12-28T18:00:00Z"))).toMatchObject({ NextDay: 1 });
	});
	it("refuses broken hours", async () => {
		const Shop = await MakeBusiness(Owner);
		await expect(SaveHours(Owner, Shop.Id, { "1": { Open: "25:00", Close: "26:00" } })).rejects.toThrow();
		await expect(SaveHours(Owner, Shop.Id, { "1": { Open: "08:00", Close: "08:00" } })).rejects.toThrow();
		await SaveHours(Owner, Shop.Id, { "1": { Open: "08:00", Close: "02:00" }, "2": null });
		expect((await Load(Shop.Id)).Hours["1"]).toEqual([{ Open: "08:00", Close: "02:00" }]);
	});
});

describe("directory", () => {
	it("accepts a suggestion, prevents duplicates, and refuses suspended or unconfirmed people", async () => {
		const Person = await MakeUser();
		const Created = await SuggestBusiness(Person, Input({ Name: "Čajovňa Žltá", Website: "example.com" }));
		expect(Created.Slug).toBe("cajovna-zlta");
		const Found = (await GetBusiness(Created.Slug))!;
		expect([Found.OwnerId, Found.IsVerified, Found.Website]).toEqual([null, false, "https://example.com"]);
		expect(Found).not.toHaveProperty("AddedBy");
		await expect(SuggestBusiness(Neighbor, Input({ Name: "cajovna zlta" }))).rejects.toThrow("already in the directory");
		await expect(SuggestBusiness(Person, Input({ Website: "javascript:alert(1)" }))).rejects.toThrow();
		await expect(SuggestBusiness(Person, Input({ Address: "" }))).rejects.toThrow("address or the area");
		await expect(SuggestBusiness(await MakeUser({ EmailVerified: false }), Input())).rejects.toThrow("Confirm your email");
		await expect(SuggestBusiness(await MakeUser({ Profile: { SuspendedUntil: new Date(Date.now() + 1e6) } }), Input())).rejects.toThrow("suspended");
	});
	it("searches without diacritics and through services, filters, and treats wildcards as text", async () => {
		const Shop = await MakeBusiness(Owner, { Name: "Zámočníctvo Kľúčik", Category: "repair", RatingSum: 9, RatingCount: 2 });
		await SaveServices(Owner, Shop.Id, [{ Name: "Výmena zámku", Description: "", PriceLabel: "€30" }]);
		const Names = async (Filter: object) => (await ListBusinesses(Neighbor, Filter, Spot, 50)).Items.map((Item) => Item.Name);
		expect(await Names({ Query: "klucik" })).toContain(Shop.Name);
		expect(await Names({ Query: "vymena zamku" })).toEqual([Shop.Name]);
		expect(await Names({ Query: "%" })).toEqual([]);
		expect(await Names({ Category: "repair", MinRating: 4 })).toEqual([Shop.Name]);
		expect(await Names({ Category: "health" })).toEqual([]);
		expect((await ListBusinesses(Neighbor, { Query: "klucik" }, { Lat: 41, Lng: 2 })).Items).toEqual([]);
	});
	it("lets only the owner edit", async () => {
		const Shop = await MakeBusiness(Owner);
		await expect(UpdateBusiness(Neighbor, Shop.Id, Input())).rejects.toMatchObject({ Code: "not_found" });
		await expect(UpdateBusiness(Admin, Shop.Id, Input())).rejects.toMatchObject({ Code: "not_found" });
		await UpdateBusiness(Owner, Shop.Id, Input({ Name: "Renamed shop", Email: "hi@example.com" }));
		expect(await Load(Shop.Id)).toMatchObject({ Name: "Renamed shop", Email: "hi@example.com", Slug: Shop.Slug });
	});
	it("hides removed businesses", async () => {
		const Shop = await MakeBusiness(Owner);
		await expect(RemoveBusiness(Owner, Shop.Id, "because")).rejects.toMatchObject({ Code: "not_found" });
		await RemoveBusiness(Admin, Shop.Id, "Not a real business");
		expect((await ListBusinesses(Neighbor, {}, Spot, 100)).Items.map((Item) => Item.Id)).not.toContain(Shop.Id);
		await expect(UpdateBusiness(Owner, Shop.Id, Input())).rejects.toMatchObject({ Code: "not_found" });
	});
});

describe("plan limits", () => {
	it("enforces gallery, services, updates, and analytics on the server", async () => {
		const Shop = await MakeBusiness(Owner);
		const Images = await Promise.all([1, 2, 3, 4].map(() => MakeImage(Owner)));
		const Services = Array.from({ length: 4 }, (_Unused, Position) => ({ Name: `S${Position}`, Description: "", PriceLabel: "" }));
		await expect(SavePhotos(Owner, Shop.Id, { LogoId: null, CoverId: null, GalleryIds: Images })).rejects.toMatchObject({ Code: "upgrade_required" });
		await expect(SaveServices(Owner, Shop.Id, Services)).rejects.toMatchObject({ Code: "upgrade_required" });
		await expect(AddUpdate(Owner, Shop.Id, "News today")).rejects.toMatchObject({ Code: "upgrade_required" });
		await expect(GetBusinessAnalytics(Owner, Shop.Id)).rejects.toMatchObject({ Code: "upgrade_required" });
		await GoPro(Shop.Id);
		await SavePhotos(Owner, Shop.Id, { LogoId: Images[0]!, CoverId: null, GalleryIds: Images });
		await SaveServices(Owner, Shop.Id, Services);
		await AddUpdate(Owner, Shop.Id, "News today");
		expect((await GetBusiness(Shop.Slug))!.Gallery).toHaveLength(4);
		await Db.update(Tables.Subscriptions).set({ Status: "canceled" }).where(eq(Tables.Subscriptions.BusinessId, Shop.Id));
		const After = (await GetBusiness(Shop.Slug))!;
		expect([After.Gallery.length, After.Services.length, After.Updates.length]).toEqual([3, 3, 0]);
	});
	it("does not attach someone else's photo", async () => {
		const Shop = await MakeBusiness(Owner);
		await expect(SavePhotos(Owner, Shop.Id, { LogoId: await MakeImage(Neighbor), CoverId: null, GalleryIds: [] })).rejects.toThrow("no longer available");
	});
	it("features only paying businesses and never lists them twice", async () => {
		const Free = await MakeBusiness(Owner, { Category: "childcare" });
		expect((await ListBusinesses(Neighbor, { Category: "childcare" }, Spot)).Featured).toBeNull();
		const Lapsed = await MakeBusiness(Owner, { Category: "childcare" });
		await GoPro(Lapsed.Id, "canceled");
		expect((await ListBusinesses(Neighbor, { Category: "childcare" }, Spot)).Featured).toBeNull();
		await GoPro(Free.Id);
		const Result = await ListBusinesses(Neighbor, { Category: "childcare" }, Spot);
		expect(Result.Featured?.Id).toBe(Free.Id);
		expect(Result.Items.map((Item) => Item.Id)).toEqual([Lapsed.Id]);
	});
	it("counts each visitor once a day and never the owner", async () => {
		const Shop = await MakeBusiness(Owner);
		await GoPro(Shop.Id);
		for (let Round = 0; Round < 3; Round++) await RecordVisit(Neighbor.Id, Neighbor.Id, Shop.Id, "Views");
		await RecordVisit("anonymous", null, Shop.Id, "Views");
		await RecordVisit(Owner.Id, Owner.Id, Shop.Id, "Views");
		await RecordVisit(Neighbor.Id, Neighbor.Id, Shop.Id, "Contacts");
		const Analytics = await GetBusinessAnalytics(Owner, Shop.Id);
		expect(Analytics.Current).toEqual({ Views: 2, Contacts: 1, Clicks: 0 });
		expect(Analytics.Days).toHaveLength(30);
		await expect(GetBusinessAnalytics(Neighbor, Shop.Id)).rejects.toMatchObject({ Code: "not_found" });
	});
});

describe("claims", () => {
	const Evidence = "I have run this shop since 2015, see the register.";
	it("keeps claims and documents to platform staff, then hands over the business", async () => {
		const Shop = await MakeBusiness(null);
		const [First, Second] = [await MakeUser(), await MakeUser()];
		const DocumentId = await MakeImage(First);
		await expect(SubmitClaim(First, Shop.Id, { Evidence, DocumentId: await MakeImage(Second) })).rejects.toThrow("no longer available");
		await SubmitClaim(First, Shop.Id, { Evidence, DocumentId });
		await expect(SubmitClaim(First, Shop.Id, { Evidence })).rejects.toMatchObject({ Code: "conflict" });
		await SubmitClaim(Second, Shop.Id, { Evidence });
		await expect(ListClaims(First)).rejects.toMatchObject({ Code: "not_found" });
		const Moderator = await MakeUser({ Profile: { PlatformRole: "moderator" } });
		const Mine = (Items: Awaited<ReturnType<typeof ListClaims>>["Items"]) => Items.find((Item) => Item.Person.Id === First.Id)!;
		expect(Mine((await ListClaims(Moderator)).Items)).toMatchObject({ HasDocument: true, DocumentId: null });
		const Claim = Mine((await ListClaims(Admin)).Items);
		expect(Claim.DocumentId).toBe(DocumentId);
		await Db.insert(Tables.BusinessReviews).values({ BusinessId: Shop.Id, AuthorId: First.Id, Rating: 5 });
		await expect(DecideClaim(First, Claim.Id, { IsApproved: true })).rejects.toMatchObject({ Code: "not_found" });
		await expect(DecideClaim(Admin, Claim.Id, { IsApproved: false })).rejects.toThrow("reason");
		await DecideClaim(Admin, Claim.Id, { IsApproved: true });
		await expect(DecideClaim(Admin, Claim.Id, { IsApproved: true })).rejects.toMatchObject({ Code: "conflict" });
		expect(await Load(Shop.Id)).toMatchObject({ OwnerId: First.Id, RatingCount: 0 });
		expect(await Db.select().from(Tables.Media).where(eq(Tables.Media.Id, DocumentId))).toEqual([]);
		const [Other] = await Db.select().from(Tables.BusinessClaims).where(and(eq(Tables.BusinessClaims.BusinessId, Shop.Id), eq(Tables.BusinessClaims.UserId, Second.Id)));
		expect(Other!.Status).toBe("rejected");
		await expect(SubmitClaim(Second, Shop.Id, { Evidence })).rejects.toThrow("already has an owner");
	});
});

describe("reviews", () => {
	it("keeps one review per person and correct totals through edit, removal, and deletion", async () => {
		const Shop = await MakeBusiness(Owner);
		const Second = await Join(await MakeUser({ Profile: Old }), Community.Id);
		await Promise.all([SaveReview(Neighbor, Shop.Id, { Rating: 5 }), SaveReview(Second, Shop.Id, { Rating: 2, Body: "Slow" })]);
		await SaveReview(Neighbor, Shop.Id, { Rating: 4, Body: "Changed my mind" });
		expect(await Load(Shop.Id)).toMatchObject({ RatingSum: 6, RatingCount: 2 });
		const Listed = (await ListReviews(Owner, Shop.Id)).Items;
		const Slow = Listed.find((Item) => Item.Rating === 2)!;
		await expect(DeleteReview(Owner, Slow.Id)).rejects.toMatchObject({ Code: "not_found" });
		await expect(SetReviewRemoved(Owner, Slow.Id, true, "I do not like it")).rejects.toMatchObject({ Code: "not_found" });
		await SetReviewRemoved(Admin, Slow.Id, true, "Personal attack");
		expect(await Load(Shop.Id)).toMatchObject({ RatingSum: 4, RatingCount: 1 });
		await expect(SaveReview(Second, Shop.Id, { Rating: 1 })).rejects.toThrow("removed by a moderator");
		await SetReviewRemoved(Admin, Slow.Id, false, "Restored after appeal");
		expect(await Load(Shop.Id)).toMatchObject({ RatingSum: 6, RatingCount: 2 });
		await DeleteReview(Second, Slow.Id);
		expect(await Load(Shop.Id)).toMatchObject({ RatingSum: 4, RatingCount: 1 });
	});
	it("refuses the owner, new accounts, people without a community, and bad ratings", async () => {
		const Shop = await MakeBusiness(Owner);
		await expect(SaveReview(Owner, Shop.Id, { Rating: 5 })).rejects.toThrow("your own business");
		await expect(SaveReview(await MakeMember(Community.Id), Shop.Id, { Rating: 5 })).rejects.toThrow("a week old");
		await expect(SaveReview(await MakeUser({ Profile: Old }), Shop.Id, { Rating: 5 })).rejects.toThrow("Join a community");
		await expect(SaveReview(await Join(await MakeUser({ Profile: Old }), Community.Id, "member", { Status: "pending" }), Shop.Id, { Rating: 5 })).rejects.toThrow("Join a community");
		for (const Rating of [0, 6, 2.5]) await expect(SaveReview(Neighbor, Shop.Id, { Rating })).rejects.toThrow();
	});
	it("lets only the owner reply, and hides blocked people and full names", async () => {
		const Shop = await MakeBusiness(Owner);
		const Author = await Join(await MakeUser({ Name: "Jana Veselá", Profile: Old }), Community.Id);
		await SaveReview(Author, Shop.Id, { Rating: 3, Body: "Fine" });
		const [Review] = (await ListReviews(null, Shop.Id)).Items;
		expect(Review!.Author).toEqual({ Id: null, Name: "Jana V.", Image: null });
		await expect(ReplyToReview(Neighbor, Review!.Id, "Hello")).rejects.toMatchObject({ Code: "not_found" });
		await ReplyToReview(Owner, Review!.Id, "Thank you");
		expect((await ListReviews(Neighbor, Shop.Id)).Items[0]!.Reply).toBe("Thank you");
		await Db.insert(Tables.Blocks).values({ BlockerId: Author.Id, BlockedId: Neighbor.Id });
		expect((await ListReviews(Neighbor, Shop.Id)).Items).toEqual([]);
	});
});

describe("sponsorships", () => {
	const Ad = (CommunityId: string) => ({ CommunityId, Title: "Fresh bread", Body: "", StartsOn: new Date().toISOString().slice(0, 10), Weeks: 2 });
	it("shows only approved, paid, current ones to members, with a cap and a way to hide", async () => {
		const Place = await MakeCommunity({ Kind: "neighborhood", ...Spot });
		const [Reader, Other] = [await MakeMember(Place.Id), await MakeMember(Place.Id)];
		const Shop = await MakeBusiness(Owner);
		await expect(SubmitSponsorship(Neighbor, Shop.Id, Ad(Place.Id))).rejects.toMatchObject({ Code: "not_found" });
		await expect(SubmitSponsorship(Owner, Shop.Id, Ad((await MakeCommunity({ Privacy: "private", Kind: "neighborhood" })).Id))).rejects.toThrow("Choose a community");
		await SubmitSponsorship(Owner, Shop.Id, Ad(Place.Id));
		await expect(ListSponsorships(Owner)).rejects.toMatchObject({ Code: "not_found" });
		const Item = (await ListSponsorships(Admin)).Items.find((Row) => Row.Community.Id === Place.Id)!;
		const Pick = (Person: Viewer) => PickSponsorship(Person, [Place.Id]);
		await expect(RecordSponsorshipPayment(Admin, Item.Id)).rejects.toMatchObject({ Code: "conflict" });
		await DecideSponsorship(Admin, Item.Id, { IsApproved: true, PriceCents: 4000 });
		expect(await Pick(Reader)).toBeNull();
		await RecordSponsorshipPayment(Admin, Item.Id);
		await expect(WithdrawSponsorship(Owner, Item.Id)).rejects.toMatchObject({ Code: "conflict" });
		expect((await Pick(Reader))?.Id).toBe(Item.Id);
		expect(await Pick(Neighbor)).toBeNull();
		expect(await Pick(Owner)).toBeNull();
		for (let Round = 0; Round < 5; Round++) await RecordImpression(Reader, Item.Id);
		expect(await Pick(Reader)).toBeNull();
		expect((await Db.select().from(Tables.Sponsorships).where(eq(Tables.Sponsorships.Id, Item.Id)))[0]!.Impressions).toBe(3);
		await HideSponsorship(Other, Item.Id);
		expect(await Pick(Other)).toBeNull();
		await Db.update(Tables.Sponsorships).set({ StartsAt: new Date(Date.now() - 2e8), EndsAt: new Date(Date.now() - 1e8) }).where(eq(Tables.Sponsorships.Id, Item.Id));
		expect(await Pick(await MakeMember(Place.Id))).toBeNull();
	});
});

describe("map and overview", () => {
	it("never shows buildings, private content, or listings beyond community level", async () => {
		const Building = await MakeCommunity({ Kind: "building", Privacy: "private", ...Spot });
		const Hidden = await MakeCommunity({ Kind: "group", Privacy: "private", ...Spot });
		const Person = await Join(await MakeMember(Building.Id), Community.Id);
		const Times = { StartsAt: new Date(Date.now() + 1e6), EndsAt: new Date(Date.now() + 2e6) };
		await Db.insert(Tables.Events).values([
			{ CommunityId: Hidden.Id, Title: "Secret", ...Times, ...Spot },
			{ CommunityId: Hidden.Id, Title: "Open to all", Visibility: "public", ...Times, Lat: 48.14812345, Lng: 17.17198765 },
			{ CommunityId: Community.Id, Title: "No place", ...Times },
		]);
		await Db.insert(Tables.Listings).values({ CommunityId: Community.Id, SellerId: Neighbor.Id, Type: "sale", Title: "Lamp", Category: "home", ExpiresAt: Times.EndsAt });
		await Db.insert(Tables.Issues).values({ CommunityId: Hidden.Id, Title: "Leak", Category: "other", ...Spot });
		const Trade = await MakeBusiness(null, { Name: "Home trade", Address: "", ServiceArea: "Everywhere" });
		const Scope = { Ids: [Building.Id, Community.Id], Communities: [], From: Spot };
		const Points = await GetMapPoints(Person, Scope, "all");
		const Titles = Points.map((Point) => Point.Title);
		expect(Titles).toContain("Open to all");
		for (const Name of ["Secret", "No place", "Leak", Building.Name, Hidden.Name, Trade.Name, "Lamp"]) expect(Titles).not.toContain(Name);
		expect(Points.find((Point) => Point.Title === "Open to all")!.Lat).toBe(48.148);
		const Market = await GetMapPoints(Person, Scope, "market");
		expect(Market.map((Point) => [Point.Kind, Point.IsApproximate, Point.Total])).toEqual([["listing", true, 1]]);
		const Overview = await GetDiscover(Person, Scope);
		expect(Overview.Counts.Listings).toBe(1);
		expect(Overview.ToJoin.map((Item) => Item.Id)).not.toContain(Building.Id);
		await Db.insert(Tables.Blocks).values({ BlockerId: Neighbor.Id, BlockedId: Person.Id });
		expect((await GetDiscover(Person, Scope)).Market).toEqual([]);
	});
	it("works for someone without communities", async () => {
		const Overview = await GetDiscover(await MakeUser(), { Ids: [], Communities: [], From: null });
		expect(Overview.Counts).toEqual({ Listings: 0, Help: 0, Issues: 0, Lost: 0 });
	});
	it("groups close points and separates them when zoomed in", () => {
		const Points = [{ Id: "a", Lat: 48.148, Lng: 17.171 }, { Id: "b", Lat: 48.149, Lng: 17.172 }, { Id: "c", Lat: 48.2, Lng: 17.3 }];
		expect(ClusterPoints(Points, 12).map((Group) => Group.Items.length)).toEqual([2, 1]);
		expect(ClusterPoints(Points, 17)).toHaveLength(3);
	});
});
