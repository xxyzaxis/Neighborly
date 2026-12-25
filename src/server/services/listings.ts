import "server-only";

import { and, asc, count, desc, eq, exists, gte, inArray, isNotNull, isNull, lt, lte, ne, or, sql, type SQL } from "drizzle-orm";
import { z } from "zod";

import { ListingCategories, ListingConditions, ListingTypes } from "@/lib/catalog";
import { FormatPrice } from "@/ui/time";

import { Track } from "../audit";
import { Db, Tables, type Transaction } from "../db";
import { AppError } from "../errors";
import { AttachMedia } from "../media";
import { Notify, NotifyEach } from "../notify";
import { NotBlocked, RequireGoodStanding, RequireMember, RequireWriter } from "../permissions";
import { RateLimit } from "../ratelimit";
import type { Viewer } from "../session";
import { CreateCompanionPost, UpdateCompanionPost } from "./spine";

const { Listings, ListingMedia, Posts, PostMedia, Communities, Memberships, Loans, SavedItems, Profiles, user } = Tables;
const LifeInDays = { sale: 30, free: 14, wanted: 30, borrow: 180, service: 90 };
export const ListingChoices = { sale: ["available", "reserved", "sold"], free: ["available", "reserved", "given_away"], wanted: ["available", "sold"], borrow: ["available", "reserved"], service: ["available", "reserved"] } as const;

const Input = z.object({
	Type: z.enum(Object.keys(ListingTypes) as [keyof typeof ListingTypes]),
	Title: z.string().trim().min(3, "Give it a title of at least 3 characters.").max(100, "Keep the title under 100 characters."),
	Description: z.string().trim().max(4000, "Keep the description under 4,000 characters.").default(""),
	PriceCents: z.number().int().min(0, "The price cannot be negative.").max(100_000_000, "That price is too high.").nullable().default(null),
	PriceNote: z.string().trim().max(80, "Keep the price note under 80 characters.").default(""),
	Category: z.enum(Object.keys(ListingCategories) as [keyof typeof ListingCategories], "Choose a category."),
	Condition: z.enum(Object.keys(ListingConditions) as [keyof typeof ListingConditions]).nullable().default(null),
	Area: z.string().trim().max(80, "Keep the pickup area under 80 characters.").default(""),
	Availability: z.string().trim().max(120, "Keep the availability under 120 characters.").default(""),
	MediaIds: z.array(z.uuid()).max(8, "Add up to 8 photos.").transform((Ids) => [...new Set(Ids)]).default([]),
});
export type ListingInput = z.input<typeof Input>;

function Normalize(Raw: unknown) {
	const Fields = Input.parse(Raw);
	if (Fields.Type === "sale" && !Fields.PriceCents) throw new AppError("Add a price, or choose Free if you are giving it away.", "invalid", "PriceCents");
	const HasPrice = ["sale", "wanted", "service"].includes(Fields.Type);
	return { ...Fields, PriceCents: HasPrice && Fields.PriceCents ? Fields.PriceCents : null, PriceNote: Fields.Type === "service" ? Fields.PriceNote : "", Condition: ["wanted", "service"].includes(Fields.Type) ? null : Fields.Condition };
}

export function IsReadablePost(ActorId: string) {
	return and(
		isNull(Posts.RemovedAt),
		isNull(Posts.DeletedAt),
		lte(Posts.PublishAt, sql`now()`),
		sql`(${Posts.AuthorId} = ${ActorId} or exists (select 1 from memberships m join communities c on c.id = m.community_id where m.community_id = ${Posts.CommunityId} and m.user_id = ${ActorId} and m.status = 'active' and c.deleted_at is null))`,
	)!;
}

export function MatchesText(Query: string, Title: unknown, Body: unknown) {
	const Pattern = `%${Query.replace(/[\\%_]/g, "\\$&")}%`;
	return sql`(unaccent(${Title} || ' ' || ${Body}) ilike unaccent(${Pattern}) or word_similarity(unaccent(${Query}), unaccent(${Title})) >= 0.4)`;
}

