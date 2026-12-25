import "server-only";

import { and, asc, desc, eq, gte, ilike, inArray, isNotNull, isNull, ne, or, sql, type SQL } from "drizzle-orm";
import { cache } from "react";
import { z } from "zod";

import { BusinessCategories } from "@/lib/catalog";

import { Audit } from "../audit";
import { Db, Tables, type Executor, type Transaction } from "../db";
import { AppError } from "../errors";
import { AttachMedia, DeleteMediaFiles } from "../media";
import { Notify } from "../notify";
import { RequireGoodStanding, RequirePlatform, type MyCommunity } from "../permissions";
import { GetBusinessPlan, GetBusinessPlans } from "../plans";
import { RateLimit } from "../ratelimit";
import type { Viewer } from "../session";

type Origin = { Lat: number; Lng: number } | null;
const Biz = Tables.Businesses;
const Category = z.enum(Object.keys(BusinessCategories) as [keyof typeof BusinessCategories], "Choose a category.");
const Text = (Limit: number) => z.string().trim().max(Limit, "This text is too long. Shorten it a little.").default("");
const Website = z.string().trim().max(300).default("").transform((Value) => (Value && !/^[a-z]+:/i.test(Value) ? `https://${Value}` : Value)).refine((Value) => !Value || (/^https?:\/\//i.test(Value) && URL.canParse(Value) && new URL(Value).hostname.includes(".")), "Enter a full web address, for example https://example.com.");
const Phone = z.string().trim().max(30).default("").refine((Value) => !Value || /^[+\d][\d\s()/-]{4,}$/.test(Value), "Enter a phone number with digits only.");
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
const HoursSchema = z.partialRecord(z.enum(["1", "2", "3", "4", "5", "6", "7"]), z.object({ Open: Clock, Close: Clock.or(z.literal("24:00")) }).refine((Day) => Day.Open !== Day.Close, "Opening and closing time cannot be the same.").nullable());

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
	const Today = sql`${Biz.Hours} -> (extract(isodow from ${Local})::int)::text`;
	const Yesterday = sql`${Biz.Hours} -> (extract(isodow from ${Local} - interval '1 day')::int)::text`;
	const Time = sql`to_char(${Local}, 'HH24:MI')`;
	const Value = (Day: SQL, Key: "Open" | "Close") => sql`(${Day} ->> ${sql.raw(`'${Key}'`)}) collate "C"`;
	return sql<boolean>`coalesce((${Value(Today, "Open")} <= ${Time} and (${Time} < ${Value(Today, "Close")} or ${Value(Today, "Close")} < ${Value(Today, "Open")})) or (${Value(Yesterday, "Close")} < ${Value(Yesterday, "Open")} and ${Time} < ${Value(Yesterday, "Close")}), false)`;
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
	Lat: Biz.Lat,
	Lng: Biz.Lng,
	LogoId: Biz.LogoId,
	CoverId: Biz.CoverId,
	IsVerified: sql<boolean>`${Biz.VerifiedAt} is not null`,
	RatingSum: Biz.RatingSum,
	RatingCount: Biz.RatingCount,
	Km: From ? sql<number | null>`${Distance(Biz.Lat, Biz.Lng, From)}` : sql<number | null>`null`,
});
export type BusinessRow = { Id: string; Slug: string; Name: string; Category: string; Description: string; Address: string; ServiceArea: string; Hours: Record<string, { Open: string; Close: string } | null>; Lat: number | null; Lng: number | null; LogoId: string | null; CoverId: string | null; IsVerified: boolean; RatingSum: number; RatingCount: number; Km: number | null };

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
	if (From) Where.push(sql`(${Biz.Lat} is null or (${Biz.Lat} between ${From.Lat - 0.3}::float8 and ${From.Lat + 0.3}::float8 and ${Biz.Lng} between ${From.Lng - 0.45}::float8 and ${From.Lng + 0.45}::float8))`);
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
	const Order = Wanted.Sort === "name" ? [asc(Biz.Name)] : Wanted.Sort === "rating" ? [desc(Score), asc(Biz.Name)] : [From ? sql`${Distance(Biz.Lat, Biz.Lng, From)} asc nulls last` : desc(Score), asc(Biz.Name)];
	const [Items, Counts, Featured] = await Promise.all([
		Db.select(Row(From)).from(Biz).where(and(...Where)).orderBy(...Order, asc(Biz.Id)).limit(Size + 1).offset((Wanted.Page - 1) * Size),
		Db.select({ Category: Biz.Category, Total: sql<number>`count(*)::int` }).from(Biz).where(and(...Open)).groupBy(Biz.Category),
		Wanted.Page === 1 ? FindFeatured(and(...Where)!, From) : null,
	]);
	return { Items: Items.slice(0, Size).filter((Item) => Item.Id !== Featured?.Id) as BusinessRow[], HasMore: Items.length > Size, Counts: Object.fromEntries(Counts.map((Entry) => [Entry.Category, Entry.Total])) as Record<string, number>, Featured };
}

