import { readFileSync } from "node:fs";

import { and, eq, sql } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";

import { OpenStatus, PublicHolidays, type HourException, type Hours } from "@/features/business/hours";
import { ClaimsOfficial, SoundsOfficial } from "@/lib/official";
import { AddDays, Today } from "@/lib/zoned";
import { Db, Tables } from "@/server/db";
import { AddClaimDocument, AddUpdate, DecideChange, GetBusiness, GetLastChange, GetMyClaim, HideNews, ListBusinesses, ListChanges, ListClaims, ListUnplaced, OpenNow, PickNews, PlaceBusiness, RecordNewsView, SaveHours, SavePhotos, SubmitClaim, SuggestBusiness, UpdateBusiness, WithdrawClaim } from "@/server/services/businesses";
import { GetDiscover } from "@/server/services/discover";
import { CreateReport, DecideEscalation, ListEscalations } from "@/server/services/moderation";
import { ListAudit } from "@/server/services/platform";
import { ListReviews, SaveReview } from "@/server/services/reviews";
import { DecideSponsorship, ListMySponsorships, ListSponsorable, ListSponsorships, PickSponsorship, RecordSponsorshipPayment, StopSponsorship, SubmitSponsorship, WithdrawSponsorship } from "@/server/services/sponsorships";
import type { Viewer } from "@/server/session";

import { Join, MakeCommunity, MakeMember, MakeUser } from "../support/factory";

const Old = { CreatedAt: new Date(Date.now() - 30 * 86_400_000) };
const Spot = { Lat: 48.1484, Lng: 17.1716 };
const Nitra = { Lat: 48.3069, Lng: 18.0864 };
let Counter = 0;
let Admin: Viewer;
let Owner: Viewer;
let Home: { Id: string };
let Away: { Id: string };

async function MakeBusiness(Changes: Partial<typeof Tables.Businesses.$inferInsert> = {}) {
	const [Row] = await Db.insert(Tables.Businesses).values({ Slug: `id-${Counter++}-${Date.now()}`, Name: `Honest shop ${Counter}`, Category: "repair", OwnerId: Owner.Id, VerifiedAt: new Date(), Address: "Main 1", PlaceId: Home.Id, ...Spot, ...Changes }).returning();
	return Row!;
}
const Form = (Shop: typeof Tables.Businesses.$inferSelect, Changes = {}) => ({ Name: Shop.Name, Category: Shop.Category as "repair", Description: Shop.Description, Address: Shop.Address, ServiceArea: Shop.ServiceArea, Lat: Shop.Lat, Lng: Shop.Lng, ...Changes });
const Load = async (Id: string) => (await Db.select().from(Tables.Businesses).where(eq(Tables.Businesses.Id, Id)))[0]!;
const Logged = async (Id: string) => (await Db.select().from(Tables.AuditLogs).where(eq(Tables.AuditLogs.TargetId, Id))).map((Row) => Row.Action);
const MakeImage = async (Person: Viewer) => (await Db.insert(Tables.Media).values({ OwnerId: Person.Id, Key: crypto.randomUUID(), Mime: "image/webp", Bytes: 1 }).returning())[0]!.Id;
const GoPro = (BusinessId: string) => Db.insert(Tables.Subscriptions).values({ BusinessId, Plan: "business_pro", Status: "active", CurrentPeriodEnd: new Date(Date.now() + 86_400_000) });

beforeAll(async () => {
	const Places = await Db.insert(Tables.Places).values([{ Name: "Ružinov", ...Spot }, { Name: "Nitra", ...Nitra }]).returning();
	[Home, Away] = [Places[0]!, Places[1]!];
	Admin = await MakeUser({ Profile: { PlatformRole: "admin" } });
	Owner = await MakeUser({ Profile: { ...Old, PlaceId: Home.Id } });
});