export function ParseId(Id: string) {
	const Parsed = z.uuid().safeParse(Id);
	if (!Parsed.success) throw new AppError("Not found.", "not_found");
	return Parsed.data;
}

const Filter = z.object({
	CommunityIds: z.array(z.uuid()).max(200),
	Type: z.enum(Object.keys(ListingTypes) as [keyof typeof ListingTypes]).optional().catch(undefined),
	Category: z.enum(Object.keys(ListingCategories) as [keyof typeof ListingCategories]).optional().catch(undefined),
	Condition: z.enum(Object.keys(ListingConditions) as [keyof typeof ListingConditions]).optional().catch(undefined),
	MinCents: z.number().int().min(0).optional().catch(undefined),
	MaxCents: z.number().int().min(0).max(2_000_000_000).optional().catch(undefined),
	Query: z.string().trim().max(80).optional().catch(undefined),
	Sort: z.enum(["recent", "price_low", "price_high"]).catch("recent").default("recent"),
	IsSavedOnly: z.boolean().default(false),
	SellerId: z.string().optional(),
	Page: z.number().int().min(1).max(200).catch(1).default(1),
});

const CoverId = sql<string | null>`(select media_id from listing_media where listing_id = ${Listings.Id} order by position limit 1)`;
const OutUntil = sql<string | null>`(select greatest(due_date, (now() at time zone 'Europe/Bratislava')::date)::text from loans where listing_id = ${Listings.Id} and status = 'lent' limit 1)`;

function CardFields(ActorId: string) {
	return {
		Id: Listings.Id,
		Type: Listings.Type,
		Title: Listings.Title,
		PriceCents: Listings.PriceCents,
		PriceNote: Listings.PriceNote,
		Category: Listings.Category,
		Condition: Listings.Condition,
		Area: Listings.Area,
		Status: Listings.Status,
		CreatedAt: Listings.CreatedAt,
		ExpiresAt: Listings.ExpiresAt,
		SellerId: Listings.SellerId,
		SellerName: user.name,
		CommunityId: Listings.CommunityId,
		CommunityName: Communities.Name,
		CoverId,
		OutUntil,
		IsSaved: sql<boolean>`exists (select 1 from saved_items where listing_id = ${Listings.Id} and user_id = ${ActorId})`,
	};
}

export type ListingCard = Awaited<ReturnType<typeof ListListings>>["Items"][number];

export async function ListListings(Actor: Viewer, Raw: z.input<typeof Filter>) {
	const Query = Filter.parse(Raw);
	if (Query.CommunityIds.length === 0) return { Items: [], HasMore: false, Total: 0 };
	const Conditions: (SQL | undefined)[] = [
		inArray(Listings.CommunityId, Query.CommunityIds),
		isNull(Listings.RemovedAt),
		isNull(Listings.DeletedAt),
		IsReadablePost(Actor.Id),
		NotBlocked(Actor.Id, Listings.SellerId),
		Query.IsSavedOnly ? exists(Db.select({ One: sql`1` }).from(SavedItems).where(and(eq(SavedItems.ListingId, Listings.Id), eq(SavedItems.UserId, Actor.Id)))) : and(inArray(Listings.Status, ["available", "reserved"]), sql`${Listings.ExpiresAt} > now()`),
		Query.Type ? eq(Listings.Type, Query.Type) : undefined,
		Query.Category ? eq(Listings.Category, Query.Category) : undefined,
		Query.Condition ? eq(Listings.Condition, Query.Condition) : undefined,
		Query.MinCents === undefined ? undefined : gte(sql`coalesce(${Listings.PriceCents}, 0)`, Query.MinCents),
		Query.MaxCents === undefined ? undefined : lte(sql`coalesce(${Listings.PriceCents}, 0)`, Query.MaxCents),
		Query.MinCents === undefined && Query.MaxCents === undefined ? undefined : or(isNotNull(Listings.PriceCents), inArray(Listings.Type, ["free", "borrow"])),
		Query.Query ? MatchesText(Query.Query, Listings.Title, Listings.Description) : undefined,
		Query.SellerId ? eq(Listings.SellerId, Query.SellerId) : undefined,
	];
	const Where = and(...Conditions);
	const Price = sql`coalesce(${Listings.PriceCents}, 0)`;
	const Order = Query.Sort === "price_low" ? [asc(Price), desc(Listings.CreatedAt)] : Query.Sort === "price_high" ? [desc(Price), desc(Listings.CreatedAt)] : [desc(Listings.CreatedAt), desc(Listings.Id)];
	const [Items, [Counted]] = await Promise.all([
		Db.select(CardFields(Actor.Id)).from(Listings).innerJoin(Posts, eq(Posts.ListingId, Listings.Id)).innerJoin(user, eq(user.id, Listings.SellerId)).innerJoin(Communities, eq(Communities.Id, Listings.CommunityId)).where(Where).orderBy(...Order).limit(24).offset((Query.Page - 1) * 24),
		Db.select({ Total: count() }).from(Listings).innerJoin(Posts, eq(Posts.ListingId, Listings.Id)).where(Where),
	]);
	return { Items, HasMore: Counted!.Total > Query.Page * 24, Total: Counted!.Total };
}