async function FindFeatured(Where: SQL, From: Origin): Promise<BusinessRow | null> {
	const Candidates = await Db.select(Row(From)).from(Biz).innerJoin(Tables.Subscriptions, eq(Tables.Subscriptions.BusinessId, Biz.Id)).where(and(Where, eq(Tables.Subscriptions.Plan, "business_pro"), isNotNull(Biz.OwnerId))).orderBy(sql`md5(${Biz.Id}::text || current_date::text)`).limit(20);
	const Live = await GetBusinessPlans(Candidates.map((Item) => Item.Id));
	return (Candidates.find((Item) => Live.has(Item.Id)) as BusinessRow | undefined) ?? null;
}

export const GetBusiness = cache(async (Slug: string) => {
	const [Found] = await Db.select().from(Biz).where(and(eq(Biz.Slug, Slug), isNull(Biz.RemovedAt)));
	if (!Found) return null;
	const { Plan, Entitlements } = await GetBusinessPlan(Found.Id);
	const [Gallery, Services, Updates] = await Promise.all([
		Db.select({ Id: Tables.BusinessMedia.MediaId, Alt: Tables.Media.Alt }).from(Tables.BusinessMedia).innerJoin(Tables.Media, eq(Tables.Media.Id, Tables.BusinessMedia.MediaId)).where(eq(Tables.BusinessMedia.BusinessId, Found.Id)).orderBy(asc(Tables.BusinessMedia.Position)).limit(Entitlements.GalleryImages),
		Db.select({ Id: Tables.BusinessServices.Id, Name: Tables.BusinessServices.Name, Description: Tables.BusinessServices.Description, PriceLabel: Tables.BusinessServices.PriceLabel }).from(Tables.BusinessServices).where(eq(Tables.BusinessServices.BusinessId, Found.Id)).orderBy(asc(Tables.BusinessServices.Position)).limit(Entitlements.Services),
		Entitlements.Updates ? Db.select({ Id: Tables.BusinessUpdates.Id, Body: Tables.BusinessUpdates.Body, CreatedAt: Tables.BusinessUpdates.CreatedAt }).from(Tables.BusinessUpdates).where(eq(Tables.BusinessUpdates.BusinessId, Found.Id)).orderBy(desc(Tables.BusinessUpdates.CreatedAt)).limit(10) : [],
	]);
	const { RemovedAt: _Removed, AddedBy: _AddedBy, PlaceId: _PlaceId, VerifiedAt, ...Fields } = Found;
	return { ...Fields, IsVerified: VerifiedAt !== null, Plan, Gallery, Services, Updates };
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

export async function SuggestBusiness(Actor: Viewer, Input: BusinessInput) {
	RequireGoodStanding(Actor);
	const Values = Basics.parse(Input);
	await RateLimit(`business:${Actor.Id}`, 5, 86_400);
	const Near = Values.Lat !== null && Values.Lng !== null ? sql`(${Biz.Lat} is null or ${Distance(Biz.Lat, Biz.Lng, { Lat: Values.Lat, Lng: Values.Lng })} < 15)` : undefined;
	const [Same] = await Db.select({ Name: Biz.Name }).from(Biz).where(and(isNull(Biz.RemovedAt), sql`unaccent(lower(${Biz.Name})) = unaccent(lower(${Values.Name}))`, Near)).limit(1);
	if (Same) throw new AppError("A business with this name is already in the directory.", "conflict", "Name");
	const Base = Values.Name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 50) || "business";
	const [Taken] = await Db.select({ Id: Biz.Id }).from(Biz).where(eq(Biz.Slug, Base));
	const Slug = Taken || ["new", "claim"].includes(Base) ? `${Base}-${crypto.randomUUID().slice(0, 6)}` : Base;
	const [Created] = await Db.insert(Biz).values({ ...Values, Slug, AddedBy: Actor.Id, PlaceId: Actor.PlaceId }).returning({ Id: Biz.Id, Slug: Biz.Slug });
	await Audit(Actor.Id, "business.suggested", { TargetType: "business", TargetId: Created!.Id });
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

export async function UpdateBusiness(Actor: Viewer, BusinessId: string, Input: BusinessInput & { Email?: string }) {
	await RequireEditor(Actor, BusinessId);
	const Values = Basics.parse(Input);
	const { Email } = z.object({ Email: z.literal("").or(z.email("Enter a valid email address.")) }).parse({ Email: Input.Email?.trim() ?? "" });
	await Db.update(Biz).set({ ...Values, Email }).where(eq(Biz.Id, BusinessId));
}

export async function SaveHours(Actor: Viewer, BusinessId: string, Input: unknown) {
	await RequireEditor(Actor, BusinessId);
	await Db.update(Biz).set({ Hours: HoursSchema.parse(Input) as Record<string, { Open: string; Close: string } | null> }).where(eq(Biz.Id, BusinessId));
}

export async function SavePhotos(Actor: Viewer, BusinessId: string, Input: { LogoId: string | null; CoverId: string | null; GalleryIds: string[] }) {
	await RequireEditor(Actor, BusinessId);
	const Values = z.object({ LogoId: z.uuid().nullable(), CoverId: z.uuid().nullable(), GalleryIds: z.array(z.uuid()).max(100) }).parse(Input);
	const Gallery = [...new Set(Values.GalleryIds)];
	const { Entitlements } = await GetBusinessPlan(BusinessId);
	if (Gallery.length > Entitlements.GalleryImages) throw new AppError("Your plan includes {n} gallery photos. Remove some or upgrade to Business Pro.", "upgrade_required", "GalleryIds", { n: Entitlements.GalleryImages });
	await Db.transaction(async (Change) => {
		const Kept = await Change.select({ Id: Tables.BusinessMedia.MediaId }).from(Tables.BusinessMedia).where(eq(Tables.BusinessMedia.BusinessId, BusinessId));
		const [Before] = await Change.select({ LogoId: Biz.LogoId, CoverId: Biz.CoverId }).from(Biz).where(eq(Biz.Id, BusinessId));
		const Existing = new Set([...Kept.map((Item) => Item.Id), Before!.LogoId, Before!.CoverId]);
		await AttachMedia(Actor, [...new Set([Values.LogoId, Values.CoverId, ...Gallery])].filter((Id): Id is string => Id !== null && !Existing.has(Id)), "public", null, Change);
		await Change.update(Biz).set({ LogoId: Values.LogoId, CoverId: Values.CoverId }).where(eq(Biz.Id, BusinessId));
		await Change.delete(Tables.BusinessMedia).where(eq(Tables.BusinessMedia.BusinessId, BusinessId));
		if (Gallery.length > 0) await Change.insert(Tables.BusinessMedia).values(Gallery.map((MediaId, Position) => ({ BusinessId, MediaId, Position })));
	});
}

export async function SaveServices(Actor: Viewer, BusinessId: string, Input: { Name: string; Description: string; PriceLabel: string }[]) {
	await RequireEditor(Actor, BusinessId);
	const Services = z.array(z.object({ Name: z.string().trim().min(1, "Every service needs a name.").max(80, "This text is too long. Shorten it a little."), Description: Text(300), PriceLabel: Text(40) })).max(200).parse(Input);
	const { Entitlements } = await GetBusinessPlan(BusinessId);
	if (Services.length > Entitlements.Services) throw new AppError("Your plan includes {n} services. Remove some or upgrade to Business Pro.", "upgrade_required", undefined, { n: Entitlements.Services });
	await Db.transaction(async (Change) => {
		await Change.delete(Tables.BusinessServices).where(eq(Tables.BusinessServices.BusinessId, BusinessId));
		if (Services.length > 0) await Change.insert(Tables.BusinessServices).values(Services.map((Service, Position) => ({ ...Service, BusinessId, Position })));
	});
}

export async function AddUpdate(Actor: Viewer, BusinessId: string, Body: string) {
	await RequireEditor(Actor, BusinessId);
	const { Entitlements } = await GetBusinessPlan(BusinessId);
	if (!Entitlements.Updates) throw new AppError("Updates are part of Business Pro.", "upgrade_required");
	const Content = z.string().trim().min(3, "Write a short update first.").max(600, "This text is too long. Shorten it a little.").parse(Body);
	await RateLimit(`business-update:${BusinessId}`, 5, 86_400);
	await Db.insert(Tables.BusinessUpdates).values({ BusinessId, Body: Content });
}

export async function DeleteUpdate(Actor: Viewer, BusinessId: string, UpdateId: string) {
	await RequireEditor(Actor, BusinessId);
	await Db.delete(Tables.BusinessUpdates).where(and(eq(Tables.BusinessUpdates.Id, UpdateId), eq(Tables.BusinessUpdates.BusinessId, BusinessId)));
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
	const [Found] = await Db.select({ Status: Tables.BusinessClaims.Status, DecisionNote: Tables.BusinessClaims.DecisionNote, CreatedAt: Tables.BusinessClaims.CreatedAt }).from(Tables.BusinessClaims).where(and(eq(Tables.BusinessClaims.UserId, Actor.Id), eq(Tables.BusinessClaims.BusinessId, BusinessId))).orderBy(desc(Tables.BusinessClaims.CreatedAt)).limit(1);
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
	}).from(Tables.BusinessClaims).innerJoin(Biz, eq(Biz.Id, Tables.BusinessClaims.BusinessId)).innerJoin(Tables.user, eq(Tables.user.id, Tables.BusinessClaims.UserId)).where(eq(Tables.BusinessClaims.Status, Status)).orderBy(Status === "pending" ? asc(Tables.BusinessClaims.CreatedAt) : desc(Tables.BusinessClaims.DecidedAt)).limit(26).offset((Page - 1) * 25);
	return { Items: Rows.slice(0, 25).map((Item) => ({ ...Item, HasDocument: Item.DocumentId !== null, DocumentId: Actor.PlatformRole === "admin" ? Item.DocumentId : null })), HasMore: Rows.length > 25 };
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
			await Change.delete(Tables.BusinessReviews).where(and(eq(Tables.BusinessReviews.BusinessId, Claim.BusinessId), eq(Tables.BusinessReviews.AuthorId, Claim.UserId)));
			await RecountRating(Change, Claim.BusinessId);
			const Others = await Change.select().from(Tables.BusinessClaims).where(and(eq(Tables.BusinessClaims.BusinessId, Claim.BusinessId), eq(Tables.BusinessClaims.Status, "pending")));
			Closed.push(...Others);
			if (Others.length > 0) await Change.update(Tables.BusinessClaims).set({ ...Decision, Status: "rejected", DecisionNote: "Another person was confirmed as the owner." }).where(inArray(Tables.BusinessClaims.Id, Others.map((Item) => Item.Id)));
			await Notify(Others.map((Item) => Item.UserId), { Kind: "business", Template: "Your request to manage {name} was not approved", Params: { name: Business!.Name }, Href: `/directory/${Business!.Slug}/claim` }, Change);
		}
		await Notify([Claim.UserId], { Kind: "business", Template: Input.IsApproved ? "You now manage {name}" : "Your request to manage {name} was not approved", Params: { name: Business!.Name }, Href: `/directory/${Business!.Slug}/${Input.IsApproved ? "manage" : "claim"}` }, Change);
		await Audit(Actor.Id, Input.IsApproved ? "business.claim_approved" : "business.claim_rejected", { TargetType: "business", TargetId: Claim.BusinessId, Data: { ClaimId, Note } }, Change);
		const Ids = Closed.map((Item) => Item.DocumentId).filter((Id): Id is string => Id !== null);
		return Ids.length > 0 ? Change.delete(Tables.Media).where(and(inArray(Tables.Media.Id, Ids), eq(Tables.Media.Scope, "private"))).returning({ Key: Tables.Media.Key }) : [];
	});
	await DeleteMediaFiles(Documents.map((Item) => Item.Key));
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