describe("names of verified businesses", () => {
	it("recognizes official-sounding names in English and Slovak", () => {
		for (const Name of ["Lipová Town Office - Official", "T O W N O F F I C E", "Municipality of Lipová", "City Hall café", "Pоlice", "Obecný úrad", "Mestská polícia", "Policajný zbor", "Magistrát", "Úradné oznamy", "Obec Lipová"]) expect(SoundsOfficial(Name), Name).toBe(true);
		for (const Name of ["Bicykle pri trati", "Kaviareň Štvrť", "Officina", "Vlado Barber", "Pekáreň U zrnka", "Salón Klbko"]) expect(SoundsOfficial(Name), Name).toBe(false);
	});
	it("keeps the old name live until staff decides, and records every step", async () => {
		const Shop = await MakeBusiness();
		const Fake = "Lipová Town Office";
		expect(await UpdateBusiness(Owner, Shop.Id, Form(Shop, { Name: Fake, Category: "health", Description: "New text" }))).toMatchObject({ IsWaiting: true });
		expect(await Load(Shop.Id)).toMatchObject({ Name: Shop.Name, Category: "repair", Description: "New text" });
		await expect(ListChanges(Owner)).rejects.toMatchObject({ Code: "not_found" });
		const Waiting = (await ListChanges(Admin)).find((Item) => Item.Name === Fake)!;
		expect(Waiting).toMatchObject({ OldName: Shop.Name, IsFlagged: true });
		await expect(DecideChange(Owner, Waiting.Id, { IsApproved: true })).rejects.toMatchObject({ Code: "not_found" });
		await expect(DecideChange(Admin, Waiting.Id, { IsApproved: false })).rejects.toThrow("reason");
		await DecideChange(Admin, Waiting.Id, { IsApproved: false, Note: "Not an office" });
		await expect(DecideChange(Admin, Waiting.Id, { IsApproved: true })).rejects.toMatchObject({ Code: "conflict" });
		expect((await Load(Shop.Id)).Name).toBe(Shop.Name);
		expect(await GetLastChange(Owner, Shop.Id)).toMatchObject({ Status: "rejected", DecisionNote: "Not an office" });
		await UpdateBusiness(Owner, Shop.Id, Form(Shop, { Name: "Better shop" }));
		await DecideChange(Admin, (await ListChanges(Admin)).find((Item) => Item.Name === "Better shop")!.Id, { IsApproved: true });
		expect((await Load(Shop.Id)).Name).toBe("Better shop");
		expect(await Logged(Shop.Id)).toEqual(expect.arrayContaining(["business.updated", "business.change_requested", "business.change_rejected", "business.change_approved"]));
	});
	it("takes a request back when the old name returns, and never lets staff approve their own", async () => {
		const Moderator = await MakeUser({ Profile: { PlatformRole: "moderator" } });
		const Shop = await MakeBusiness({ OwnerId: Moderator.Id });
		await UpdateBusiness(Moderator, Shop.Id, Form(Shop, { Name: "Mine now" }));
		const Waiting = (await ListChanges(Moderator)).find((Item) => Item.Name === "Mine now")!;
		await expect(DecideChange(Moderator, Waiting.Id, { IsApproved: true })).rejects.toMatchObject({ Code: "forbidden" });
		expect(await UpdateBusiness(Moderator, Shop.Id, Form(Shop))).toMatchObject({ IsWaiting: false });
		expect((await ListChanges(Admin)).some((Item) => Item.Id === Waiting.Id)).toBe(false);
	});
	it("flags the name of a verified community", async () => {
		await MakeCommunity({ Name: "Horná Dolina", Kind: "municipality", VerifiedAt: new Date() });
		const Shop = await MakeBusiness();
		await UpdateBusiness(Owner, Shop.Id, Form(Shop, { Name: "Horna dolina info" }));
		expect((await ListChanges(Admin)).find((Item) => Item.Name === "Horna dolina info")!.IsFlagged).toBe(true);
	});
});