export async function ListMyListings(Actor: Viewer) {
	return Db.select(CardFields(Actor.Id))
		.from(Listings)
		.innerJoin(Posts, eq(Posts.ListingId, Listings.Id))
		.innerJoin(user, eq(user.id, Listings.SellerId))
		.innerJoin(Communities, eq(Communities.Id, Listings.CommunityId))
		.where(and(eq(Listings.SellerId, Actor.Id), isNull(Listings.RemovedAt), isNull(Listings.DeletedAt), IsReadablePost(Actor.Id)))
		.orderBy(sql`case when ${Listings.Status} in ('available', 'reserved') then 0 when ${Listings.Status} = 'expired' then 1 else 2 end`, desc(Listings.CreatedAt))
		.limit(100);
}

export async function GetListing(Actor: Viewer, RawId: string) {
	const Id = ParseId(RawId);
	const [Row] = await Db.select({ ...CardFields(Actor.Id), Description: Listings.Description, Availability: Listings.Availability, PostId: Posts.Id, SellerImage: user.image, SellerBio: Profiles.Bio, ShowListings: Profiles.ShowListings, CommunityKind: Communities.Kind })
		.from(Listings)
		.innerJoin(Posts, eq(Posts.ListingId, Listings.Id))
		.innerJoin(user, eq(user.id, Listings.SellerId))
		.innerJoin(Profiles, eq(Profiles.UserId, Listings.SellerId))
		.innerJoin(Communities, eq(Communities.Id, Listings.CommunityId))
		.where(and(eq(Listings.Id, Id), isNull(Listings.RemovedAt), isNull(Listings.DeletedAt), IsReadablePost(Actor.Id), NotBlocked(Actor.Id, Listings.SellerId)));
	if (!Row) throw new AppError("Not found.", "not_found");
	const [Images, [Seat], [Finished], More] = await Promise.all([
		Db.select({ Id: ListingMedia.MediaId, Width: Tables.Media.Width, Height: Tables.Media.Height, Alt: Tables.Media.Alt }).from(ListingMedia).innerJoin(Tables.Media, eq(Tables.Media.Id, ListingMedia.MediaId)).where(eq(ListingMedia.ListingId, Id)).orderBy(asc(ListingMedia.Position)),
		Db.select({ JoinedAt: Memberships.CreatedAt, IsVerified: sql<boolean>`${Memberships.VerifiedAt} is not null` }).from(Memberships).where(and(eq(Memberships.CommunityId, Row.CommunityId), eq(Memberships.UserId, Row.SellerId), eq(Memberships.Status, "active"))),
		Db.select({ Total: count() }).from(Listings).where(and(eq(Listings.SellerId, Row.SellerId), eq(Listings.CommunityId, Row.CommunityId), inArray(Listings.Status, ["sold", "given_away"]), ne(Listings.Type, "wanted"), isNull(Listings.RemovedAt))),
		Row.ShowListings && Row.SellerId !== Actor.Id ? ListListings(Actor, { CommunityIds: [Row.CommunityId], SellerId: Row.SellerId }) : { Items: [] },
	]);
	const { SellerId, SellerName, SellerImage, SellerBio, ShowListings, ...Listing } = Row;
	return {
		...Listing,
		IsLeft: SellerId === Actor.Id && Seat === undefined,
		Images,
		IsMine: SellerId === Actor.Id,
		Seller: { Id: SellerId, Name: SellerName, Image: SellerImage, Bio: SellerBio, JoinedAt: Seat?.JoinedAt ?? null, IsVerified: Seat?.IsVerified ?? false, Finished: ShowListings || SellerId === Actor.Id ? Finished!.Total : 0 },
		More: More.Items.filter((Item) => Item.Id !== Id).slice(0, 4),
	};
}

