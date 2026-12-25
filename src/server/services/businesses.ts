import "server-only";

import { and, asc, desc, eq, gte, ilike, inArray, isNotNull, isNull, ne, or, sql, type SQL } from "drizzle-orm";
import { cache } from "react";
import { z } from "zod";

import type { HourException, Hours } from "@/features/business/hours";
import { DistanceKm } from "@/features/discover/geometry";
import { BusinessCategories } from "@/lib/catalog";
import { ClaimsOfficial, SoundsOfficial } from "@/lib/official";
import { AddDays, AddMonths, Today } from "@/lib/zoned";

import { Audit } from "../audit";
import { Db, Tables, type Executor, type Transaction } from "../db";
import { AppError } from "../errors";
import { AttachMedia, DeleteMediaFiles } from "../media";
import { Notify } from "../notify";
import { ListMyCommunities, NotBlocked, RequireGoodStanding, RequirePlatform, type MyCommunity } from "../permissions";
import { GetBusinessPlan, GetBusinessPlans, MayHavePro } from "../plans";
import { RateLimit } from "../ratelimit";
import type { Viewer } from "../session";
import { RequireUnchanged, type Base } from "../versions";

import { FixReports } from "./evidence";
import { CheckBusinessClaim } from "./flagging";
import { GetPlace } from "./places";

