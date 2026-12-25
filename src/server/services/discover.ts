import "server-only";

import { and, asc, desc, eq, gt, gte, inArray, isNotNull, isNull, ne, notInArray, or, sql, type SQL } from "drizzle-orm";

import type { MapPoint } from "@/features/discover/map-view";

import { Db, Tables } from "../db";
import { NotBlocked, ReachesEntrance, type MyCommunity } from "../permissions";
import type { Viewer } from "../session";

import { BasedNear, BaseLat, BaseLng, Distance } from "./businesses";

type Origin = { Lat: number; Lng: number } | null;
export type Scope = { Ids: string[]; Communities: MyCommunity[]; From: Origin };

const { Communities, Events, Listings, HelpRequests, Issues, LostItems, Posts, Businesses } = Tables;
const Within = (Lat: unknown, Lng: unknown, From: { Lat: number; Lng: number }) => sql`(${Lat} between ${From.Lat - 0.3}::float8 and ${From.Lat + 0.3}::float8 and ${Lng} between ${From.Lng - 0.45}::float8 and ${From.Lng + 0.45}::float8)`;
const Members = sql<number>`(select count(*)::int from memberships m where m.community_id = "communities"."id" and m.status = 'active')`;
const CoverOf = (Table: "listing", Id: unknown) => sql<string | null>`(select media_id from ${sql.raw(`${Table}_media`)} where ${sql.raw(`${Table}_id`)} = ${Id} order by position limit 1)`;

function VisibleEvents(Actor: Viewer, Scope: Scope) {
	const Nearby = Scope.From ? Within(sql`coalesce(${Events.Lat}, ${Communities.Lat})`, sql`coalesce(${Events.Lng}, ${Communities.Lng})`, Scope.From) : undefined;
	return and(
		gt(Events.EndsAt, sql`now()`), isNull(Events.CancelledAt), isNull(Events.RemovedAt), isNull(Communities.DeletedAt),
		or(Scope.Ids.length > 0 ? inArray(Events.CommunityId, Scope.Ids) : undefined, and(eq(Events.Visibility, "public"), Nearby)),
		or(isNull(Events.OrganizerId), NotBlocked(Actor.Id, Events.OrganizerId)),
	);
}

function OpenListings(Actor: Viewer, Ids: string[]) {
	return and(inArray(Listings.CommunityId, Ids), eq(Listings.Status, "available"), gt(Listings.ExpiresAt, sql`now()`), isNull(Listings.RemovedAt), isNull(Listings.DeletedAt), NotBlocked(Actor.Id, Listings.SellerId));
}