async function LinkMedia(Connection: Transaction, Actor: Viewer, ListingId: string, PostId: string, CommunityId: string, MediaIds: string[]) {
	await AttachMedia(Actor, MediaIds, "community", CommunityId, Connection);
	await Connection.delete(ListingMedia).where(eq(ListingMedia.ListingId, ListingId));
	await Connection.delete(PostMedia).where(eq(PostMedia.PostId, PostId));
	if (MediaIds.length === 0) return;
	await Connection.insert(ListingMedia).values(MediaIds.map((MediaId, Position) => ({ ListingId, MediaId, Position })));
	await Connection.insert(PostMedia).values(MediaIds.map((MediaId, Position) => ({ PostId, MediaId, Position })));
}

export async function CreateListing(Actor: Viewer, Raw: ListingInput & { CommunityId: string }) {
	const CommunityId = ParseId(Raw.CommunityId);
	await RequireWriter(Actor, CommunityId);
	const { MediaIds, ...Fields } = Normalize(Raw);
	await RateLimit(`listing:${Actor.Id}`, 20, 86_400);
	const Listing = await Db.transaction(async (Work) => {
		const [Row] = await Work.insert(Listings).values({ ...Fields, CommunityId, SellerId: Actor.Id, ExpiresAt: new Date(Date.now() + LifeInDays[Fields.Type] * 86_400_000) }).returning();
		const Post = await CreateCompanionPost(Work, Actor, { CommunityId, Category: "marketplace", Title: Fields.Title, Body: Fields.Description, Area: Fields.Area, ListingId: Row!.Id });
		await LinkMedia(Work, Actor, Row!.Id, Post.Id, CommunityId, MediaIds);
		return Row!;
	});
	await Track("listing_created", Actor, CommunityId);
	return { Id: Listing.Id };
}

async function LockOwn(Work: Transaction, Actor: Viewer, RawId: string) {
	const [Row] = await Work.select({ Listing: Listings, PostId: Posts.Id })
		.from(Listings)
		.innerJoin(Posts, eq(Posts.ListingId, Listings.Id))
		.where(and(eq(Listings.Id, ParseId(RawId)), eq(Listings.SellerId, Actor.Id), isNull(Listings.RemovedAt), isNull(Listings.DeletedAt), isNull(Posts.RemovedAt)))
		.for("update", { of: Listings });
	if (!Row) throw new AppError("Not found.", "not_found");
	return { ...Row.Listing, PostId: Row.PostId };
}