type Origin = { Lat: number; Lng: number } | null;
const Biz = Tables.Businesses;
const Category = z.enum(Object.keys(BusinessCategories) as [keyof typeof BusinessCategories], "Choose a category.");
const Text = (Limit: number) => z.string().trim().max(Limit, "This text is too long. Shorten it a little.").default("");
const Website = z.string().trim().max(300).default("").transform((Value) => (Value && !/^[a-z]+:/i.test(Value) ? `https://${Value}` : Value)).refine((Value) => !Value || (/^https?:\/\//i.test(Value) && URL.canParse(Value) && new URL(Value).hostname.includes(".")), "Enter a full web address, for example https://example.com.");
const Phone = z.string().trim().max(30).default("").refine((Value) => !Value || /^[+\d][\d\s()/-]{4,}$/.test(Value), "Enter a phone number, for example +421 900 000 123.");
const Coordinate = z.number().transform((Value) => Math.round(Value * 1000) / 1000).nullable().default(null);
const Basics = z.object({
	Name: z.string().trim().min(2, "Enter the name of the business.").max(80, "This text is too long. Shorten it a little."),
	Category,
	Description: Text(1500),
	Address: Text(160),
	ServiceArea: Text(160),
	Phone,
	Website,
	Lat: Coordinate.refine((Value) => Value === null || Math.abs(Value) <= 90),
	Lng: Coordinate.refine((Value) => Value === null || Math.abs(Value) <= 180),
}).refine((Value) => Value.Address || Value.ServiceArea, { message: "Enter an address or the area it serves.", path: ["Address"] });
const Clock = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Enter the time as 08:00.");
const Minutes = (Time: string) => Number(Time.slice(0, 2)) * 60 + Number(Time.slice(3));
const DaySchema = z.array(z.object({ Open: Clock, Close: Clock.or(z.literal("24:00")) }).refine((Item) => Item.Open !== Item.Close, "Opening and closing time cannot be the same.")).max(4, "Add up to 4 time ranges for one day.").transform((Items) => [...Items].sort((First, Second) => Minutes(First.Open) - Minutes(Second.Open))).refine((Items) => Items.every((Item, Position) => Position === Items.length - 1 || (Item.Close > Item.Open && Item.Close <= Items[Position + 1]!.Open)), "The time ranges of one day cannot overlap.");
const HoursSchema = z.partialRecord(z.enum(["1", "2", "3", "4", "5", "6", "7"]), z.preprocess((Value) => (Value === null || Array.isArray(Value) ? Value : [Value]), DaySchema.nullable()));
const ExceptionsSchema = z.array(z.object({ From: z.iso.date("Choose a date."), To: z.iso.date("Choose a date."), Note: z.string().trim().max(60, "This text is too long. Shorten it a little.").default(""), Hours: DaySchema })
	.refine((Item) => Item.From <= Item.To, "The last day cannot be before the first day."))
	.max(60, "You can plan up to 60 exceptions.")
	.transform((Items) => Items.filter((Item) => Item.To >= AddDays(Today(), -1)).sort((First, Second) => First.From.localeCompare(Second.From)))
	.refine((Items) => Items.every((Item) => Item.To <= AddMonths(Today(), 24)), "Choose dates within the next two years.")
	.refine((Items) => Items.every((Item, Position) => Position === 0 || Items[Position - 1]!.To < Item.From), "Two exceptions cover the same day. Change one of them.");

export type BusinessInput = z.input<typeof Basics>;

export async function GetOrigin(Actor: Viewer, Communities: MyCommunity[], Active: MyCommunity | null): Promise<Origin> {
	const Located = [Active, ...Communities].find((Community) => Community?.Lat != null && Community.Lng != null);
	if (Located) return { Lat: Located.Lat!, Lng: Located.Lng! };
	if (!Actor.PlaceId) return null;
	const [Place] = await Db.select({ Lat: Tables.Places.Lat, Lng: Tables.Places.Lng }).from(Tables.Places).where(eq(Tables.Places.Id, Actor.PlaceId));
	return Place ?? null;
}

export function OpenNow(Moment = new Date()) {
	const Local = sql`(${Moment.toISOString()}::timestamptz at time zone 'Europe/Bratislava')`;
	const Time = sql`(to_char(${Local}, 'HH24:MI') collate "C")`;
	const RangesOn = (Day: SQL) => {
		const Weekly = sql`${Biz.Hours} -> (extract(isodow from ${Day})::int)::text`;
		return sql`jsonb_array_elements(coalesce(
			(select e -> 'Hours' from jsonb_array_elements(${Biz.HourExceptions}) e where to_char(${Day}, 'YYYY-MM-DD') collate "C" between e ->> 'From' and e ->> 'To' limit 1),
			case jsonb_typeof(${Weekly}) when 'array' then ${Weekly} when 'object' then jsonb_build_array(${Weekly}) else '[]'::jsonb end))`;
	};
	const Open = sql`(r ->> 'Open') collate "C"`;
	const Close = sql`(r ->> 'Close') collate "C"`;
	return sql<boolean>`(exists (select 1 from ${RangesOn(sql`${Local}`)} r where ${Open} <= ${Time} and (${Time} < ${Close} or ${Close} < ${Open})) or exists (select 1 from ${RangesOn(sql`(${Local} - interval '1 day')`)} r where ${Close} < ${Open} and ${Time} < ${Close}))`;
}

export const BaseLat = sql<number | null>`coalesce(${Biz.Lat}, (select p.lat from places p where p.id = ${Biz.PlaceId}))`;
export const BaseLng = sql<number | null>`coalesce(${Biz.Lng}, (select p.lng from places p where p.id = ${Biz.PlaceId}))`;

export const PlaceLat = sql<number | null>`coalesce((select p.lat from places p where p.id = ${Biz.PlaceId}), ${Biz.Lat})`;
export const PlaceLng = sql<number | null>`coalesce((select p.lng from places p where p.id = ${Biz.PlaceId}), ${Biz.Lng})`;

export function BasedNear(From: { Lat: number; Lng: number }) {
	return sql`(${Biz.PlaceId} is null or exists (select 1 from places p where p.id = ${Biz.PlaceId} and p.lat between ${From.Lat - 0.3}::float8 and ${From.Lat + 0.3}::float8 and p.lng between ${From.Lng - 0.45}::float8 and ${From.Lng + 0.45}::float8))`;
}

export function Distance(Lat: unknown, Lng: unknown, From: { Lat: number; Lng: number }) {
	return sql<number>`(6371 * sqrt(power(radians(${Lat} - ${From.Lat}::float8), 2) + power(radians(${Lng} - ${From.Lng}::float8) * cos(radians(${From.Lat}::float8)), 2)))`;
}

const Row = (From: Origin) => ({
	Id: Biz.Id,
	Slug: Biz.Slug,
	Name: Biz.Name,
	Category: Biz.Category,
	Description: sql<string>`left(${Biz.Description}, 240)`,
	Address: Biz.Address,
	ServiceArea: Biz.ServiceArea,
	Hours: Biz.Hours,
	HourExceptions: Biz.HourExceptions,
	Lat: Biz.Lat,
	Lng: Biz.Lng,
	LogoId: Biz.LogoId,
	CoverId: Biz.CoverId,
	IsVerified: sql<boolean>`${Biz.VerifiedAt} is not null`,
	RatingSum: Biz.RatingSum,
	RatingCount: Biz.RatingCount,
	Km: From ? sql<number | null>`${Distance(Biz.Lat, Biz.Lng, From)}` : sql<number | null>`null`,
});
export type BusinessRow = { Id: string; Slug: string; Name: string; Category: string; Description: string; Address: string; ServiceArea: string; Hours: Hours; HourExceptions: HourException[]; Lat: number | null; Lng: number | null; LogoId: string | null; CoverId: string | null; IsVerified: boolean; RatingSum: number; RatingCount: number; Km: number | null };

const Filters = z.object({
	Category: Category.optional().catch(undefined),
	Query: z.string().trim().max(80).optional().catch(undefined),
	IsOpen: z.boolean().default(false),
	MinRating: z.number().int().min(1).max(5).optional().catch(undefined),
	Sort: z.enum(["near", "rating", "name"]).default("near").catch("near"),
	Page: z.number().int().min(1).max(50).default(1).catch(1),
});

export async function ListBusinesses(_Actor: Viewer, Input: z.input<typeof Filters>, From: Origin, Size = 20) {
	const Wanted = Filters.parse(Input);
	const Score = sql`(${Biz.RatingSum} + 3.8 * 4) / (${Biz.RatingCount} + 4.0)`;
	const Pattern = Wanted.Query ? `%${Wanted.Query.replace(/[\\%_]/g, "\\$&")}%` : null;
	const Where = [isNull(Biz.RemovedAt)];
	if (From) Where.push(BasedNear(From));
	if (Wanted.IsOpen) Where.push(OpenNow());
	if (Wanted.MinRating) Where.push(sql`${Biz.RatingCount} > 0 and ${Biz.RatingSum}::float8 / nullif(${Biz.RatingCount}, 0) >= ${Wanted.MinRating}`);
	if (Pattern) {
		const Labels = Object.entries(BusinessCategories).filter(([, Label]) => Label.toLowerCase().includes(Wanted.Query!.toLowerCase())).map(([Key]) => Key);
		Where.push(or(
			sql`unaccent(${Biz.Name}) ilike unaccent(${Pattern})`,
			sql`unaccent(${Biz.Description}) ilike unaccent(${Pattern})`,
			sql`exists (select 1 from ${Tables.BusinessServices} where ${Tables.BusinessServices.BusinessId} = ${Biz.Id} and unaccent(${Tables.BusinessServices.Name}) ilike unaccent(${Pattern}))`,
			sql`word_similarity(unaccent(lower(${Wanted.Query!})), unaccent(lower(${Biz.Name}))) > 0.55`,
			Labels.length > 0 ? inArray(Biz.Category, Labels) : undefined,
		)!);
	}
	const Open = [...Where];
	if (Wanted.Category) Where.push(eq(Biz.Category, Wanted.Category));
	const Order = Wanted.Sort === "name" ? [asc(Biz.Name)] : Wanted.Sort === "rating" ? [desc(Score), asc(Biz.Name)] : [From ? sql`(${Biz.PlaceId} is null), ${Distance(BaseLat, BaseLng, From)} + case when ${Biz.Lat} is null then 3 else 0 end asc nulls last` : desc(Score), asc(Biz.Name)];
	const [Items, Counts, Featured] = await Promise.all([
		Db.select(Row(From)).from(Biz).where(and(...Where)).orderBy(...Order, asc(Biz.Id)).limit(Size + 1).offset((Wanted.Page - 1) * Size),
		Db.select({ Category: Biz.Category, Total: sql<number>`count(*)::int` }).from(Biz).where(and(...Open)).groupBy(Biz.Category),
		Wanted.Page === 1 ? FindFeatured(and(...Where)!, From) : null,
	]);
	return { Items: Items.slice(0, Size).filter((Item) => Item.Id !== Featured?.Id) as BusinessRow[], HasMore: Items.length > Size, Counts: Object.fromEntries(Counts.map((Entry) => [Entry.Category, Entry.Total])) as Record<string, number>, Featured };
}

async function FindFeatured(Where: SQL, From: Origin): Promise<BusinessRow | null> {
	const Candidates = await Db.select(Row(From)).from(Biz).where(and(Where, MayHavePro, isNotNull(Biz.OwnerId))).orderBy(sql`md5(${Biz.Id}::text || current_date::text)`).limit(20);
	const Live = await GetBusinessPlans(Candidates.map((Item) => Item.Id));
	return (Candidates.find((Item) => Live.has(Item.Id)) as BusinessRow | undefined) ?? null;
}

export const GetBusiness = cache(async (Slug: string) => {
	const [Found] = await Db.select().from(Biz).where(and(eq(Biz.Slug, Slug), isNull(Biz.RemovedAt)));
	if (!Found) return null;
	const { Plan, Entitlements, PilotUntil } = await GetBusinessPlan(Found.Id);
	const [Gallery, Services, Updates] = await Promise.all([
		Db.select({ Id: Tables.BusinessMedia.MediaId, Alt: Tables.Media.Alt }).from(Tables.BusinessMedia).innerJoin(Tables.Media, eq(Tables.Media.Id, Tables.BusinessMedia.MediaId)).where(eq(Tables.BusinessMedia.BusinessId, Found.Id)).orderBy(asc(Tables.BusinessMedia.Position)).limit(Entitlements.GalleryImages),
		Db.select({ Id: Tables.BusinessServices.Id, Name: Tables.BusinessServices.Name, Description: Tables.BusinessServices.Description, PriceLabel: Tables.BusinessServices.PriceLabel }).from(Tables.BusinessServices).where(eq(Tables.BusinessServices.BusinessId, Found.Id)).orderBy(asc(Tables.BusinessServices.Position)).limit(Entitlements.Services),
		Entitlements.Updates ? Db.select({ Id: Tables.BusinessUpdates.Id, Body: Tables.BusinessUpdates.Body, CreatedAt: Tables.BusinessUpdates.CreatedAt }).from(Tables.BusinessUpdates).where(eq(Tables.BusinessUpdates.BusinessId, Found.Id)).orderBy(desc(Tables.BusinessUpdates.CreatedAt)).limit(10) : [],
	]);
	const { RemovedAt: _Removed, AddedBy: _AddedBy, PlaceId, VerifiedAt, ...Fields } = Found;
	return { ...Fields, HasPlace: PlaceId !== null, IsVerified: VerifiedAt !== null, Plan, PilotUntil, Gallery, Services, Updates };
});
export type BusinessProfile = NonNullable<Awaited<ReturnType<typeof GetBusiness>>>;

export async function IsBusinessSaved(Actor: Viewer, BusinessId: string) {
	const [Found] = await Db.select({ Id: Tables.SavedItems.Id }).from(Tables.SavedItems).where(and(eq(Tables.SavedItems.UserId, Actor.Id), eq(Tables.SavedItems.BusinessId, BusinessId)));
	return Boolean(Found);
}

export async function ListMyBusinesses(Actor: Viewer) {
	const Owned = await Db.select({ Id: Biz.Id, Slug: Biz.Slug, Name: Biz.Name, Category: Biz.Category, LogoId: Biz.LogoId }).from(Biz).where(and(eq(Biz.OwnerId, Actor.Id), isNull(Biz.RemovedAt))).orderBy(asc(Biz.Name)).limit(50);
	const Claims = await Db.select({ Id: Tables.BusinessClaims.Id, Slug: Biz.Slug, Name: Biz.Name, Status: Tables.BusinessClaims.Status, DecisionNote: Tables.BusinessClaims.DecisionNote }).from(Tables.BusinessClaims).innerJoin(Biz, eq(Biz.Id, Tables.BusinessClaims.BusinessId)).where(and(eq(Tables.BusinessClaims.UserId, Actor.Id), ne(Tables.BusinessClaims.Status, "approved"), isNull(Biz.RemovedAt))).orderBy(desc(Tables.BusinessClaims.CreatedAt)).limit(10);
	return { Owned, Claims };
}

export async function GetBusinessHome(Actor: Viewer, BusinessId: string) {
	const { PlaceId } = await RequireOwner(Actor, BusinessId);
	return { Place: await GetPlace(PlaceId), Suggested: await SuggestPlace(Actor) };
}

export async function SuggestPlace(Actor: Viewer) {
	return GetPlace(Actor.PlaceId ?? (await ListMyCommunities(Actor.Id)).find((Community) => Community.PlaceId !== null)?.PlaceId ?? null);
}

async function CheckPlace(PlaceId: string | null, Point: { Lat: number | null; Lng: number | null }, IsConfirmed: boolean) {
	const Place = await GetPlace(PlaceId);
	if (PlaceId && !Place) throw new AppError("Choose a place from the list.", "invalid", "PlaceId");
	if (Point.Lat === null || Point.Lng === null || IsConfirmed) return;
	if (!Place) throw new AppError("Choose the town or neighborhood first, so we can check the pin.", "invalid", "PlaceId");
	const Away = DistanceKm(Place, { Lat: Point.Lat, Lng: Point.Lng });
	if (Away > 25) throw new AppError("This pin is about {n} km from {place}. The map and the distance will be wrong if it is a mistake. The business stays in the directory of {place}.", "conflict", "Location", { n: Math.round(Away), place: Place.Name });
}

type Placed = BusinessInput & { PlaceId?: string | null; IsFarConfirmed?: boolean };
const PlaceChoice = z.uuid("Choose a place from the list.").nullable();

export async function SuggestBusiness(Actor: Viewer, Input: Placed) {
	RequireGoodStanding(Actor);
	const Values = Basics.parse(Input);
	const PlaceId = PlaceChoice.parse(Input.PlaceId ?? (await SuggestPlace(Actor))?.Id ?? null);
	if (!PlaceId) throw new AppError("Choose the town or neighborhood where people find the business.", "invalid", "PlaceId");
	await CheckPlace(PlaceId, Values, Input.IsFarConfirmed === true);
	await RateLimit(`business:${Actor.Id}`, 5, 86_400);
	const Near = Values.Lat !== null && Values.Lng !== null ? sql`(${Biz.Lat} is null or ${Distance(Biz.Lat, Biz.Lng, { Lat: Values.Lat, Lng: Values.Lng })} < 15)` : undefined;
	const [Same] = await Db.select({ Name: Biz.Name }).from(Biz).where(and(isNull(Biz.RemovedAt), sql`unaccent(lower(${Biz.Name})) = unaccent(lower(${Values.Name}))`, Near)).limit(1);
	if (Same) throw new AppError("A business with this name is already in the directory.", "conflict", "Name");
	const Base = Values.Name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 50) || "business";
	const [Taken] = await Db.select({ Id: Biz.Id }).from(Biz).where(eq(Biz.Slug, Base));
	const Slug = Taken || ["new", "claim"].includes(Base) ? `${Base}-${crypto.randomUUID().slice(0, 6)}` : Base;
	const [Created] = await Db.insert(Biz).values({ ...Values, Slug, AddedBy: Actor.Id, PlaceId }).returning({ Id: Biz.Id, Slug: Biz.Slug });
	await Audit(Actor.Id, "business.suggested", { TargetType: "business", TargetId: Created!.Id, Data: { Name: Values.Name, IsFlagged: SoundsOfficial(Values.Name) } });
	await CheckBusinessClaim(Created!.Id, [Values.Description]);
	return Created!;
}

export async function RequireOwner(Actor: Viewer, BusinessId: string, Connection: Executor = Db) {
	const [Found] = await Connection.select().from(Biz).where(and(eq(Biz.Id, BusinessId), isNull(Biz.RemovedAt)));
	if (!Found || Found.OwnerId !== Actor.Id) throw new AppError("Not found.", "not_found");
	return Found;
}

async function RequireEditor(Actor: Viewer, BusinessId: string) {
	RequireGoodStanding(Actor);
	const Found = await RequireOwner(Actor, BusinessId);
	await RateLimit(`business-edit:${Actor.Id}`, 120, 3600);
	return Found;
}

async function IsNameSuspicious(Name: string, BusinessId: string) {
	if (SoundsOfficial(Name)) return true;
	const Found = await Db.execute(sql`
		select 1 from communities where verified_at is not null and deleted_at is null and length(name) > 3 and strpos(unaccent(lower(${Name})), unaccent(lower(name))) > 0
		union all select 1 from organizations where verified_at is not null and length(name) > 3 and strpos(unaccent(lower(${Name})), unaccent(lower(name))) > 0
		union all select 1 from businesses where id <> ${BusinessId} and removed_at is null and unaccent(lower(name)) = unaccent(lower(${Name}))
		limit 1`);
	return Found.rows.length > 0;
}

function DetailsOf({ Name, Category, Description, Address, ServiceArea, Phone, Email, Website, PlaceId, Lat, Lng }: typeof Biz.$inferSelect) {
	return { Name, Category, Description, Address, ServiceArea, Phone, Email, Website, PlaceId, Lat, Lng };
}

export async function UpdateBusiness(Actor: Viewer, BusinessId: string, Input: Placed & { Email?: string }, Seen?: Base) {
	const Before = await RequireEditor(Actor, BusinessId);
	const { Name, Category: Kind, ...Values } = Basics.parse(Input);
	const { Email } = z.object({ Email: z.literal("").or(z.email("Enter a valid email address.")) }).parse({ Email: Input.Email?.trim() ?? "" });
	const PlaceId = PlaceChoice.parse(Input.PlaceId ?? Before.PlaceId);
	if (Values.Lat !== Before.Lat || Values.Lng !== Before.Lng || PlaceId !== Before.PlaceId) await CheckPlace(PlaceId, Values, Input.IsFarConfirmed === true);
	const IsFlagged = await IsNameSuspicious(Name, BusinessId);
	const { IsWaiting } = await Db.transaction(async (Change) => {
		const [Current] = await Change.select().from(Biz).where(eq(Biz.Id, BusinessId)).for("update");
		if (!Current || Current.OwnerId !== Actor.Id) throw new AppError("Not found.", "not_found");
		RequireUnchanged(Seen, DetailsOf(Current));
		const Next = { ...Values, Email, PlaceId };
		const Fields = Object.entries(Next).filter(([Key, Value]) => Current![Key as keyof typeof Next] !== Value).map(([Key]) => Key);
		const HasNewIdentity = Name !== Current!.Name || Kind !== Current!.Category;
		const Pending = and(eq(Tables.BusinessChanges.BusinessId, BusinessId), eq(Tables.BusinessChanges.Status, "pending"));
		const [Waiting] = await Change.select().from(Tables.BusinessChanges).where(Pending);
		const Identity = { OldName: Current!.Name, OldCategory: Current!.Category, Name, Category: Kind };
		if (Fields.length > 0) await Change.update(Biz).set(Next).where(eq(Biz.Id, BusinessId));
		if (Fields.length > 0) await Audit(Actor.Id, "business.updated", { TargetType: "business", TargetId: BusinessId, Data: { Fields, IsFlagged: Fields.includes("Description") && ClaimsOfficial(Values.Description) } }, Change);
		if (Fields.includes("Description")) await CheckBusinessClaim(BusinessId, [Values.Description], Change);
		if (!HasNewIdentity) {
			if (!Waiting) return { IsWaiting: false };
			await Change.delete(Tables.BusinessChanges).where(Pending);
			await Audit(Actor.Id, "business.change_withdrawn", { TargetType: "business", TargetId: BusinessId, Data: { Name: Waiting.Name, Category: Waiting.Category } }, Change);
			return { IsWaiting: false };
		}
		if (!Current!.VerifiedAt) {
			await Change.update(Biz).set({ Name, Category: Kind }).where(eq(Biz.Id, BusinessId));
			await PauseSponsorships(Change, Current!, { ...Current!, Name, Category: Kind });
			await Audit(Actor.Id, "business.renamed", { TargetType: "business", TargetId: BusinessId, Data: { ...Identity, IsFlagged } }, Change);
			return { IsWaiting: false };
		}
		if (Waiting && Waiting.Name === Name && Waiting.Category === Kind) return { IsWaiting: true };
		await Change.delete(Tables.BusinessChanges).where(Pending);
		await Change.insert(Tables.BusinessChanges).values({ BusinessId, RequestedBy: Actor.Id, ...Identity, IsFlagged });
		await Audit(Actor.Id, "business.change_requested", { TargetType: "business", TargetId: BusinessId, Data: { ...Identity, IsFlagged } }, Change);
		return { IsWaiting: true };
	});
	const [Saved] = await Db.select().from(Biz).where(eq(Biz.Id, BusinessId));
	return { IsWaiting, Saved: DetailsOf(Saved!) };
}

export async function GetLastChange(Actor: Viewer, BusinessId: string) {
	await RequireOwner(Actor, BusinessId);
	const [Found] = await Db.select({ Name: Tables.BusinessChanges.Name, Category: Tables.BusinessChanges.Category, Status: Tables.BusinessChanges.Status, DecisionNote: Tables.BusinessChanges.DecisionNote }).from(Tables.BusinessChanges).where(eq(Tables.BusinessChanges.BusinessId, BusinessId)).orderBy(desc(Tables.BusinessChanges.CreatedAt)).limit(1);
	return Found ?? null;
}

export async function ListUnplaced(Actor: Viewer) {
	RequirePlatform(Actor, "moderator");
	return Db.select({ Id: Biz.Id, Slug: Biz.Slug, Name: Biz.Name, Address: Biz.Address, ServiceArea: Biz.ServiceArea, Owner: { Id: Tables.user.id, Name: Tables.user.name } }).from(Biz).leftJoin(Tables.user, eq(Tables.user.id, Biz.OwnerId)).where(and(isNull(Biz.PlaceId), isNull(Biz.RemovedAt))).orderBy(asc(Biz.CreatedAt)).limit(50);
}

export async function PlaceBusiness(Actor: Viewer, BusinessId: string, PlaceId: string) {
	RequirePlatform(Actor, "moderator");
	const Place = await GetPlace(PlaceId);
	if (!Place) throw new AppError("Choose a place from the list.", "invalid", "PlaceId");
	await Db.transaction(async (Change) => {
		const [Placed] = await Change.update(Biz).set({ PlaceId: Place.Id }).where(and(eq(Biz.Id, z.uuid().parse(BusinessId)), isNull(Biz.PlaceId), isNull(Biz.RemovedAt))).returning({ Name: Biz.Name });
		if (!Placed) throw new AppError("This business already has a place.", "conflict");
		await Audit(Actor.Id, "business.placed", { TargetType: "business", TargetId: BusinessId, Data: { Name: Placed.Name, Place: Place.Name } }, Change);
	});
}

export async function ListChanges(Actor: Viewer) {
	RequirePlatform(Actor, "moderator");
	return Db.select({ Id: Tables.BusinessChanges.Id, OldName: Tables.BusinessChanges.OldName, OldCategory: Tables.BusinessChanges.OldCategory, Name: Tables.BusinessChanges.Name, Category: Tables.BusinessChanges.Category, IsFlagged: Tables.BusinessChanges.IsFlagged, CreatedAt: Tables.BusinessChanges.CreatedAt, Slug: Biz.Slug, Person: { Id: Tables.user.id, Name: Tables.user.name } })
		.from(Tables.BusinessChanges).innerJoin(Biz, eq(Biz.Id, Tables.BusinessChanges.BusinessId)).leftJoin(Tables.user, eq(Tables.user.id, Tables.BusinessChanges.RequestedBy))
		.where(and(eq(Tables.BusinessChanges.Status, "pending"), isNull(Biz.RemovedAt))).orderBy(desc(Tables.BusinessChanges.IsFlagged), asc(Tables.BusinessChanges.CreatedAt)).limit(50);
}

export async function DecideChange(Actor: Viewer, ChangeId: string, Input: { IsApproved: boolean; Note?: string }) {
	RequirePlatform(Actor, "moderator");
	const Note = z.string().trim().max(500, "This text is too long. Shorten it a little.").parse(Input.Note ?? "");
	if (!Input.IsApproved && !Note) throw new AppError("Give the person a reason.", "invalid", "Note");
	await Db.transaction(async (Change) => {
		const [Found] = await Change.select({ BusinessId: Tables.BusinessChanges.BusinessId }).from(Tables.BusinessChanges).where(eq(Tables.BusinessChanges.Id, z.uuid().parse(ChangeId)));
		if (!Found) throw new AppError("Not found.", "not_found");
		const [Business] = await Change.select().from(Biz).where(eq(Biz.Id, Found.BusinessId)).for("update");
		const [Wanted] = await Change.select().from(Tables.BusinessChanges).where(eq(Tables.BusinessChanges.Id, ChangeId)).for("update");
		if (!Business || Business.RemovedAt || Wanted?.Status !== "pending") throw new AppError("Someone already decided this.", "conflict");
		if (Business.OwnerId === Actor.Id || Wanted.RequestedBy === Actor.Id) throw new AppError("You cannot decide your own request.", "forbidden");
		await Change.update(Tables.BusinessChanges).set({ Status: Input.IsApproved ? "approved" : "rejected", DecisionNote: Note, DecidedBy: Actor.Id, DecidedAt: new Date() }).where(eq(Tables.BusinessChanges.Id, ChangeId));
		if (Input.IsApproved) {
			const Next = { Name: Wanted.Name, Category: Wanted.Category };
			await Change.update(Biz).set(Next).where(eq(Biz.Id, Business.Id));
			await PauseSponsorships(Change, Business, { ...Business, ...Next });
		}
		if (Business.OwnerId) await Notify([Business.OwnerId], { Kind: "business", Template: Input.IsApproved ? "Your changes to {name} are approved and visible" : "Your changes to {name} were not approved: {reason}", Params: { name: Input.IsApproved ? Wanted.Name : Business.Name, reason: Note }, Href: `/directory/${Business.Slug}/manage/details` }, Change);
		await Audit(Actor.Id, Input.IsApproved ? "business.change_approved" : "business.change_rejected", { TargetType: "business", TargetId: Business.Id, Data: { OldName: Business.Name, OldCategory: Business.Category, Name: Wanted.Name, Category: Wanted.Category, Note } }, Change);
	});
}

type Shown = Pick<typeof Biz.$inferSelect, "Id" | "Slug" | "OwnerId" | "Name" | "Category" | "LogoId" | "CoverId">;

async function PauseSponsorships(Change: Transaction, Before: Shown, After: Shown) {
	const Picture = (Item: Shown) => Item.LogoId ?? Item.CoverId;
	if (Before.Name === After.Name && Before.Category === After.Category && Picture(Before) === Picture(After)) return;
	const Ads = Tables.Sponsorships;
	const IsLive = and(eq(Ads.BusinessId, Before.Id), eq(Ads.Status, "approved"), isNull(Ads.PausedAt), isNull(Ads.StoppedAt), sql`${Ads.EndsAt} > now()`);
	await Change.update(Ads).set({ ShownName: Before.Name, ShownCategory: Before.Category, ShownMediaId: Picture(Before) }).where(and(IsLive, isNull(Ads.ShownName)));
	const Paused = await Change.update(Ads).set({ PausedAt: new Date() }).where(IsLive).returning({ Title: Ads.Title });
	if (Paused.length > 0 && Before.OwnerId) await Notify([Before.OwnerId], { Kind: "business", Template: "Your sponsorship {title} is paused while we check the new name or picture", Params: { title: Paused[0]!.Title }, Href: `/directory/${Before.Slug}/manage/sponsorships` }, Change);
}

export async function SaveHours(Actor: Viewer, BusinessId: string, Input: unknown, Exceptions: unknown = undefined, Seen?: Base) {
	await RequireEditor(Actor, BusinessId);
	const Hours = HoursSchema.parse(Input);
	const Next = { Hours, ...(Exceptions === undefined ? {} : { HourExceptions: ExceptionsSchema.parse(Exceptions) }) };
	return Db.transaction(async (Change) => {
		const [Current] = await Change.select({ Hours: Biz.Hours, HourExceptions: Biz.HourExceptions }).from(Biz).where(eq(Biz.Id, BusinessId)).for("update");
		RequireUnchanged(Seen, Current!);
		await Change.update(Biz).set(Next).where(eq(Biz.Id, BusinessId));
		return Next;
	});
}

export async function SavePhotos(Actor: Viewer, BusinessId: string, Input: { LogoId: string | null; CoverId: string | null; GalleryIds: string[] }, Seen?: Base) {
	await RequireEditor(Actor, BusinessId);
	const Values = z.object({ LogoId: z.uuid().nullable(), CoverId: z.uuid().nullable(), GalleryIds: z.array(z.uuid()).max(100) }).parse(Input);
	const Gallery = [...new Set(Values.GalleryIds)];
	const { Entitlements } = await GetBusinessPlan(BusinessId);
	if (Gallery.length > Entitlements.GalleryImages) throw new AppError("Your plan includes {n} gallery photos. Remove some or upgrade to Business Pro.", "upgrade_required", "GalleryIds", { n: Entitlements.GalleryImages });
	await Db.transaction(async (Change) => {
		const Kept = await Change.select({ Id: Tables.BusinessMedia.MediaId }).from(Tables.BusinessMedia).where(eq(Tables.BusinessMedia.BusinessId, BusinessId)).orderBy(asc(Tables.BusinessMedia.Position));
		const [Before] = await Change.select().from(Biz).where(eq(Biz.Id, BusinessId)).for("update");
		RequireUnchanged(Seen, { LogoId: Before!.LogoId, CoverId: Before!.CoverId, GalleryIds: Kept.slice(0, Entitlements.GalleryImages).map((Item) => Item.Id) });
		const Hidden = Kept.slice(Entitlements.GalleryImages).map((Item) => Item.Id).filter((Id) => !Gallery.includes(Id));
		const Existing = new Set([...Kept.map((Item) => Item.Id), Before!.LogoId, Before!.CoverId]);
		await AttachMedia(Actor, [...new Set([Values.LogoId, Values.CoverId, ...Gallery])].filter((Id): Id is string => Id !== null && !Existing.has(Id)), "public", null, Change);
		await Change.update(Biz).set({ LogoId: Values.LogoId, CoverId: Values.CoverId }).where(eq(Biz.Id, BusinessId));
		await PauseSponsorships(Change, Before!, { ...Before!, LogoId: Values.LogoId, CoverId: Values.CoverId });
		await Change.delete(Tables.BusinessMedia).where(eq(Tables.BusinessMedia.BusinessId, BusinessId));
		if (Gallery.length + Hidden.length > 0) await Change.insert(Tables.BusinessMedia).values([...Gallery, ...Hidden].map((MediaId, Position) => ({ BusinessId, MediaId, Position })));
	});
}

export async function SaveServices(Actor: Viewer, BusinessId: string, Input: { Name: string; Description: string; PriceLabel: string }[], Seen?: Base) {
	await RequireEditor(Actor, BusinessId);
	const Services = z.array(z.object({ Name: z.string().trim().min(1, "Every service needs a name.").max(80, "This text is too long. Shorten it a little."), Description: Text(300), PriceLabel: Text(40) })).max(200).parse(Input);
	const { Entitlements } = await GetBusinessPlan(BusinessId);
	if (Services.length > Entitlements.Services) throw new AppError("Your plan includes {n} services. Remove some or upgrade to Business Pro.", "upgrade_required", undefined, { n: Entitlements.Services });
	await Db.transaction(async (Change) => {
		await Change.select({ Id: Biz.Id }).from(Biz).where(eq(Biz.Id, BusinessId)).for("update");
		const Stored = await Change.select({ Name: Tables.BusinessServices.Name, Description: Tables.BusinessServices.Description, PriceLabel: Tables.BusinessServices.PriceLabel }).from(Tables.BusinessServices).where(eq(Tables.BusinessServices.BusinessId, BusinessId)).orderBy(asc(Tables.BusinessServices.Position));
		RequireUnchanged(Seen, { Services: Stored.slice(0, Entitlements.Services) });
		const Kept = [...Services, ...Stored.slice(Entitlements.Services)];
		await Change.delete(Tables.BusinessServices).where(eq(Tables.BusinessServices.BusinessId, BusinessId));
		if (Kept.length > 0) await Change.insert(Tables.BusinessServices).values(Kept.map((Service, Position) => ({ ...Service, BusinessId, Position })));
		await CheckBusinessClaim(BusinessId, Services.map((Service) => `${Service.Name}\n${Service.Description}`), Change);
	});
	return Services;
}

export async function AddUpdate(Actor: Viewer, BusinessId: string, Body: string) {
	await RequireEditor(Actor, BusinessId);
	const { Entitlements } = await GetBusinessPlan(BusinessId);
	if (!Entitlements.Updates) throw new AppError("Updates are part of Business Pro.", "upgrade_required");
	const Content = z.string().trim().min(3, "Write a short update first.").max(600, "This text is too long. Shorten it a little.").parse(Body);
	const IsNew = await Db.transaction(async (Change) => {
		await Change.select({ Id: Biz.Id }).from(Biz).where(eq(Biz.Id, BusinessId)).for("update");
		const [Repeat] = await Change.select({ Id: Tables.BusinessUpdates.Id }).from(Tables.BusinessUpdates).where(and(eq(Tables.BusinessUpdates.BusinessId, BusinessId), eq(Tables.BusinessUpdates.Body, Content), sql`${Tables.BusinessUpdates.CreatedAt} > now() - interval '10 minutes'`)).limit(1);
		if (Repeat) return false;
		await RateLimit(`business-update:${BusinessId}`, 5, 86_400);
		await Change.insert(Tables.BusinessUpdates).values({ BusinessId, Body: Content });
		return true;
	});
	if (IsNew) await CheckBusinessClaim(BusinessId, [Content]);
}

export async function DeleteUpdate(Actor: Viewer, BusinessId: string, UpdateId: string) {
	await RequireEditor(Actor, BusinessId);
	await Db.delete(Tables.BusinessUpdates).where(and(eq(Tables.BusinessUpdates.Id, UpdateId), eq(Tables.BusinessUpdates.BusinessId, BusinessId)));
}

export async function PickNews(Actor: Viewer, From: Origin) {
	if (!From) return null;
	const News = Tables.BusinessUpdates;
	const Rows = await Db.select({ Id: News.Id, Body: sql<string>`left(${News.Body}, 280)`, CreatedAt: News.CreatedAt, BusinessId: Biz.Id, Name: Biz.Name, Slug: Biz.Slug, Category: Biz.Category, LogoId: Biz.LogoId, CoverId: Biz.CoverId, Km: sql<number>`${Distance(BaseLat, BaseLng, From)}` })
		.from(News).innerJoin(Biz, eq(Biz.Id, News.BusinessId))
		.where(and(
			MayHavePro,
			isNull(Biz.RemovedAt), isNotNull(Biz.VerifiedAt), isNotNull(Biz.OwnerId), ne(Biz.OwnerId, Actor.Id), NotBlocked(Actor.Id, Biz.OwnerId),
			sql`${News.CreatedAt} > now() - interval '14 days'`,
			sql`not exists (select 1 from business_updates newer where newer.business_id = ${Biz.Id} and newer.created_at > ${News.CreatedAt})`,
			sql`${Distance(PlaceLat, PlaceLng, From)} < 15`,
			sql`not exists (select 1 from hidden_business_news h where h.business_id = ${Biz.Id} and h.user_id = ${Actor.Id})`,
			sql`not exists (select 1 from rate_limits r where r.key = ${`news:${Actor.Id}`} and r.reset_at > now() and r.count >= 4)`,
			sql`not exists (select 1 from rate_limits r where r.key = ${`news:${Actor.Id}:`} || ${News.Id}::text and r.reset_at > now() and r.count >= 2)`,
		)).orderBy(sql`md5(${Biz.Id}::text || current_date::text)`).limit(20);
	const Live = await GetBusinessPlans(Rows.map((Item) => Item.BusinessId));
	return Rows.find((Item) => Live.has(Item.BusinessId)) ?? null;
}

export async function RecordNewsView(Actor: Viewer, UpdateId: string) {
	const [Found] = await Db.select({ Id: Tables.BusinessUpdates.Id }).from(Tables.BusinessUpdates).where(eq(Tables.BusinessUpdates.Id, z.uuid().parse(UpdateId)));
	if (!Found) return;
	try {
		await RateLimit(`news:${Actor.Id}`, 4, 86_400);
		await RateLimit(`news:${Actor.Id}:${Found.Id}`, 2, 86_400);
	} catch (Caught) {
		if (!(Caught instanceof AppError)) throw Caught;
	}
}

export async function HideNews(Actor: Viewer, BusinessId: string) {
	const [Found] = await Db.select({ Id: Biz.Id }).from(Biz).where(eq(Biz.Id, z.uuid().parse(BusinessId)));
	if (Found) await Db.insert(Tables.HiddenBusinessNews).values({ BusinessId, UserId: Actor.Id }).onConflictDoNothing();
}

export async function ListPublicBusinesses() {
	return Db.select({ Slug: Biz.Slug, CreatedAt: Biz.CreatedAt }).from(Biz).where(isNull(Biz.RemovedAt)).orderBy(asc(Biz.CreatedAt), asc(Biz.Id)).limit(40_000);
}

export async function RecordVisit(VisitorKey: string, ActorId: string | null, BusinessId: string, Kind: "Views" | "Contacts" | "Clicks") {
	const Column = z.enum(["Views", "Contacts", "Clicks"]).parse(Kind);
	const [Found] = await Db.select({ OwnerId: Biz.OwnerId }).from(Biz).where(and(eq(Biz.Id, z.uuid().parse(BusinessId)), isNull(Biz.RemovedAt)));
	if (!Found || (ActorId && Found.OwnerId === ActorId)) return;
	try {
		await RateLimit(`visit:${Column}:${BusinessId}:${VisitorKey}`, 1, 86_400);
		await RateLimit(`visits:${VisitorKey}`, 300, 86_400);
	} catch (Caught) {
		if (Caught instanceof AppError) return;
		throw Caught;
	}
	const Total = Tables.BusinessStats[Column];
	await Db.insert(Tables.BusinessStats).values({ BusinessId, Day: sql`(now() at time zone 'Europe/Bratislava')::date`, [Column]: 1 }).onConflictDoUpdate({ target: [Tables.BusinessStats.BusinessId, Tables.BusinessStats.Day], set: { [Column]: sql`${Total} + 1` } });
}

export async function GetBusinessAnalytics(Actor: Viewer, BusinessId: string) {
	await RequireOwner(Actor, BusinessId);
	const { Entitlements } = await GetBusinessPlan(BusinessId);
	if (!Entitlements.Analytics) throw new AppError("Analytics are part of Business Pro.", "upgrade_required");
	const Rows = await Db.execute<{ day: string; views: number; contacts: number; clicks: number }>(sql`
		select to_char(d, 'YYYY-MM-DD') as day, coalesce(s.views, 0) as views, coalesce(s.contacts, 0) as contacts, coalesce(s.clicks, 0) as clicks
		from generate_series((now() at time zone 'Europe/Bratislava')::date - 59, (now() at time zone 'Europe/Bratislava')::date, interval '1 day') d
		left join business_stats s on s.business_id = ${BusinessId} and s.day = d::date order by d`);
	const Days = Rows.rows.map((Item) => ({ Day: Item.day, Views: Item.views, Contacts: Item.contacts, Clicks: Item.clicks }));
	const Sum = (Part: typeof Days) => ({ Views: Part.reduce((Total, Day) => Total + Day.Views, 0), Contacts: Part.reduce((Total, Day) => Total + Day.Contacts, 0), Clicks: Part.reduce((Total, Day) => Total + Day.Clicks, 0) });
	return { Days: Days.slice(30), Current: Sum(Days.slice(30)), Previous: Sum(Days.slice(0, 30)) };
}

export async function GetMyClaim(Actor: Viewer, BusinessId: string) {
	const [Found] = await Db.select({ Status: Tables.BusinessClaims.Status, DecisionNote: Tables.BusinessClaims.DecisionNote, CreatedAt: Tables.BusinessClaims.CreatedAt, HasDocument: sql<boolean>`${Tables.BusinessClaims.DocumentId} is not null` }).from(Tables.BusinessClaims).where(and(eq(Tables.BusinessClaims.UserId, Actor.Id), eq(Tables.BusinessClaims.BusinessId, BusinessId))).orderBy(desc(Tables.BusinessClaims.CreatedAt)).limit(1);
	return Found ?? null;
}

export async function SubmitClaim(Actor: Viewer, BusinessId: string, Input: { Evidence: string; DocumentId?: string | null }) {
	RequireGoodStanding(Actor);
	const Values = z.object({ Evidence: z.string().trim().min(20, "Tell us a little more about your role in the business.").max(1500, "This text is too long. Shorten it a little."), DocumentId: z.uuid().nullish() }).parse(Input);
	await RateLimit(`claim:${Actor.Id}`, 5, 86_400);
	await Db.transaction(async (Change) => {
		const [Found] = await Change.select().from(Biz).where(and(eq(Biz.Id, BusinessId), isNull(Biz.RemovedAt))).for("update");
		if (!Found) throw new AppError("Not found.", "not_found");
		if (Found.OwnerId) throw new AppError("This business already has an owner. Contact support if that is wrong.", "conflict");
		const [Pending] = await Change.select({ Id: Tables.BusinessClaims.Id }).from(Tables.BusinessClaims).where(and(eq(Tables.BusinessClaims.BusinessId, BusinessId), eq(Tables.BusinessClaims.UserId, Actor.Id), eq(Tables.BusinessClaims.Status, "pending")));
		if (Pending) throw new AppError("You already asked to manage this business. We are checking it.", "conflict");
		if (Values.DocumentId) {
			const [Document] = await Change.select({ Id: Tables.Media.Id }).from(Tables.Media).where(and(eq(Tables.Media.Id, Values.DocumentId), eq(Tables.Media.OwnerId, Actor.Id), eq(Tables.Media.Scope, "private")));
			if (!Document) throw new AppError("One of the images is no longer available. Add it again.");
		}
		await Change.insert(Tables.BusinessClaims).values({ BusinessId, UserId: Actor.Id, Evidence: Values.Evidence, DocumentId: Values.DocumentId ?? null });
	});
}

async function LoadWaitingClaim(Actor: Viewer, BusinessId: string, Change: Transaction) {
	const [Claim] = await Change.select().from(Tables.BusinessClaims).where(and(eq(Tables.BusinessClaims.BusinessId, z.uuid().parse(BusinessId)), eq(Tables.BusinessClaims.UserId, Actor.Id), eq(Tables.BusinessClaims.Status, "pending"))).for("update");
	if (!Claim) throw new AppError("This request is no longer waiting.", "conflict");
	return Claim;
}

async function DropDocument(Change: Transaction, DocumentId: string | null) {
	return DocumentId ? Change.delete(Tables.Media).where(and(eq(Tables.Media.Id, DocumentId), eq(Tables.Media.Scope, "private"))).returning({ Key: Tables.Media.Key }) : [];
}

export async function AddClaimDocument(Actor: Viewer, BusinessId: string, DocumentId: string) {
	RequireGoodStanding(Actor);
	await RateLimit(`claim-document:${Actor.Id}`, 10, 86_400);
	const Dropped = await Db.transaction(async (Change) => {
		const Claim = await LoadWaitingClaim(Actor, BusinessId, Change);
		const [Document] = await Change.select({ Id: Tables.Media.Id }).from(Tables.Media).where(and(eq(Tables.Media.Id, z.uuid("Add a photo of a document first.").parse(DocumentId)), eq(Tables.Media.OwnerId, Actor.Id), eq(Tables.Media.Scope, "private")));
		if (!Document) throw new AppError("One of the images is no longer available. Add it again.");
		if (Claim.DocumentId === DocumentId) return [];
		await Change.update(Tables.BusinessClaims).set({ DocumentId }).where(eq(Tables.BusinessClaims.Id, Claim.Id));
		return DropDocument(Change, Claim.DocumentId);
	});
	await DeleteMediaFiles(Dropped.map((Item) => Item.Key));
}

export async function WithdrawClaim(Actor: Viewer, BusinessId: string) {
	const Dropped = await Db.transaction(async (Change) => {
		const Claim = await LoadWaitingClaim(Actor, BusinessId, Change);
		await Change.delete(Tables.BusinessClaims).where(eq(Tables.BusinessClaims.Id, Claim.Id));
		return DropDocument(Change, Claim.DocumentId);
	});
	await DeleteMediaFiles(Dropped.map((Item) => Item.Key));
}

export async function ListClaims(Actor: Viewer, Input: { Status?: "pending" | "approved" | "rejected"; Page?: number } = {}) {
	RequirePlatform(Actor, "moderator");
	const Page = Math.max(1, Math.min(200, Input.Page ?? 1));
	const Status = Input.Status ?? "pending";
	const Rows = await Db.select({
		Id: Tables.BusinessClaims.Id,
		Status: Tables.BusinessClaims.Status,
		Evidence: Tables.BusinessClaims.Evidence,
		DocumentId: Tables.BusinessClaims.DocumentId,
		DecisionNote: Tables.BusinessClaims.DecisionNote,
		DecidedAt: Tables.BusinessClaims.DecidedAt,
		CreatedAt: Tables.BusinessClaims.CreatedAt,
		Person: { Id: Tables.user.id, Name: Tables.user.name, Image: Tables.user.image, Email: Tables.user.email },
		Business: { Id: Biz.Id, Slug: Biz.Slug, Name: Biz.Name, Category: Biz.Category, Address: Biz.Address, Website: Biz.Website, OwnerId: Biz.OwnerId },
		Rivals: sql<number>`(select count(*)::int - 1 from business_claims o where o.business_id = ${Biz.Id} and o.status = 'pending')`,
	}).from(Tables.BusinessClaims).innerJoin(Biz, eq(Biz.Id, Tables.BusinessClaims.BusinessId)).innerJoin(Tables.user, eq(Tables.user.id, Tables.BusinessClaims.UserId)).where(eq(Tables.BusinessClaims.Status, Status)).orderBy(...(Status === "pending" ? [sql`(select min(o.created_at) from business_claims o where o.business_id = ${Biz.Id} and o.status = 'pending')`, asc(Biz.Id), asc(Tables.BusinessClaims.CreatedAt)] : [desc(Tables.BusinessClaims.DecidedAt)])).limit(26).offset((Page - 1) * 25);
	return { Items: Rows.slice(0, 25).map((Item) => ({ ...Item, IsFlagged: SoundsOfficial(Item.Business.Name), HasDocument: Item.DocumentId !== null, DocumentId: Actor.PlatformRole === "admin" ? Item.DocumentId : null })), HasMore: Rows.length > 25 };
}

export async function ListManagedBusinesses(Actor: Viewer, Input: { Query?: string; Page?: number } = {}) {
	RequirePlatform(Actor, "moderator");
	const Page = Math.max(1, Math.min(200, Math.floor(Input.Page ?? 1) || 1));
	const Wanted = (Input.Query ?? "").trim().slice(0, 80).replace(/[\\%_]/g, "\\$&");
	const Rows = await Db.select({ Id: Biz.Id, Slug: Biz.Slug, Name: Biz.Name, Category: Biz.Category, Address: Biz.Address, Owner: { Id: Tables.user.id, Name: Tables.user.name } }).from(Biz).innerJoin(Tables.user, eq(Tables.user.id, Biz.OwnerId))
		.where(and(isNull(Biz.RemovedAt), Wanted ? sql`(unaccent(${Biz.Name}) ilike '%' || unaccent(${Wanted}) || '%' or unaccent(${Tables.user.name}) ilike '%' || unaccent(${Wanted}) || '%')` : undefined)).orderBy(asc(Biz.Name), asc(Biz.Id)).limit(26).offset((Page - 1) * 25);
	return { Items: Rows.slice(0, 25), HasMore: Rows.length > 25 };
}

export async function DecideClaim(Actor: Viewer, ClaimId: string, Input: { IsApproved: boolean; Note?: string }) {
	RequirePlatform(Actor, "moderator");
	const Note = z.string().trim().max(500, "This text is too long. Shorten it a little.").parse(Input.Note ?? "");
	if (!Input.IsApproved && !Note) throw new AppError("Give the person a reason.", "invalid", "Note");
	const Documents = await Db.transaction(async (Change) => {
		const [Claim] = await Change.select().from(Tables.BusinessClaims).where(eq(Tables.BusinessClaims.Id, ClaimId)).for("update");
		if (!Claim) throw new AppError("Not found.", "not_found");
		if (Claim.Status !== "pending") throw new AppError("Someone already decided this.", "conflict");
		if (Claim.UserId === Actor.Id) throw new AppError("You cannot decide your own request.", "forbidden");
		const [Business] = await Change.select().from(Biz).where(eq(Biz.Id, Claim.BusinessId)).for("update");
		if (Input.IsApproved && (Business!.OwnerId || Business!.RemovedAt)) throw new AppError("This business already has an owner or was removed.", "conflict");
		const Decision = { DecidedBy: Actor.Id, DecidedAt: new Date(), DocumentId: null };
		const Closed = [Claim];
		await Change.update(Tables.BusinessClaims).set({ ...Decision, Status: Input.IsApproved ? "approved" : "rejected", DecisionNote: Note }).where(eq(Tables.BusinessClaims.Id, ClaimId));
		if (Input.IsApproved) {
			await Change.update(Biz).set({ OwnerId: Claim.UserId, VerifiedAt: new Date() }).where(eq(Biz.Id, Claim.BusinessId));
			await FixReports(Change, sql`review_id in (select id from business_reviews where business_id = ${Claim.BusinessId} and author_id = ${Claim.UserId})`);
			await Change.delete(Tables.BusinessReviews).where(and(eq(Tables.BusinessReviews.BusinessId, Claim.BusinessId), eq(Tables.BusinessReviews.AuthorId, Claim.UserId)));
			await RecountRating(Change, Claim.BusinessId);
			const Others = await Change.select().from(Tables.BusinessClaims).where(and(eq(Tables.BusinessClaims.BusinessId, Claim.BusinessId), eq(Tables.BusinessClaims.Status, "pending")));
			Closed.push(...Others);
			if (Others.length > 0) await Change.update(Tables.BusinessClaims).set({ ...Decision, Status: "rejected", DecisionNote: "Another person was confirmed as the owner." }).where(inArray(Tables.BusinessClaims.Id, Others.map((Item) => Item.Id)));
			await Notify(Others.map((Item) => Item.UserId), { Kind: "business", Template: "Your request to manage {name} was not approved, because another person was confirmed as the owner", Params: { name: Business!.Name }, Href: `/directory/${Business!.Slug}/claim` }, Change);
		}
		await Notify([Claim.UserId], { Kind: "business", Template: Input.IsApproved ? "You now manage {name}" : "Your request to manage {name} was not approved: {reason}", Params: { name: Business!.Name, reason: Note }, Href: `/directory/${Business!.Slug}/${Input.IsApproved ? "manage" : "claim"}` }, Change);
		await Audit(Actor.Id, Input.IsApproved ? "business.claim_approved" : "business.claim_rejected", { TargetType: "business", TargetId: Claim.BusinessId, Data: { ClaimId, Note } }, Change);
		const Ids = Closed.map((Item) => Item.DocumentId).filter((Id): Id is string => Id !== null);
		return Ids.length > 0 ? Change.delete(Tables.Media).where(and(inArray(Tables.Media.Id, Ids), eq(Tables.Media.Scope, "private"))).returning({ Key: Tables.Media.Key }) : [];
	});
	await DeleteMediaFiles(Documents.map((Item) => Item.Key));
}

async function EndOwnership(Change: Transaction, Business: typeof Biz.$inferSelect, NextOwnerId: string | null) {
	await Change.update(Biz).set({ OwnerId: NextOwnerId, ...(NextOwnerId ? {} : { VerifiedAt: null }) }).where(eq(Biz.Id, Business.Id));
	await Change.update(Tables.BusinessChanges).set({ Status: "rejected", DecisionNote: "The business has a new manager.", DecidedAt: new Date() }).where(and(eq(Tables.BusinessChanges.BusinessId, Business.Id), eq(Tables.BusinessChanges.Status, "pending")));
	const Ads = Tables.Sponsorships;
	if (NextOwnerId) return;
	await Change.delete(Ads).where(and(eq(Ads.BusinessId, Business.Id), isNull(Ads.PaidAt), inArray(Ads.Status, ["pending", "approved"])));
	await Change.update(Ads).set({ StoppedAt: new Date() }).where(and(eq(Ads.BusinessId, Business.Id), eq(Ads.Status, "approved"), isNull(Ads.StoppedAt), sql`${Ads.EndsAt} > now()`));
}

async function LockOwned(Change: Transaction, Actor: Viewer, BusinessId: string) {
	const [Found] = await Change.select().from(Biz).where(and(eq(Biz.Id, z.uuid("Not found.").parse(BusinessId)), isNull(Biz.RemovedAt))).for("update");
	if (!Found || Found.OwnerId !== Actor.Id) throw new AppError("Not found.", "not_found");
	return Found;
}

async function RequireNoPlan(Change: Transaction, BusinessId: string) {
	const [Running] = await Change.select({ Id: Tables.Subscriptions.Id }).from(Tables.Subscriptions).where(and(eq(Tables.Subscriptions.BusinessId, BusinessId), isNotNull(Tables.Subscriptions.StripeSubscriptionId), inArray(Tables.Subscriptions.Status, ["active", "trialing", "past_due", "unpaid"]), eq(Tables.Subscriptions.CancelAtPeriodEnd, false)));
	if (Running) throw new AppError("Cancel the subscription under Billing first, so you do not keep paying for a page you no longer manage.", "conflict");
}

export async function SearchSuccessors(Actor: Viewer, BusinessId: string, Query: string) {
	await RequireOwner(Actor, z.uuid("Not found.").parse(BusinessId));
	const Wanted = Query.trim().slice(0, 60);
	if (Wanted.length < 2) return [];
	await RateLimit(`successors:${Actor.Id}`, 120, 600);
	const Rows = await Db.execute<{ id: string; name: string; image: string | null }>(sql`
		select u.id, u.name, u.image from "user" u join profiles q on q.user_id = u.id
		where unaccent(u.name) ilike '%' || unaccent(${Wanted.replace(/[\\%_]/g, "\\$&")}) || '%' and u.id <> ${Actor.Id} and u.email_verified and (q.suspended_until is null or q.suspended_until < now())
			and exists (select 1 from memberships them join memberships me on me.community_id = them.community_id and me.user_id = ${Actor.Id} and me.status = 'active' where them.user_id = u.id and them.status = 'active')
			and ${NotBlocked(Actor.Id, sql`u.id`)}
		order by u.name limit 8`);
	return Rows.rows.map((Item) => ({ Id: Item.id, Name: Item.name, Image: Item.image }));
}

export async function HandOverBusiness(Actor: Viewer, BusinessId: string, UserId: string) {
	RequireGoodStanding(Actor);
	if (UserId === Actor.Id) throw new AppError("Choose another person.", "invalid", "UserId");
	const Known = await Db.execute(sql`select 1 from memberships them join memberships me on me.community_id = them.community_id and me.user_id = ${Actor.Id} and me.status = 'active' join "user" u on u.id = them.user_id and u.email_verified join profiles q on q.user_id = u.id and (q.suspended_until is null or q.suspended_until < now()) where them.user_id = ${UserId} and them.status = 'active' and ${NotBlocked(Actor.Id, sql`them.user_id`)} limit 1`);
	if (Known.rows.length === 0) throw new AppError("You can hand it over to someone from one of your communities.", "forbidden");
	await Db.transaction(async (Change) => {
		const Business = await LockOwned(Change, Actor, BusinessId);
		await RequireNoPlan(Change, BusinessId);
		await EndOwnership(Change, Business, UserId);
		await Change.delete(Tables.BusinessReviews).where(and(eq(Tables.BusinessReviews.BusinessId, BusinessId), eq(Tables.BusinessReviews.AuthorId, UserId)));
		await RecountRating(Change, BusinessId);
		await Audit(Actor.Id, "business.handed_over", { TargetType: "business", TargetId: BusinessId, Data: { Name: Business.Name, UserId } }, Change);
		await Notify([UserId], { Kind: "business", Template: "{actor} handed {name} over to you. You now manage its page.", Params: { actor: Actor.Name, name: Business.Name }, Href: `/directory/${Business.Slug}/manage`, Priority: "important" }, Change);
	});
}

export async function LeaveBusiness(Actor: Viewer, BusinessId: string) {
	await Db.transaction(async (Change) => {
		const Business = await LockOwned(Change, Actor, BusinessId);
		await RequireNoPlan(Change, BusinessId);
		await EndOwnership(Change, Business, null);
		await Audit(Actor.Id, "business.owner_left", { TargetType: "business", TargetId: BusinessId, Data: { Name: Business.Name, UserId: Actor.Id } }, Change);
	});
}

export async function RemoveOwner(Actor: Viewer, BusinessId: string, Reason: string) {
	RequirePlatform(Actor, "moderator");
	const Note = z.string().trim().min(3, "Give the person a reason.").max(500, "This text is too long. Shorten it a little.").parse(Reason);
	await Db.transaction(async (Change) => {
		const [Business] = await Change.select().from(Biz).where(and(eq(Biz.Id, z.uuid("Not found.").parse(BusinessId)), isNull(Biz.RemovedAt))).for("update");
		if (!Business) throw new AppError("Not found.", "not_found");
		if (!Business.OwnerId) throw new AppError("Nobody manages this business anymore.", "conflict");
		if (Business.OwnerId === Actor.Id) throw new AppError("You cannot do this to your own business.", "forbidden");
		await EndOwnership(Change, Business, null);
		await Audit(Actor.Id, "business.owner_removed", { TargetType: "business", TargetId: BusinessId, Data: { Name: Business.Name, UserId: Business.OwnerId, Reason: Note } }, Change);
		await Notify([Business.OwnerId], { Kind: "moderation", Template: "You no longer manage {name}: {reason}. If you disagree, write to support.", Params: { name: Business.Name, reason: Note }, Href: "/settings/support", Priority: "important" }, Change);
	});
}

export async function RemoveBusiness(Actor: Viewer, BusinessId: string, Reason: string) {
	RequirePlatform(Actor, "moderator");
	const Note = z.string().trim().min(3, "Give the person a reason.").max(500).parse(Reason);
	await Db.transaction(async (Change) => {
		const [Removed] = await Change.update(Biz).set({ RemovedAt: new Date() }).where(and(eq(Biz.Id, BusinessId), isNull(Biz.RemovedAt))).returning();
		if (!Removed) throw new AppError("Not found.", "not_found");
		if (Removed.OwnerId) await Notify([Removed.OwnerId], { Kind: "moderation", Template: "{name} was removed from the directory: {reason}", Params: { name: Removed.Name, reason: Note }, Href: "/settings/appeals" }, Change);
		await Audit(Actor.Id, "business.removed", { TargetType: "business", TargetId: BusinessId, Data: { Reason: Note } }, Change);
	});
}

export async function RecountRating(Connection: Transaction, BusinessId: string) {
	await Connection.update(Biz).set({
		RatingSum: sql`(select coalesce(sum(rating), 0)::int from business_reviews where business_id = ${BusinessId} and removed_at is null)`,
		RatingCount: sql`(select count(*)::int from business_reviews where business_id = ${BusinessId} and removed_at is null)`,
	}).where(eq(Biz.Id, BusinessId));
}

export async function FindSimilarBusinesses(_Actor: Viewer, Name: string) {
	const Wanted = z.string().trim().max(80).parse(Name);
	if (Wanted.length < 3) return [];
	return Db.select({ Slug: Biz.Slug, Name: Biz.Name }).from(Biz).where(and(isNull(Biz.RemovedAt), or(ilike(Biz.Name, `%${Wanted.replace(/[\\%_]/g, "\\$&")}%`), gte(sql`similarity(unaccent(lower(${Biz.Name})), unaccent(lower(${Wanted})))`, 0.45)))).limit(3);
}