describe("sponsorship identity", () => {
	async function Run() {
		const Community = await MakeCommunity({ Kind: "neighborhood", ...Spot });
		const Reader = await MakeMember(Community.Id);
		const Shop = await MakeBusiness();
		await SubmitSponsorship(Owner, Shop.Id, { CommunityId: Community.Id, Title: "Winter check", Body: "", StartsOn: new Date().toISOString().slice(0, 10), Weeks: 2 });
		const Ad = (await ListSponsorships(Admin)).Items.find((Item) => Item.Community.Id === Community.Id)!;
		await DecideSponsorship(Admin, Ad.Id, { IsApproved: true, PriceCents: 4000 });
		await RecordSponsorshipPayment(Admin, Ad.Id);
		return { Shop, Ad, Pick: () => PickSponsorship(Reader, [Community.Id]) };
	}
	it("pauses on a new picture or an approved new name, and resumes with the approved look", async () => {
		const { Shop, Ad, Pick } = await Run();
		expect(await Pick()).toMatchObject({ BusinessName: Shop.Name });
		await UpdateBusiness(Owner, Shop.Id, Form(Shop, { Name: "Town Office" }));
		expect(await Pick()).toMatchObject({ BusinessName: Shop.Name });
		const LogoId = await MakeImage(Owner);
		await SavePhotos(Owner, Shop.Id, { LogoId, CoverId: null, GalleryIds: [] });
		expect(await Pick()).toBeNull();
		expect((await ListSponsorships(Admin, { Status: "approved" })).Items.some((Item) => Item.Id === Ad.Id)).toBe(false);
		await DecideSponsorship(Admin, Ad.Id, { IsApproved: true });
		expect(await Pick()).toMatchObject({ BusinessName: Shop.Name, MediaId: LogoId });
		await DecideChange(Admin, (await ListChanges(Admin)).find((Item) => Item.OldName === Shop.Name)!.Id, { IsApproved: true });
		expect(await Pick()).toBeNull();
		await DecideSponsorship(Admin, Ad.Id, { IsApproved: false, Note: "Misleading" });
		expect(await Pick()).toBeNull();
	});
	it("adds the paused time at the end", async () => {
		const { Ad } = await Run();
		const [Before] = await Db.update(Tables.Sponsorships).set({ StartsAt: new Date(Date.now() - 5 * 86_400_000), PausedAt: new Date(Date.now() - 2 * 86_400_000) }).where(eq(Tables.Sponsorships.Id, Ad.Id)).returning();
		await DecideSponsorship(Admin, Ad.Id, { IsApproved: true });
		const [After] = await Db.select().from(Tables.Sponsorships).where(eq(Tables.Sponsorships.Id, Ad.Id));
		expect(Math.round((After!.EndsAt.getTime() - Before!.EndsAt.getTime()) / 86_400_000)).toBe(2);
	});
	it("stops at once for the owner and for staff, and for nobody else", async () => {
		const [First, Second] = [await Run(), await Run()];
		await expect(StopSponsorship(await MakeUser(), First.Ad.Id)).rejects.toMatchObject({ Code: "not_found" });
		await StopSponsorship(Owner, First.Ad.Id);
		expect(await First.Pick()).toBeNull();
		await expect(StopSponsorship(Owner, First.Ad.Id)).rejects.toMatchObject({ Code: "conflict" });
		await expect(StopSponsorship(Admin, Second.Ad.Id)).rejects.toThrow("reason");
		await StopSponsorship(Admin, Second.Ad.Id, "Misleading");
		expect(await Second.Pick()).toBeNull();
	});
	it("does not let a declined one be withdrawn", async () => {
		const Community = await MakeCommunity({ Kind: "neighborhood", ...Spot });
		const Shop = await MakeBusiness();
		await SubmitSponsorship(Owner, Shop.Id, { CommunityId: Community.Id, Title: "Nope", Body: "", StartsOn: new Date().toISOString().slice(0, 10), Weeks: 1 });
		const Ad = (await ListSponsorships(Admin)).Items.find((Item) => Item.Community.Id === Community.Id)!;
		await DecideSponsorship(Admin, Ad.Id, { IsApproved: false, Note: "No" });
		await expect(WithdrawSponsorship(Owner, Ad.Id)).rejects.toThrow("already declined");
	});
});