async function TellSavers(Actor: Viewer, Listing: { Id: string; Title: string; CommunityId: string }, Change: { Name: "reserved" | "gone" | "free" } | { Name: "price"; Cents: number; Currency: string }) {
	const GroupKey = `saved:${Listing.Id}:${Change.Name}`;
	const Savers = await Db.select({ Id: SavedItems.UserId, Language: Profiles.Language })
		.from(SavedItems)
		.innerJoin(Profiles, eq(Profiles.UserId, SavedItems.UserId))
		.innerJoin(Memberships, and(eq(Memberships.UserId, SavedItems.UserId), eq(Memberships.CommunityId, Listing.CommunityId), eq(Memberships.Status, "active")))
		.where(and(eq(SavedItems.ListingId, Listing.Id), sql`not exists (select 1 from notifications n where n.user_id = ${SavedItems.UserId} and n.group_key = ${GroupKey} ${Change.Name === "price" ? sql`and (n.params->>'cents')::int <= ${Change.Cents}` : sql``})`));
	const Shared = { Kind: "listing" as const, Href: `/market/${Listing.Id}`, ActorId: Actor.Id, CommunityId: Listing.CommunityId, GroupKey };
	for (const Language of ["en", "sk"] as const) {
		const Ids = Savers.filter((Row) => (Row.Language === "sk" ? "sk" : "en") === Language).map((Row) => Row.Id);
		if (Change.Name === "reserved") await Notify(Ids, { ...Shared, Template: "{title}, which you saved, is reserved now.", Params: { title: Listing.Title } });
		else if (Change.Name === "gone") await Notify(Ids, { ...Shared, Template: "{title}, which you saved, is no longer available.", Params: { title: Listing.Title } });
		else if (Change.Name === "free") await Notify(Ids, { ...Shared, Template: "{title}, which you saved, is free now.", Params: { title: Listing.Title } });
		else if (Change.Name === "price") await Notify(Ids, { ...Shared, Template: "{title}, which you saved, now costs {price}.", Params: { title: Listing.Title, price: FormatPrice(Change.Cents, Language, Change.Currency), cents: String(Change.Cents) } });
	}
}

export async function UpdateListing(Actor: Viewer, Id: string, Raw: ListingInput) {
	const { MediaIds, ...Fields } = Normalize(Raw);
	await RateLimit(`listing-edit:${Actor.Id}`, 60, 3600);
	const Before = await Db.transaction(async (Work) => {
		const Current = await LockOwn(Work, Actor, Id);
		await RequireWriter(Actor, Current.CommunityId);
		if (Current.Type !== Fields.Type) {
			if (!["available", "reserved", "expired"].includes(Current.Status)) throw new AppError("This listing is closed. Make it available again before changing its type.", "conflict");
			if (Current.Type === "borrow" && (await HasOpenLoans(Work, Current.Id))) throw new AppError("Finish the open loans before you change this.", "conflict");
		}
		await Work.update(Listings).set({ ...Fields, UpdatedAt: new Date() }).where(eq(Listings.Id, Current.Id));
		await UpdateCompanionPost(Work, { ListingId: Current.Id }, { Title: Fields.Title, Body: Fields.Description, Area: Fields.Area });
		await LinkMedia(Work, Actor, Current.Id, Current.PostId, Current.CommunityId, MediaIds);
		return Current;
	});
	if (Before.Type === "sale" && ["available", "reserved"].includes(Before.Status) && Before.ExpiresAt > new Date()) {
		const Listing = { Id: Before.Id, Title: Fields.Title, CommunityId: Before.CommunityId };
		if (Fields.Type === "free") await TellSavers(Actor, Listing, { Name: "free" });
		else if (Fields.Type === "sale" && Fields.PriceCents && Before.PriceCents && Fields.PriceCents < Before.PriceCents) await TellSavers(Actor, Listing, { Name: "price", Cents: Fields.PriceCents, Currency: Before.Currency });
	}
	return { Id };
}

async function HasOpenLoans(Work: Transaction, ListingId: string) {
	const [Open] = await Work.select({ Id: Loans.Id }).from(Loans).where(and(eq(Loans.ListingId, ListingId), inArray(Loans.Status, ["requested", "approved", "lent"]))).limit(1);
	return Boolean(Open);
}

