import "server-only";

import { and, asc, desc, eq, inArray, isNull, or, sql } from "drizzle-orm";
import { z } from "zod";

import { PostHref, type SaveTarget } from "@/features/feed/types";

import { Db, Tables } from "../db";
import { AppError } from "../errors";
import { FindMembership, ListMyCommunities, NotBlocked } from "../permissions";
import { RateLimit } from "../ratelimit";
import type { Viewer } from "../session";
import { FindPost, HydratePosts, VisiblePosts } from "./posts";

const { SavedItems, Events, Listings, Businesses, Posts } = Tables;
const Target = z.union([z.strictObject({ PostId: z.uuid() }), z.strictObject({ EventId: z.uuid() }), z.strictObject({ ListingId: z.uuid() }), z.strictObject({ BusinessId: z.uuid() })]);

async function RequireTarget(Actor: Viewer, Chosen: SaveTarget) {
	if ("PostId" in Chosen) {
		await FindPost(Actor, Chosen.PostId);
		return;
	}
	if ("BusinessId" in Chosen) {
		const [Row] = await Db.select({ Id: Businesses.Id }).from(Businesses).where(and(eq(Businesses.Id, Chosen.BusinessId), isNull(Businesses.RemovedAt)));
		if (!Row) throw new AppError("Not found.", "not_found");
		return;
	}
	const [Row] = "EventId" in Chosen
		? await Db.select({ CommunityId: Events.CommunityId, IsPublic: sql<boolean>`${Events.Visibility} = 'public'` }).from(Events).where(and(eq(Events.Id, Chosen.EventId), isNull(Events.RemovedAt), NotBlocked(Actor.Id, Events.OrganizerId)))
		: await Db.select({ CommunityId: Listings.CommunityId, IsPublic: sql<boolean>`false` }).from(Listings).where(and(eq(Listings.Id, Chosen.ListingId), isNull(Listings.RemovedAt), isNull(Listings.DeletedAt), NotBlocked(Actor.Id, Listings.SellerId)));
	if (!Row || (!Row.IsPublic && (await FindMembership(Actor.Id, Row.CommunityId))?.Membership.Status !== "active")) throw new AppError("Not found.", "not_found");
}

export async function SetSaved(Actor: Viewer, Raw: SaveTarget, IsOn: boolean) {
	const Chosen = Target.parse(Raw);
	const [Name, Id] = Object.entries(Chosen)[0] as ["PostId", string];
	if (!IsOn) {
		await Db.delete(SavedItems).where(and(eq(SavedItems.UserId, Actor.Id), eq(SavedItems[Name], Id)));
		return;
	}
	await RequireTarget(Actor, Chosen);
	await RateLimit(`save:${Actor.Id}`, 200, 3600);
	await Db.insert(SavedItems).values({ UserId: Actor.Id, ...Chosen }).onConflictDoNothing();
}

export async function FindSavedIds(Actor: Viewer, Kind: "PostId" | "EventId" | "ListingId" | "BusinessId", Ids: string[]) {
	if (Ids.length === 0) return new Set<string>();
	const Rows = await Db.select({ Id: SavedItems[Kind] }).from(SavedItems).where(and(eq(SavedItems.UserId, Actor.Id), inArray(SavedItems[Kind], Ids)));
	return new Set(Rows.map((Row) => Row.Id!));
}

export async function ListLeftBehind(Actor: Viewer) {
	const HasLeft = (CommunityColumn: unknown) => sql`not exists (select 1 from memberships where memberships.community_id = ${CommunityColumn} and memberships.user_id = ${Actor.Id} and memberships.status = 'active')`;
	const [PostRows, CommentRows] = await Promise.all([
		Db.select({ Id: Posts.Id, Title: Posts.Title, Body: sql<string>`left(${Posts.Body}, 200)`, CommunityName: Tables.Communities.Name, At: Posts.PublishAt, EventId: Posts.EventId, ListingId: Posts.ListingId, HelpRequestId: Posts.HelpRequestId, IssueId: Posts.IssueId, LostItemId: Posts.LostItemId })
			.from(Posts).innerJoin(Tables.Communities, eq(Tables.Communities.Id, Posts.CommunityId))
			.where(and(eq(Posts.AuthorId, Actor.Id), eq(Posts.IsOfficial, false), isNull(Posts.DeletedAt), isNull(Posts.RemovedAt), HasLeft(Posts.CommunityId)))
			.orderBy(desc(Posts.PublishAt)).limit(100),
		Db.select({ Id: Tables.Comments.Id, Body: Tables.Comments.Body, CommunityName: Tables.Communities.Name, At: Tables.Comments.CreatedAt })
			.from(Tables.Comments).innerJoin(Posts, eq(Posts.Id, Tables.Comments.PostId)).innerJoin(Tables.Communities, eq(Tables.Communities.Id, Posts.CommunityId))
			.where(and(eq(Tables.Comments.AuthorId, Actor.Id), isNull(Tables.Comments.DeletedAt), isNull(Tables.Comments.RemovedAt), isNull(Posts.DeletedAt), HasLeft(Posts.CommunityId)))
			.orderBy(desc(Tables.Comments.CreatedAt)).limit(100),
	]);
	return { Posts: PostRows.map(({ EventId, ListingId, HelpRequestId, IssueId, LostItemId, ...Row }) => ({ ...Row, Href: PostHref({ Id: Row.Id, EventId, ListingId, HelpRequestId, IssueId, LostItemId }), IsLinked: Boolean(EventId ?? ListingId ?? HelpRequestId ?? IssueId ?? LostItemId) })), Comments: CommentRows };
}