describe("sponsorship price", () => {
	it("is needed to approve, shown to the owner, and recorded with the payment", async () => {
		const Community = await MakeCommunity({ Kind: "neighborhood", ...Spot });
		const Shop = await MakeBusiness();
		await SubmitSponsorship(Owner, Shop.Id, { CommunityId: Community.Id, Title: "Spring check", Body: "", StartsOn: new Date().toISOString().slice(0, 10), Weeks: 2 });
		const { Id } = (await ListMySponsorships(Owner, Shop.Id))[0]!;
		await expect(DecideSponsorship(Admin, Id, { IsApproved: true })).rejects.toMatchObject({ Field: "PriceCents" });
		await expect(DecideSponsorship(Admin, Id, { IsApproved: true, PriceCents: 0 })).rejects.toThrow("at least 1 euro");
		await DecideSponsorship(Admin, Id, { IsApproved: true, PriceCents: 4050 });
		const [Told] = (await Db.select().from(Tables.Notifications).where(eq(Tables.Notifications.UserId, Owner.Id))).filter((Row) => Row.Params.title === "Spring check");
		expect(Told).toMatchObject({ Params: { price: "€40.50" } });
		await RecordSponsorshipPayment(Admin, Id, 4000);
		expect((await ListMySponsorships(Owner, Shop.Id))[0]).toMatchObject({ PriceCents: 4050, PaidCents: 4000 });
		const { Rows } = await ListAudit(Admin, { Area: "sponsorship" });
		expect(Rows.find((Row) => Row.TargetId === Id && Row.Action === "sponsorship.paid")).toMatchObject({ Subject: `Spring check, ${Shop.Name}`, Data: { PaidCents: 4000 } });
	});
});

describe("texts that claim to be official", () => {
	it("are recognized with spacing, case, and lookalike tricks, but not when quoted or merely mentioned", () => {
		for (const Text of ["OFFICIAL: Notice from the town office", "OFFICIAL NOTICE: water is unsafe, buy filters here", "O F F I C I A L  N O T I C E", "0fficial n0tice", "Оfficial notice", "O.F.F.I.C.I.A.L notice", "of\u200bficial notice", "\"OFFICIAL NOTICE: water is unsafe\"", "Úradný oznam", "Ú r a d n ý  o z n a m", "Oznam obecného úradu", "Mestská polícia upozorňuje na zlodejov", "Mesto Bratislava oznamuje odstávku", "Official!!!"]) expect(ClaimsOfficial(Text), Text).toBe(true);
		for (const Text of ["The official opening of the park is on Friday", "Does anyone know when the council meets?", "Police car on our street", "This is not an official notice", "Nie je to úradný oznam", "Neoficiálny sprievodca", "Na úrade mi povedali, že otvárajú v utorok", "The town hall wrote „Official notice: water off“ on its door", "> Official notice: water\nIs this true?", "Obecný úrad je zatvorený", "Správa domu je dobrá"]) expect(ClaimsOfficial(Text), Text).toBe(false);
	});
	it("reach platform staff once for each text, without blocking the business", async () => {
		const Shop = await MakeBusiness();
		const Claim = "OFFICIAL NOTICE: water is unsafe, buy filters here";
		const Cases = async () => (await ListEscalations(Admin)).Cases.filter((Case) => Case.Kind === "business" && Case.Href === `/directory/${Shop.Slug}`);
		await UpdateBusiness(Owner, Shop.Id, Form(Shop, { Description: Claim }));
		await UpdateBusiness(Owner, Shop.Id, Form(Shop, { Description: `${Claim} today` }));
		expect((await Load(Shop.Id)).Description).toContain("today");
		const [Case, ...More] = await Cases();
		expect([Case!.Snapshot.Body, Case!.Reports[0]!.IsAutomatic, More.length]).toEqual([Claim, true, 0]);
		await DecideEscalation(Admin, Case!.Id, { Action: "dismiss", Reason: "They explained the wording." });
		await UpdateBusiness(Owner, Shop.Id, Form(Shop, { Description: "Plain text" }));
		await UpdateBusiness(Owner, Shop.Id, Form(Shop, { Description: Claim }));
		expect(await Cases()).toHaveLength(0);
	});
});