export async function SetListingStatus(Actor: Viewer, Id: string, Status: string) {
	RequireGoodStanding(Actor);
	await RateLimit(`listing-edit:${Actor.Id}`, 60, 3600);
	const Listing = await Db.transaction(async (Work) => {
		const Current = await LockOwn(Work, Actor, Id);
		const Next = ListingChoices[Current.Type].find((Choice) => Choice === Status);
		if (!Next) throw new AppError("That status does not fit this kind of listing.");
		if (Next !== "sold" && Next !== "given_away") await RequireMember(Actor, Current.CommunityId);
		const IsReopened = Next === "available" && Current.ExpiresAt < new Date();
		await Work.update(Listings).set({ Status: Next, UpdatedAt: new Date(), ...(IsReopened ? { ExpiresAt: new Date(Date.now() + LifeInDays[Current.Type] * 86_400_000) } : {}) }).where(eq(Listings.Id, Current.Id));
		return { ...Current, Next };
	});
	if (Listing.Next !== Listing.Status && Listing.Next !== "available") await TellSavers(Actor, Listing, { Name: Listing.Next === "reserved" ? "reserved" : "gone" });
	if (["sold", "given_away"].includes(Listing.Next) && Listing.Status !== Listing.Next) await Track("listing_completed", Actor, Listing.CommunityId, true);
}

export async function RenewListing(Actor: Viewer, Id: string) {
	await RateLimit(`listing-edit:${Actor.Id}`, 60, 3600);
	await Db.transaction(async (Work) => {
		const Current = await LockOwn(Work, Actor, Id);
		await RequireWriter(Actor, Current.CommunityId);
		if (["sold", "given_away"].includes(Current.Status)) throw new AppError("This listing is closed. Make it available again first.", "conflict");
		await Work.update(Listings).set({ Status: Current.Status === "expired" ? "available" : Current.Status, ExpiresAt: new Date(Date.now() + LifeInDays[Current.Type] * 86_400_000), UpdatedAt: new Date() }).where(eq(Listings.Id, Current.Id));
	});
}

export async function DeleteListing(Actor: Viewer, Id: string) {
	await Db.transaction(async (Work) => {
		const Current = await LockOwn(Work, Actor, Id);
		const [Lent] = await Work.select({ Id: Loans.Id }).from(Loans).where(and(eq(Loans.ListingId, Current.Id), inArray(Loans.Status, ["approved", "lent"]))).limit(1);
		if (Lent) throw new AppError("Someone has this on loan. Mark it returned or cancel the loan first.", "conflict");
		await Work.update(Loans).set({ Status: "declined" }).where(and(eq(Loans.ListingId, Current.Id), eq(Loans.Status, "requested")));
		await Work.update(Listings).set({ DeletedAt: new Date() }).where(eq(Listings.Id, Current.Id));
		await UpdateCompanionPost(Work, { ListingId: Current.Id }, { DeletedAt: new Date() });
	});
}

export async function ExpireListings() {
	return Db.transaction(async (Work) => {
		const Due = await Work.select({ Id: Listings.Id, SellerId: Listings.SellerId, Title: Listings.Title, CommunityId: Listings.CommunityId })
			.from(Listings)
			.where(and(inArray(Listings.Status, ["available", "reserved"]), lt(Listings.ExpiresAt, new Date()), isNull(Listings.DeletedAt), isNull(Listings.RemovedAt), sql`not exists (select 1 from loans where listing_id = ${Listings.Id} and status in ('approved', 'lent'))`))
			.limit(500)
			.for("update", { skipLocked: true });
		if (Due.length === 0) return 0;
		await Work.update(Listings).set({ Status: "expired", UpdatedAt: new Date() }).where(inArray(Listings.Id, Due.map((Row) => Row.Id)));
		await NotifyEach(Due.map((Row) => ({ UserId: Row.SellerId, Params: { title: Row.Title }, Href: `/market/${Row.Id}`, CommunityId: Row.CommunityId })), { Kind: "listing", Template: "Your listing {title} has ended. Renew it if it is still available." }, Work);
		return Due.length;
	});
}
