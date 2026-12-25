import "server-only";

import { and, desc, eq, isNull, ne, or, sql } from "drizzle-orm";
import { z } from "zod";

import { Db, Tables } from "../db";
import { AppError } from "../errors";
import { RateLimit } from "../ratelimit";
import type { Viewer } from "../session";

export type PlaceOption = { Id: string; Name: string; Region: string; PostalCode: string };

const Position = z.object({ Lat: z.number().min(-90).max(90), Lng: z.number().min(-180).max(180) });

export function FoldText(Value: string) {
	return Value.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

export async function SearchPlaces(Input: string, Limit = 8): Promise<PlaceOption[]> {
	const Query = FoldText(Input.slice(0, 80));
	const Digits = Query.replace(/\s/g, "");
	if (Digits.length < 2) return [];
	if (/^\d+$/.test(Digits)) {
		const Rows = await Db.execute<{ id: string; name: string; region: string; postal_code: string }>(sql`
			select id, name, region, postal_code from places
			where replace(postal_code, ' ', '') like ${`${Digits.slice(0, 5)}%`}
			order by postal_code, (region = '')::int, name limit ${Limit}`);
		return Rows.rows.map((Row) => ({ Id: Row.id, Name: Row.name.replace(/ \d+$/, ""), Region: Row.region, PostalCode: Row.postal_code }));
	}
	const Rows = await Db.execute<{ id: string; name: string; region: string; postal_code: string; codes: string }>(sql`
		with folded as (
			select id, name, region, postal_code, lat, lng, trim(regexp_replace(lower(unaccent(name)), '[^a-z0-9]+', ' ', 'g')) as plain,
				trim(regexp_replace(lower(unaccent(region)), '[^a-z0-9]+', ' ', 'g')) as plain_region
			from places where region <> '' and name !~ ' [0-9]+$'
		), scored as (
			select *, case
				when plain = ${Query} then 0
				when ' ' || plain || ' ' || plain_region like ${`% ${Query}%`} then 1
				else 2 end as tier, greatest(similarity(plain, ${Query}), word_similarity(${Query}, plain)) as likeness
			from folded
			where ' ' || plain || ' ' || plain_region like ${`% ${Query}%`} or word_similarity(${Query}, plain) > 0.45
		), grouped as (
			select name, region, min(tier) as tier, max(likeness) as likeness, min(postal_code) as postal_code, count(*) as codes, (array_agg(id order by postal_code))[1] as id
			from scored group by name, region
		)
		select id, name, region, postal_code, codes from grouped order by tier, (tier = 1)::int * -codes, likeness desc, length(name), name, region limit ${Limit}`);
	return Rows.rows.map((Row) => ({ Id: Row.id, Name: Row.name, Region: Row.region, PostalCode: Number(Row.codes) === 1 ? Row.postal_code : "" }));
}

export async function FindNearestPlace(Actor: Viewer, Input: { Lat: number; Lng: number }): Promise<PlaceOption> {
	const Spot = Position.parse(Input);
	await RateLimit(`locate:${Actor.Id}`, 20, 3600);
	const Lat = Math.round(Spot.Lat * 100) / 100;
	const Lng = Math.round(Spot.Lng * 100) / 100;
	const Rows = await Db.execute<{ id: string; name: string; region: string; distance: number }>(sql`
		select id, name, region, sqrt(power((lat - ${Lat}) * 111.2, 2) + power((lng - ${Lng}) * 111.2 * cos(radians(${Lat})), 2)) as distance
		from places where region <> '' order by distance, postal_code limit 1`);
	const Nearest = Rows.rows[0];
	if (!Nearest || Nearest.distance > 40) throw new AppError("We only know places in Slovakia so far. Search for yours by name or postal code.");
	return { Id: Nearest.id, Name: Nearest.name, Region: Nearest.region, PostalCode: "" };
}

export async function GetPlace(Id: string | null) {
	if (!Id || !z.uuid().safeParse(Id).success) return null;
	const [Row] = await Db.select().from(Tables.Places).where(eq(Tables.Places.Id, Id));
	return Row ? { Id: Row.Id, Name: Row.Name.replace(/ \d+$/, ""), Region: Row.Region, PostalCode: Row.PostalCode, Lat: Row.Lat, Lng: Row.Lng } : null;
}

export async function SetPlace(Actor: Viewer, PlaceId: string | null) {
	await RateLimit(`profile:${Actor.Id}`, 60, 3600);
	if (PlaceId && !(await GetPlace(PlaceId))) throw new AppError("Choose a place from the list.", "invalid", "Place");
	await Db.update(Tables.Profiles).set({ PlaceId }).where(eq(Tables.Profiles.UserId, Actor.Id));
}

const Distance = (Lat: number, Lng: number) => sql<number | null>`coalesce(
	sqrt(power((${Tables.Places.Lat} - ${Lat}) * 111.2, 2) + power((${Tables.Places.Lng} - ${Lng}) * 111.2 * cos(radians(${Lat})), 2)), null)`;

const PublicFields = {
	Id: Tables.Communities.Id,
	Slug: Tables.Communities.Slug,
	Name: Tables.Communities.Name,
	Kind: Tables.Communities.Kind,
	Privacy: Tables.Communities.Privacy,
	Description: Tables.Communities.Description,
	LogoId: Tables.Communities.LogoId,
	PlaceName: Tables.Places.Name,
	IsOfficial: sql<boolean>`${Tables.Communities.VerifiedAt} is not null`,
	Members: sql<number>`(select count(*)::int from memberships m where m.community_id = ${Tables.Communities.Id} and m.status = 'active')`,
};

export async function ListNearbyCommunities(Actor: Viewer, PlaceId: string | null) {
	const Place = await GetPlace(PlaceId);
	if (!Place) return [];
	const Range = Distance(Place.Lat, Place.Lng);
	return Db.select({ ...PublicFields, Distance: Range, Status: Tables.Memberships.Status })
		.from(Tables.Communities)
		.innerJoin(Tables.Places, eq(Tables.Places.Id, Tables.Communities.PlaceId))
		.leftJoin(Tables.Memberships, and(eq(Tables.Memberships.CommunityId, Tables.Communities.Id), eq(Tables.Memberships.UserId, Actor.Id)))
		.where(and(isNull(Tables.Communities.DeletedAt), ne(Tables.Communities.Privacy, "invite"), Actor.EmailVerified ? undefined : or(eq(Tables.Communities.Privacy, "public"), sql`${Tables.Memberships.Status} is not null`), sql`${Tables.Memberships.Status} is distinct from 'banned'`, sql`${Range} < 25`))
		.orderBy(sql`round(${Range}::numeric / 3)`, sql`array_position(array['neighborhood','building','municipality','group']::community_kind[], ${Tables.Communities.Kind})`, desc(PublicFields.Members), Tables.Communities.Name)
		.limit(30);
}

export async function ExploreCommunities(Input: { PlaceId?: string | null; Kind?: string | null; Page?: number }) {
	const Place = await GetPlace(Input.PlaceId ?? null);
	const Page = Math.min(50, Math.max(1, Math.trunc(Input.Page ?? 1) || 1));
	const Kind = z.enum(["neighborhood", "building", "group", "municipality"]).nullable().catch(null).parse(Input.Kind ?? null);
	const Range = Place ? Distance(Place.Lat, Place.Lng) : null;
	const Rows = await Db.select(PublicFields)
		.from(Tables.Communities)
		.leftJoin(Tables.Places, eq(Tables.Places.Id, Tables.Communities.PlaceId))
		.where(and(isNull(Tables.Communities.DeletedAt), eq(Tables.Communities.Privacy, "public"), Kind ? eq(Tables.Communities.Kind, Kind) : undefined, Range ? sql`${Range} < 40` : undefined))
		.orderBy(...(Range ? [sql`round(${Range}::numeric / 3)`] : []), desc(PublicFields.Members), Tables.Communities.Name)
		.limit(21)
		.offset((Page - 1) * 20);
	return { Place, Page, Rows: Rows.slice(0, 20), HasMore: Rows.length > 20 };
}

export async function GetPublicCommunity(Slug: string) {
	const [Community] = await Db.select({ ...PublicFields, Rules: Tables.Communities.Rules, Topic: Tables.Communities.Topic, CoverId: Tables.Communities.CoverId, Accent: Tables.Communities.Accent, CreatedAt: Tables.Communities.CreatedAt, Region: Tables.Places.Region })
		.from(Tables.Communities)
		.leftJoin(Tables.Places, eq(Tables.Places.Id, Tables.Communities.PlaceId))
		.where(and(eq(Tables.Communities.Slug, Slug), eq(Tables.Communities.Privacy, "public"), isNull(Tables.Communities.DeletedAt)));
	if (!Community) return null;
	const Events = await Db.select({ Id: Tables.Events.Id, Title: Tables.Events.Title, StartsAt: Tables.Events.StartsAt, Venue: Tables.Events.Venue })
		.from(Tables.Events)
		.where(and(eq(Tables.Events.CommunityId, Community.Id), eq(Tables.Events.Visibility, "public"), isNull(Tables.Events.RemovedAt), isNull(Tables.Events.CancelledAt), sql`${Tables.Events.EndsAt} > now()`))
		.orderBy(Tables.Events.StartsAt)
		.limit(6);
	return { ...Community, Events };
}

export async function ListPublicSlugs() {
	return Db.select({ Slug: Tables.Communities.Slug, CreatedAt: Tables.Communities.CreatedAt }).from(Tables.Communities).where(and(eq(Tables.Communities.Privacy, "public"), isNull(Tables.Communities.DeletedAt))).orderBy(desc(Tables.Communities.CreatedAt)).limit(5000);
}