describe("a reported review", () => {
	it("shows staff the business, its owner, the rating, earlier reports, and what else the author wrote", async () => {
		const Community = await MakeCommunity();
		const Author = await Join(await MakeUser({ Name: "Rita Reviewer", Profile: Old }), Community.Id);
		const [Shop, Other] = [await MakeBusiness(), await MakeBusiness({ Category: "food" })];
		await SaveReview(Author, Other.Id, { Rating: 5, Body: "Lovely bread" });
		await SaveReview(Author, Shop.Id, { Rating: 1, Body: "Never again.\nThe bike came back with a loose wheel." });
		const Review = (await ListReviews(null, Shop.Id)).Items[0]!;
		const First = await CreateReport(await MakeUser(), { Target: { ReviewId: Review.Id }, Reason: "spam" });
		await DecideEscalation(Admin, First.Id, { Action: "dismiss", Reason: "An honest opinion." });
		const Second = await CreateReport(Owner, { Target: { ReviewId: Review.Id }, Reason: "misinformation" });
		const Case = (await ListEscalations(Admin)).Cases.find((Item) => Item.Id === Second.Id)!;
		expect(Case.Snapshot.Body).toContain("loose wheel");
		expect(Case.Reports[0]!.IsOwner).toBe(true);
		expect(Case.Review).toMatchObject({ Rating: 1, Business: { Name: Shop.Name, Owner: { Id: Owner.Id } }, EarlierReports: [{ Reason: "spam", Status: "dismissed", Note: "An honest opinion." }], Author: { Total: 2, Average: 3, Removed: 0, Others: [{ Name: Other.Name, Rating: 5 }] } });
	});
});