export async function GetDiscover(Actor: Viewer, Scope: Scope) {
	const { Ids, From } = Scope;
	const HasAny = Ids.length > 0;
	const Total = async (Table: typeof Listings | typeof HelpRequests | typeof Issues | typeof LostItems, Where: SQL | undefined) => (HasAny ? Db.$count(Table, Where) : 0);
	const Mine = Scope.Communities.map((Community) => Community.Id);
	const Joinable = () => {
		const Order = From ? [sql`${Distance(Communities.Lat, Communities.Lng, From)} asc nulls last`] : [];
		return Db.select({ Id: Communities.Id, Slug: Communities.Slug, Name: Communities.Name, Kind: Communities.Kind, Privacy: Communities.Privacy, Description: sql<string>`left(${Communities.Description}, 160)`, LogoId: Communities.LogoId, CoverId: Communities.CoverId, IsVerified: sql<boolean>`${Communities.VerifiedAt} is not null`, Members })
			.from(Communities)
			.where(and(
				isNull(Communities.DeletedAt), ne(Communities.Privacy, "invite"), ne(Communities.Kind, "building"),
				Mine.length > 0 ? notInArray(Communities.Id, Mine) : undefined,
				sql`not exists (select 1 from memberships m where m.community_id = "communities"."id" and m.user_id = ${Actor.Id} and m.status <> 'active')`,
				From ? or(isNull(Communities.Lat), Within(Communities.Lat, Communities.Lng, From)) : undefined,
			)).orderBy(...Order, desc(Members), asc(Communities.Name)).limit(4);
	};
	const [ToJoin, Upcoming, Market, Help, Places, News, ListingCount, HelpCount, IssueCount, LostCount] = await Promise.all([
		Joinable(),
		Db.select({ Id: Events.Id, Title: Events.Title, StartsAt: Events.StartsAt, Venue: Events.Venue, CoverId: Events.CoverId, IsOfficial: Events.IsOfficial, CommunityName: Communities.Name, Going: sql<number>`(select count(*)::int from event_attendees a where a.event_id = "events"."id" and a.status = 'going' and ${NotBlocked(Actor.Id, sql`a.user_id`)})` })
			.from(Events).innerJoin(Communities, eq(Communities.Id, Events.CommunityId))
			.where(and(VisibleEvents(Actor, Scope), sql`(${Events.SeriesId} is null or ${Events.StartsAt} = (select min(s.starts_at) from events s where s.series_id = ${Events.SeriesId} and s.ends_at > now() and s.cancelled_at is null and s.removed_at is null))`))
			.orderBy(asc(Events.StartsAt)).limit(5),
		HasAny ? Db.select({ Id: Listings.Id, Title: Listings.Title, Category: Listings.Category, Type: Listings.Type, PriceNote: Listings.PriceNote, PriceCents: Listings.PriceCents, Currency: Listings.Currency, MediaId: CoverOf("listing", Listings.Id) })
			.from(Listings).where(OpenListings(Actor, Ids)).orderBy(desc(Listings.CreatedAt)).limit(6) : [],
		HasAny ? Db.select({ Id: HelpRequests.Id, Title: HelpRequests.Title, Direction: HelpRequests.Direction, Timing: HelpRequests.Timing, CommunityName: Communities.Name })
			.from(HelpRequests).innerJoin(Communities, eq(Communities.Id, HelpRequests.CommunityId))
			.where(and(inArray(HelpRequests.CommunityId, Ids), inArray(HelpRequests.Status, ["open", "responses"]), isNull(HelpRequests.RemovedAt), isNull(HelpRequests.DeletedAt), NotBlocked(Actor.Id, HelpRequests.AuthorId))).orderBy(desc(HelpRequests.CreatedAt)).limit(3) : [],
		Db.select({ Id: Businesses.Id, Slug: Businesses.Slug, Name: Businesses.Name, Category: Businesses.Category, LogoId: Businesses.LogoId, CoverId: Businesses.CoverId, Hours: Businesses.Hours, HourExceptions: Businesses.HourExceptions, Km: From ? sql<number | null>`${Distance(BaseLat, BaseLng, From)}` : sql<number | null>`null`, RatingSum: Businesses.RatingSum, RatingCount: Businesses.RatingCount })
			.from(Businesses).where(and(isNull(Businesses.RemovedAt), From ? and(BasedNear(From), sql`${BaseLat} is not null`) : undefined))
			.orderBy(...(From ? [sql`floor(${Distance(BaseLat, BaseLng, From)} / 2)`] : []), sql`(${Businesses.RatingSum} + 3.8 * 4) / (${Businesses.RatingCount} + 4.0) desc`, asc(Businesses.Name)).limit(5),
		HasAny ? Db.select({ Id: Posts.Id, Title: Posts.Title, Body: sql<string>`left(${Posts.Body}, 140)`, PublishAt: Posts.PublishAt, CommunityName: Communities.Name })
			.from(Posts).innerJoin(Communities, eq(Communities.Id, Posts.CommunityId))
			.where(and(inArray(Posts.CommunityId, Ids), eq(Posts.IsOfficial, true), inArray(Posts.Category, ["announcement", "safety", "news"]), isNull(Posts.RemovedAt), isNull(Posts.DeletedAt), sql`${Posts.PublishAt} <= now()`, ReachesEntrance(Actor.Id), or(isNull(Posts.ExpiresAt), gt(Posts.ExpiresAt, sql`now()`)))).orderBy(desc(Posts.PublishAt)).limit(3) : [],
		Total(Listings, HasAny ? OpenListings(Actor, Ids) : undefined),
		Total(HelpRequests, HasAny ? and(inArray(HelpRequests.CommunityId, Ids), inArray(HelpRequests.Status, ["open", "responses"]), isNull(HelpRequests.RemovedAt), isNull(HelpRequests.DeletedAt), NotBlocked(Actor.Id, HelpRequests.AuthorId)) : undefined),
		Total(Issues, HasAny ? and(inArray(Issues.CommunityId, Ids), inArray(Issues.Status, ["submitted", "reviewed", "forwarded"]), isNull(Issues.RemovedAt)) : undefined),
		Total(LostItems, HasAny ? and(inArray(LostItems.CommunityId, Ids), isNull(LostItems.ResolvedAt), gte(LostItems.CreatedAt, sql`now() - interval '60 days'`), sql`exists (select 1 from posts p where p.lost_item_id = "lost_items"."id" and p.removed_at is null and p.deleted_at is null)`, NotBlocked(Actor.Id, LostItems.AuthorId)) : undefined),
	]);
	const Shortcuts = HasAny ? await Db.select({ Id: Communities.Id, Name: Communities.Name, Slug: Communities.Slug, Shortcuts: Communities.Shortcuts }).from(Communities).where(and(inArray(Communities.Id, Ids), isNull(Communities.DeletedAt))) : [];
	return {
		ToJoin, Upcoming, Market, Help, Places, News,
		Counts: { Listings: ListingCount, Help: HelpCount, Issues: IssueCount, Lost: LostCount },
		Shortcuts: Shortcuts.flatMap((Community) => Community.Shortcuts.filter((Item) => /^https?:\/\//i.test(Item.Url)).map((Item) => ({ ...Item, CommunityName: Community.Name }))).slice(0, 6),
	};
}

export type MapFilter = "all" | "events" | "businesses" | "issues" | "market" | "communities";
const Coarse = (Value: number) => Math.round(Value * 1000) / 1000;

export async function GetMapPoints(Actor: Viewer, Scope: Scope, Filter: MapFilter): Promise<(MapPoint & { StartsAt?: Date; Category?: string; Total?: number; Status?: string })[]> {
	const { Ids, From } = Scope;
	const Wants = (Name: MapFilter) => Filter === "all" || Filter === Name;
	const [EventRows, BusinessRows, IssueRows, CommunityRows] = await Promise.all([
		Wants("events") ? Db.select({ Id: Events.Id, Title: Events.Title, StartsAt: Events.StartsAt, Venue: Events.Venue, Lat: Events.Lat, Lng: Events.Lng, MediaId: Events.CoverId })
			.from(Events).innerJoin(Communities, eq(Communities.Id, Events.CommunityId))
			.where(and(VisibleEvents(Actor, Scope), isNotNull(Events.Lat), isNotNull(Events.Lng))).orderBy(asc(Events.StartsAt)).limit(150) : [],
		Wants("businesses") ? Db.select({ Id: Businesses.Id, Slug: Businesses.Slug, Title: Businesses.Name, Category: Businesses.Category, Lat: Businesses.Lat, Lng: Businesses.Lng, MediaId: sql<string | null>`coalesce(${Businesses.CoverId}, ${Businesses.LogoId})` })
			.from(Businesses).where(and(isNull(Businesses.RemovedAt), isNotNull(Businesses.Lat), isNotNull(Businesses.Lng), ne(Businesses.Address, ""), From ? Within(Businesses.Lat, Businesses.Lng, From) : undefined)).orderBy(From ? Distance(Businesses.Lat, Businesses.Lng, From) : asc(Businesses.Name)).limit(200) : [],
		Wants("issues") && Ids.length > 0 ? Db.select({ Id: Issues.Id, Title: Issues.Title, Category: Issues.Category, Status: Issues.Status, Lat: Issues.Lat, Lng: Issues.Lng })
			.from(Issues).where(and(inArray(Issues.CommunityId, Ids), isNotNull(Issues.Lat), isNotNull(Issues.Lng), isNull(Issues.RemovedAt), inArray(Issues.Status, ["submitted", "reviewed", "forwarded"]), or(isNull(Issues.ReporterId), NotBlocked(Actor.Id, Issues.ReporterId)))).orderBy(desc(Issues.CreatedAt)).limit(150) : [],
		Wants("communities") || Filter === "market" ? Db.select({ Id: Communities.Id, Slug: Communities.Slug, Title: Communities.Name, Kind: Communities.Kind, Lat: Communities.Lat, Lng: Communities.Lng, MediaId: Communities.CoverId, Total: Ids.length > 0 ? sql<number>`(select count(*)::int from listings where ${and(OpenListings(Actor, Ids), sql`${Listings.CommunityId} = "communities"."id"`)})` : sql<number>`0` })
			.from(Communities).where(and(
				isNull(Communities.DeletedAt), ne(Communities.Kind, "building"), isNotNull(Communities.Lat), isNotNull(Communities.Lng),
				Ids.length > 0 ? or(inArray(Communities.Id, Ids), and(eq(Communities.Privacy, "public"), From ? Within(Communities.Lat, Communities.Lng, From) : undefined)) : and(eq(Communities.Privacy, "public"), From ? Within(Communities.Lat, Communities.Lng, From) : undefined),
			)).orderBy(asc(Communities.Name)).limit(100) : [],
	]);
	return [
		...EventRows.map((Item) => ({ Id: `event-${Item.Id}`, Kind: "event" as const, Title: Item.Title, Subtitle: Item.Venue, StartsAt: Item.StartsAt, Lat: Coarse(Item.Lat!), Lng: Coarse(Item.Lng!), MediaId: Item.MediaId, Href: `/events/${Item.Id}` })),
		...BusinessRows.map((Item) => ({ Id: `business-${Item.Id}`, Kind: "business" as const, Title: Item.Title, Category: Item.Category, Lat: Item.Lat!, Lng: Item.Lng!, MediaId: Item.MediaId, Href: `/directory/${Item.Slug}` })),
		...IssueRows.map((Item) => ({ Id: `issue-${Item.Id}`, Kind: "issue" as const, Title: Item.Title, Category: Item.Category, Status: Item.Status, Lat: Coarse(Item.Lat!), Lng: Coarse(Item.Lng!), Href: `/issues/${Item.Id}` })),
		...CommunityRows.filter((Item) => Filter !== "market" || Item.Total > 0).map((Item) => ({ Id: `community-${Item.Id}`, Kind: Filter === "market" ? ("listing" as const) : ("community" as const), Title: Item.Title, Category: Item.Kind, Total: Item.Total, Lat: Coarse(Item.Lat!), Lng: Coarse(Item.Lng!), MediaId: Item.MediaId, IsApproximate: true, Href: Filter === "market" ? "/market" : `/c/${Item.Slug}` })),
	];
}