export async function ListSaved(Actor: Viewer) {
	const Ids = (await ListMyCommunities(Actor.Id)).map((Community) => Community.Id);
	const Mine = eq(SavedItems.UserId, Actor.Id);
	const [EventRows, ListingRows, BusinessRows, PostRows, FollowRows] = await Promise.all([
		Db.select({ Id: Events.Id, Title: Events.Title, StartsAt: Events.StartsAt, EndsAt: Events.EndsAt, Venue: Events.Venue, CoverId: Events.CoverId, IsCancelled: sql<boolean>`${Events.CancelledAt} is not null`, IsPast: sql<boolean>`${Events.EndsAt} < now()` })
			.from(SavedItems).innerJoin(Events, eq(Events.Id, SavedItems.EventId))
			.where(and(Mine, isNull(Events.RemovedAt), or(inArray(Events.CommunityId, Ids), eq(Events.Visibility, "public")), NotBlocked(Actor.Id, Events.OrganizerId)))
			.orderBy(sql`${Events.EndsAt} < now()`, asc(Events.StartsAt)).limit(60),
		Db.select({ Id: Listings.Id, Title: Listings.Title, Category: Listings.Category, Type: Listings.Type, PriceCents: Listings.PriceCents, Currency: Listings.Currency, Status: sql<typeof Listings.$inferSelect.Status>`case when ${Listings.Status} = 'available' and ${Listings.ExpiresAt} < now() then 'expired' else ${Listings.Status}::text end`, MediaId: sql<string | null>`(select media_id from listing_media where listing_id = ${Listings.Id} order by position limit 1)` })
			.from(SavedItems).innerJoin(Listings, eq(Listings.Id, SavedItems.ListingId))
			.where(and(Mine, isNull(Listings.RemovedAt), isNull(Listings.DeletedAt), inArray(Listings.CommunityId, Ids), NotBlocked(Actor.Id, Listings.SellerId)))
			.orderBy(desc(SavedItems.CreatedAt)).limit(60),
		Db.select({ Id: Businesses.Id, Slug: Businesses.Slug, Name: Businesses.Name, Category: Businesses.Category, LogoId: Businesses.LogoId, Address: Businesses.Address, ServiceArea: Businesses.ServiceArea, RatingSum: Businesses.RatingSum, RatingCount: Businesses.RatingCount })
			.from(SavedItems).innerJoin(Businesses, eq(Businesses.Id, SavedItems.BusinessId))
			.where(and(Mine, isNull(Businesses.RemovedAt))).orderBy(asc(Businesses.Name)).limit(100),
		Ids.length === 0 ? [] : Db.select({ Id: Posts.Id }).from(SavedItems).innerJoin(Posts, eq(Posts.Id, SavedItems.PostId)).where(and(Mine, inArray(Posts.CommunityId, Ids), VisiblePosts(Actor.Id))).orderBy(desc(SavedItems.CreatedAt)).limit(60),
		Ids.length === 0 ? [] : Db.select({ Id: Posts.Id }).from(Tables.PostFollows).innerJoin(Posts, eq(Posts.Id, Tables.PostFollows.PostId)).where(and(eq(Tables.PostFollows.UserId, Actor.Id), inArray(Posts.CommunityId, Ids), VisiblePosts(Actor.Id), sql`${Posts.AuthorId} is distinct from ${Actor.Id}`)).orderBy(desc(Posts.LastActivityAt)).limit(15),
	]);
	const Views = await HydratePosts(Actor, [...new Set([...PostRows, ...FollowRows].map((Row) => Row.Id))]);
	const Pick = (Rows: { Id: string }[]) => Rows.flatMap((Row) => Views.find((Item) => Item.Id === Row.Id) ?? []);
	return { Events: EventRows, Listings: ListingRows, Businesses: BusinessRows, Posts: Pick(PostRows), Following: Pick(FollowRows.filter((Row) => !PostRows.some((Saved) => Saved.Id === Row.Id))) };
}