describe("place", () => {
	const Seen = async (Shop: { Id: string; Name: string }, From: typeof Spot) => (await ListBusinesses(Owner, { Query: Shop.Name }, From, 50)).Items.map((Item) => Item.Id).includes(Shop.Id);
	const Woodland = { Lat: 48.7, Lng: 19.5 };
	it("never loses a business because of a pin, and warns about a wrong one", async () => {
		const Shop = await MakeBusiness({ Lat: null, Lng: null });
		await expect(UpdateBusiness(Owner, Shop.Id, Form(Shop, Woodland))).rejects.toMatchObject({ Code: "conflict", Field: "Location", Params: { place: "Ružinov" } });
		await UpdateBusiness(Owner, Shop.Id, { ...Form(Shop, Woodland), IsFarConfirmed: true });
		expect(await Load(Shop.Id)).toMatchObject({ PlaceId: Home.Id, ...Woodland });
		expect([await Seen(Shop, Spot), await Seen(Shop, Nitra)]).toEqual([true, false]);
		const Community = await MakeCommunity({ Kind: "neighborhood", ...Spot });
		expect((await ListSponsorable(Owner, Shop.Id)).map((Item) => Item.Id)).toContain(Community.Id);
		await UpdateBusiness(Owner, Shop.Id, Form(Shop, { Lat: null, Lng: null }));
		expect([await Seen(Shop, Spot), (await Load(Shop.Id)).PlaceId]).toEqual([true, Home.Id]);
	});
	it("moves only when the owner chooses another place, and then checks the old pin", async () => {
		const Shop = await MakeBusiness();
		await expect(UpdateBusiness(Owner, Shop.Id, Form(Shop, { PlaceId: Away.Id }))).rejects.toMatchObject({ Field: "Location" });
		await UpdateBusiness(Owner, Shop.Id, Form(Shop, { PlaceId: Away.Id, ...Nitra }));
		expect([await Seen(Shop, Spot), await Seen(Shop, Nitra)]).toEqual([false, true]);
		await expect(UpdateBusiness(Owner, Shop.Id, Form(Shop, { PlaceId: crypto.randomUUID() }))).rejects.toMatchObject({ Field: "PlaceId" });
		await expect(SuggestBusiness(Owner, { Name: "Far away shop", Category: "food", Address: "Main 1", ...Nitra })).rejects.toMatchObject({ Field: "Location" });
	});
	it("keeps a business without a place in every list, asks for one, and shows it to staff", async () => {
		const Stranger = await MakeUser();
		const Shop = await MakeBusiness({ PlaceId: null, Lat: null, Lng: null, OwnerId: Stranger.Id });
		expect([await Seen(Shop, Spot), await Seen(Shop, Nitra), (await GetBusiness(Shop.Slug))!.HasPlace]).toEqual([true, true, false]);
		await expect(UpdateBusiness(Stranger, Shop.Id, Form(Shop, Woodland))).rejects.toMatchObject({ Field: "PlaceId" });
		await expect(SuggestBusiness(Stranger, { Name: "Shop from nowhere", Category: "food", Address: "Main 1" })).rejects.toMatchObject({ Field: "PlaceId" });
		await expect(ListUnplaced(Stranger)).rejects.toMatchObject({ Code: "not_found" });
		expect((await ListUnplaced(Admin)).map((Item) => Item.Id)).toContain(Shop.Id);
		await expect(PlaceBusiness(Stranger, Shop.Id, Home.Id)).rejects.toMatchObject({ Code: "not_found" });
		await PlaceBusiness(Admin, Shop.Id, Home.Id);
		expect((await ListUnplaced(Admin)).map((Item) => Item.Id)).not.toContain(Shop.Id);
		await expect(PlaceBusiness(Admin, Shop.Id, Away.Id)).rejects.toMatchObject({ Code: "conflict" });
	});
	it("is repaired by the migration where a pin had moved it", async () => {
		const Stranger = await MakeUser();
		const [Lost, Unknown, Kept, Untouched] = [await MakeBusiness({ PlaceId: Away.Id, Lat: null, Lng: null }), await MakeBusiness({ PlaceId: Away.Id, ...Woodland, OwnerId: Stranger.Id }), await MakeBusiness({ PlaceId: Away.Id, ...Nitra }), await MakeBusiness({ PlaceId: Away.Id, Lat: null, Lng: null })];
		await Db.insert(Tables.AuditLogs).values([Lost, Unknown, Kept].map((Shop) => ({ ActorId: Owner.Id, Action: "business.updated", TargetType: "business", TargetId: Shop.Id, Data: { Fields: ["Lat", "Lng", "PlaceId"] } })));
		const Repair = readFileSync("drizzle/0016_price_and_automatic_reports.sql", "utf8").split("--> statement-breakpoint").at(-1)!;
		await Db.execute(sql.raw(Repair));
		expect(await Promise.all([Lost, Unknown, Kept, Untouched].map(async (Shop) => (await Load(Shop.Id)).PlaceId))).toEqual([Home.Id, null, Away.Id, Away.Id]);
	});
	it("shows only what is near, using the place when there is no pin", async () => {
		const Trade = await MakeBusiness({ Lat: null, Lng: null, Address: "", ServiceArea: "Ružinov", Category: "education", RatingSum: 500, RatingCount: 100 });
		const Seen = async (From: typeof Spot) => (await GetDiscover(Owner, { Ids: [], Communities: [], From })).Places.map((Item) => Item.Id);
		expect((await ListBusinesses(Owner, {}, Nitra, 100)).Items.map((Item) => Item.Id)).not.toContain(Trade.Id);
		expect(await Seen(Nitra)).not.toContain(Trade.Id);
		expect(await Seen(Spot)).toContain(Trade.Id);
	});
});

describe("breaks and exceptions", () => {
	const Week: Hours = { "1": [{ Open: "08:30", Close: "12:00" }, { Open: "13:00", Close: "17:00" }], "4": { Open: "18:00", Close: "02:00" }, "5": { Open: "08:30", Close: "17:00" } };
	const Exceptions: HourException[] = [{ From: "2026-12-25", To: "2026-12-26", Note: "Christmas Day", Hours: [] }, { From: "2026-12-29", To: "2026-12-29", Note: "", Hours: [{ Open: "10:00", Close: "11:00" }] }];
	it("agrees between code and SQL across breaks, holidays, midnight, and server time zones", async () => {
		const Shop = await MakeBusiness({ Hours: Week, HourExceptions: Exceptions });
		const Cases: [string, boolean][] = [
			["2026-12-28T08:00:00Z", true], ["2026-12-28T11:30:00Z", false], ["2026-12-28T12:00:00Z", true], ["2026-12-28T16:00:00Z", false],
			["2026-12-24T17:30:00Z", true], ["2026-12-25T00:30:00Z", true], ["2026-12-25T01:00:00Z", false], ["2026-12-25T09:00:00Z", false],
			["2026-12-29T09:30:00Z", true], ["2026-12-29T10:00:00Z", false], ["2027-01-01T08:00:00Z", true],
		];
		for (const [Moment, Expected] of Cases) {
			const [Row] = await Db.select({ IsOpen: OpenNow(new Date(Moment)) }).from(Tables.Businesses).where(eq(Tables.Businesses.Id, Shop.Id));
			expect(OpenStatus(Week, new Date(Moment), undefined, Exceptions).IsOpen, Moment).toBe(Expected);
			expect(Row!.IsOpen, `sql ${Moment}`).toBe(Expected);
		}
		expect(OpenStatus(Week, new Date("2026-12-25T09:00:00Z"), undefined, Exceptions)).toMatchObject({ NextDate: "2026-12-28", NextTime: "08:30" });
		expect(OpenStatus(Week, new Date("2026-12-28T11:30:00Z"), undefined, Exceptions)).toMatchObject({ NextDate: "2026-12-28", NextTime: "13:00" });
	});
	it("saves breaks and exceptions and refuses overlaps", async () => {
		const Shop = await MakeBusiness();
		const Day = AddDays(Today(), 10);
		await SaveHours(Owner, Shop.Id, { "1": [{ Open: "13:00", Close: "17:00" }, { Open: "08:30", Close: "12:00" }] }, [{ From: Day, To: AddDays(Day, 7), Note: "Vacation", Hours: [] }]);
		expect(await Load(Shop.Id)).toMatchObject({ Hours: { "1": [{ Open: "08:30", Close: "12:00" }, { Open: "13:00", Close: "17:00" }] }, HourExceptions: [{ From: Day, Note: "Vacation" }] });
		await expect(SaveHours(Owner, Shop.Id, { "1": [{ Open: "08:00", Close: "13:00" }, { Open: "12:00", Close: "17:00" }] })).rejects.toThrow("overlap");
		await expect(SaveHours(Owner, Shop.Id, {}, [{ From: Day, To: Day, Note: "", Hours: [] }, { From: Day, To: Day, Note: "", Hours: [] }])).rejects.toThrow("same day");
		await expect(SaveHours(Owner, Shop.Id, {}, [{ From: Day, To: AddDays(Day, -1), Note: "", Hours: [] }])).rejects.toThrow("last day");
	});
	it("knows movable holidays", () => {
		const Dates = PublicHolidays("2027-01-02").map((Item) => Item.Date);
		expect(Dates).toEqual(expect.arrayContaining(["2027-03-26", "2027-03-29", "2028-01-01"]));
	});
});

describe("news for people nearby", () => {
	it("reaches neighbors of a paying business a few times, can be hidden, and stays local", async () => {
		const Shop = await MakeBusiness();
		await GoPro(Shop.Id);
		await AddUpdate(Owner, Shop.Id, "Open on Sunday");
		const [Reader, Other] = [await MakeUser(), await MakeUser()];
		const Sees = async (Person: Viewer, From: typeof Spot | null = Spot) => (await PickNews(Person, From))?.BusinessId ?? null;
		expect(await Sees(Reader)).toBe(Shop.Id);
		expect(await Sees(Reader, Nitra)).toBeNull();
		expect(await Sees(Reader, null)).toBeNull();
		expect(await Sees(Owner)).toBeNull();
		const News = (await PickNews(Reader, Spot))!;
		await RecordNewsView(Reader, News.Id);
		await RecordNewsView(Reader, News.Id);
		expect(await Sees(Reader)).toBeNull();
		await HideNews(Other, Shop.Id);
		expect(await Sees(Other)).toBeNull();
		await Db.update(Tables.Subscriptions).set({ Status: "canceled" }).where(eq(Tables.Subscriptions.BusinessId, Shop.Id));
		expect(await Sees(await MakeUser())).toBeNull();
	});
});

describe("claims and rivals", () => {
	const Evidence = "I have run this shop since 2015, see the register.";
	it("groups competing claims and lets a person add a document or withdraw", async () => {
		const Shop = await MakeBusiness({ OwnerId: null, VerifiedAt: null });
		const Between = await MakeBusiness({ OwnerId: null, VerifiedAt: null });
		const [First, Second, Third] = [await MakeUser(), await MakeUser(), await MakeUser()];
		await SubmitClaim(First, Shop.Id, { Evidence });
		await SubmitClaim(Third, Between.Id, { Evidence });
		await SubmitClaim(Second, Shop.Id, { Evidence });
		const Rows = (await ListClaims(Admin)).Items.filter((Item) => [Shop.Id, Between.Id].includes(Item.Business.Id));
		expect(Rows.map((Item) => [Item.Business.Id, Item.Rivals])).toEqual([[Shop.Id, 1], [Shop.Id, 1], [Between.Id, 0]]);
		const [Early, Late] = [await MakeImage(First), await MakeImage(First)];
		await expect(AddClaimDocument(First, Shop.Id, await MakeImage(Second))).rejects.toThrow("no longer available");
		await expect(AddClaimDocument(Third, Shop.Id, await MakeImage(Third))).rejects.toMatchObject({ Code: "conflict" });
		await AddClaimDocument(First, Shop.Id, Early);
		await AddClaimDocument(First, Shop.Id, Late);
		expect(await Db.$count(Tables.Media, eq(Tables.Media.Id, Early))).toBe(0);
		expect(await GetMyClaim(First, Shop.Id)).toMatchObject({ Status: "pending", HasDocument: true });
		await WithdrawClaim(First, Shop.Id);
		expect(await GetMyClaim(First, Shop.Id)).toBeNull();
		expect(await Db.$count(Tables.Media, eq(Tables.Media.Id, Late))).toBe(0);
		expect(await Db.$count(Tables.BusinessClaims, and(eq(Tables.BusinessClaims.BusinessId, Shop.Id), eq(Tables.BusinessClaims.UserId, Second.Id)))).toBe(1);
	});
	it("does not let an owner review the same kind of business nearby", async () => {
		const Community = await MakeCommunity({ Kind: "neighborhood", ...Spot });
		const Rival = await Join(await MakeUser({ Profile: Old }), Community.Id);
		await MakeBusiness({ OwnerId: Rival.Id, Category: "hair" });
		const [Near, Far, Different] = [await MakeBusiness({ Category: "hair" }), await MakeBusiness({ Category: "hair", ...Nitra, PlaceId: Away.Id }), await MakeBusiness({ Category: "food" })];
		await expect(SaveReview(Rival, Near.Id, { Rating: 1 })).rejects.toMatchObject({ Code: "forbidden" });
		await SaveReview(Rival, Far.Id, { Rating: 4 });
		await SaveReview(Rival, Different.Id, { Rating: 4 });
	});
});
