import "server-only";

import { and, asc, count, desc, eq, exists, gt, inArray, isNull, lte, ne, or, sql, type SQL } from "drizzle-orm";
import { z } from "zod";

import { RankPosts, type Reason } from "@/features/feed/ranking";
import type { FeedMode, PostView } from "@/features/feed/types";
import { PostCategories, type PostCategory } from "@/lib/catalog";

import { Db, Tables } from "../db";
import { AppError } from "../errors";
import { ListMyCommunities, NotBlocked, NotMuted } from "../permissions";
import type { Viewer } from "../session";
import { HydratePosts, VisiblePosts } from "./posts";

const { Posts, Events, HelpRequests, Listings } = Tables;
const PageSize = 12;
const PoolSize = 300;

const FeedInput = z.object({
	CommunityId: z.uuid().nullable().default(null),
	Mode: z.enum(["for_you", "latest", "announcements", "following"]).default("for_you"),
	Category: z.enum(Object.keys(PostCategories) as [PostCategory, ...PostCategory[]]).nullable().default(null),
	Cursor: z.string().max(400).nullable().default(null),
});
export type FeedInput = z.input<typeof FeedInput>;
export type FeedPage = { Items: PostView[]; Next: string | null };

const Cursor = z.union([
	z.object({ Anchor: z.iso.datetime(), Score: z.number(), Id: z.uuid() }),
	z.object({ After: z.uuid() }),
	z.object({ Before: z.iso.datetime() }),
]);

function ReadCursor(Raw: string | null) {
	if (!Raw) return null;
	try {
		return Cursor.parse(JSON.parse(Buffer.from(Raw, "base64url").toString("utf8")));
	} catch {
		throw new AppError("Check the form and try again.", "invalid");
	}
}

const WriteCursor = (Value: z.infer<typeof Cursor>) => Buffer.from(JSON.stringify(Value)).toString("base64url");

async function ScopeOf(Actor: Viewer, CommunityId: string | null) {
	const Mine = await ListMyCommunities(Actor.Id);
	if (!CommunityId) return Mine.map((Community) => Community.Id);
	if (!Mine.some((Community) => Community.Id === CommunityId)) throw new AppError("This is only available to members of the community.", "forbidden");
	return [CommunityId];
}

function Relevant(ViewerId: string) {
	return and(
		VisiblePosts(ViewerId),
		or(eq(Posts.IsOfficial, true), eq(Posts.AuthorId, ViewerId), NotMuted(ViewerId, Posts.AuthorId)),
		sql`not exists (select 1 from hidden_posts where hidden_posts.post_id = ${Posts.Id} and hidden_posts.user_id = ${ViewerId})`,
	)!;
}

const NotExpired = sql`(${Posts.ExpiresAt} is null or ${Posts.ExpiresAt} > now())`;

async function PickIds(CommunityIds: string[], Condition: SQL, Column: "publish_at" | "last_activity_at", Limit: number) {
	const Order = (Source: string) => sql.raw(`${Source}.${Column} desc nulls last, ${Source}.id desc`);
	const Rows = await Db.execute<{ id: string }>(sql`
		select picked.id from unnest(${sql.param(CommunityIds)}::uuid[]) as scope(id)
		cross join lateral (select posts.id, posts.${sql.raw(Column)} from posts where posts.community_id = scope.id and ${Condition} order by ${Order("posts")} limit ${Limit}) as picked
		order by ${Order("picked")} limit ${Limit}`);
	return Rows.rows.map((Row) => Row.id);
}

export async function ListHighlights(Actor: Viewer, CommunityId: string | null = null) {
	const Ids = await ScopeOf(Actor, CommunityId);
	if (Ids.length === 0) return [];
	const Rows = await Db.select({ Id: Posts.Id, IsOfficial: Posts.IsOfficial, Priority: Posts.Priority, PinnedAt: Posts.PinnedAt })
		.from(Posts)
		.where(and(
			inArray(Posts.CommunityId, Ids),
			sql`(${Posts.PinnedAt} is not null or ${Posts.Priority} <> 'normal')`,
			Relevant(Actor.Id),
			NotExpired,
			or(
				sql`${Posts.PinnedAt} is not null`,
				and(gt(Posts.PublishAt, sql`now() - interval '14 days'`), sql`not exists (select 1 from announcement_reads where announcement_reads.post_id = ${Posts.Id} and announcement_reads.user_id = ${Actor.Id} and announcement_reads.acknowledged_at is not null)`),
			),
		))
		.orderBy(desc(Posts.Priority), desc(Posts.PublishAt))
		.limit(5);
	const Reasons = new Map<string, Reason[]>(Rows.map((Row) => [Row.Id, [...(Row.Priority === "urgent" ? [{ Key: "urgent" as const, Points: 3 }] : []), ...(Row.PinnedAt ? [{ Key: "pinned" as const, Points: 2 }] : []), ...(Row.IsOfficial ? [{ Key: "official" as const, Points: 1 }] : [])]]));
	return HydratePosts(Actor, Rows.map((Row) => Row.Id), Reasons);
}

export async function ListFeed(Actor: Viewer, Raw: FeedInput, SkipIds: string[] = []): Promise<FeedPage> {
	const Input = FeedInput.parse(Raw);
	const Ids = await ScopeOf(Actor, Input.CommunityId);
	if (Ids.length === 0) return { Items: [], Next: null };
	const At = ReadCursor(Input.Cursor);
	const Skipped = z.array(z.uuid()).max(10).parse(SkipIds);
	const Base = and(Relevant(Actor.Id), Input.Category ? eq(Posts.Category, Input.Category) : undefined, Skipped.length > 0 ? sql`${Posts.Id} not in ${Skipped}` : undefined)!;
	if (Input.Mode === "for_you" && !(At && ("After" in At || "Before" in At))) return ListForYou(Actor, Ids, Base, At && "Anchor" in At ? At : null);
	const Column = Input.Mode === "following" ? "last_activity_at" : "publish_at";
	const Source = Column === "publish_at" ? Posts.PublishAt : Posts.LastActivityAt;
	const Condition = and(
		Base,
		At && "After" in At ? sql`(${Source}, ${Posts.Id}) < (select cursor.${sql.raw(Column)}, cursor.id from posts as cursor where cursor.id = ${At.After})` : undefined,
		At && "Before" in At ? sql`${Source} < ${At.Before}` : undefined,
		Input.Mode === "announcements" ? eq(Posts.IsOfficial, true) : Input.Mode === "following" ? sql`${Posts.Id} in (select post_id from post_follows where user_id = ${Actor.Id} union select written.id from user_follows join posts as written on written.author_id = user_follows.followed_id where user_follows.follower_id = ${Actor.Id})` : NotExpired,
	)!;
	const Found = await PickIds(Ids, Condition, Column, PageSize + 1);
	const Page = Found.slice(0, PageSize);
	const Items = await HydratePosts(Actor, Page);
	for (const Item of Items) Item.Reasons = Input.Mode === "announcements" ? [{ Key: "official", Points: 1 }] : Input.Mode === "following" ? [{ Key: Item.FollowsAuthor && !Item.IsFollowing ? "author" : "discussion", Points: 1 }] : [{ Key: "newest", Points: 1 }];
	return { Items, Next: Found.length > PageSize ? WriteCursor({ After: Page[PageSize - 1]! }) : null };
}

async function ListForYou(Actor: Viewer, CommunityIds: string[], Base: SQL, At: { Anchor: string; Score: number; Id: string } | null): Promise<FeedPage> {
	const Now = At ? new Date(At.Anchor) : new Date();
	const Pool = await PickIds(CommunityIds, and(Base, NotExpired, lte(Posts.PublishAt, Now))!, "publish_at", PoolSize);
	if (Pool.length === 0) return { Items: [], Next: null };
	const Rows = await Db.select({
		Id: Posts.Id,
		PublishAt: Posts.PublishAt,
		LastActivityAt: Posts.LastActivityAt,
		AuthorId: Posts.AuthorId,
		Category: Posts.Category,
		CommentCount: Posts.CommentCount,
		ReactionCount: Posts.ReactionCount,
		CommunityKind: sql<string>`${Tables.Communities.Kind}`,
		CommunityTopic: Tables.Communities.Topic,
		EventStartsAt: Events.StartsAt,
		HelpStatus: HelpRequests.Status,
		IsSettled: sql<boolean>`coalesce(${Listings.Status} in ('sold', 'given_away', 'expired') or ${Listings.ExpiresAt} < now(), false) or coalesce(${HelpRequests.Status} in ('completed', 'cancelled'), false) or ${Events.CancelledAt} is not null or ${Tables.LostItems.ResolvedAt} is not null or coalesce(${Tables.Issues.Status} in ('resolved', 'declined'), false)`,
		FollowsAuthor: sql<boolean>`exists (select 1 from user_follows where follower_id = ${Actor.Id} and followed_id = ${Posts.AuthorId})`,
		FollowsPost: sql<boolean>`exists (select 1 from post_follows where user_id = ${Actor.Id} and post_id = ${Posts.Id})`,
	})
		.from(Posts)
		.innerJoin(Tables.Communities, eq(Tables.Communities.Id, Posts.CommunityId))
		.leftJoin(Events, eq(Events.Id, Posts.EventId))
		.leftJoin(HelpRequests, eq(HelpRequests.Id, Posts.HelpRequestId))
		.leftJoin(Listings, eq(Listings.Id, Posts.ListingId))
		.leftJoin(Tables.Issues, eq(Tables.Issues.Id, Posts.IssueId))
		.leftJoin(Tables.LostItems, eq(Tables.LostItems.Id, Posts.LostItemId))
		.where(inArray(Posts.Id, Pool));
	const Ranked = RankPosts(Rows.map((Row) => ({ ...Row, IsOpenHelp: Row.HelpStatus === "open" || Row.HelpStatus === "responses" })), Actor, Now);
	const Rest = At ? Ranked.filter((Item) => Item.Score < At.Score || (Item.Score === At.Score && Item.Id < At.Id)) : Ranked;
	const Page = Rest.slice(0, PageSize);
	const Last = Page.at(-1);
	const Items = await HydratePosts(Actor, Page.map((Item) => Item.Id), new Map(Page.map((Item) => [Item.Id, Item.Reasons])));
	if (Rest.length > PageSize) return { Items, Next: WriteCursor({ Anchor: Now.toISOString(), Score: Last!.Score, Id: Last!.Id }) };
	const Oldest = Rows.reduce((Earliest, Row) => (Row.PublishAt < Earliest ? Row.PublishAt : Earliest), Now);
	return { Items, Next: Pool.length === PoolSize ? WriteCursor({ Before: Oldest.toISOString() }) : null };
}

export async function LoadAround(Actor: Viewer, CommunityId: string | null = null) {
	const Ids = await ScopeOf(Actor, CommunityId);
	if (Ids.length === 0) return { Events: [], Help: [], Listings: [], WeekEvents: 0, OpenHelp: 0 };
	const Coming = and(inArray(Events.CommunityId, Ids), isNull(Events.RemovedAt), isNull(Events.CancelledAt), gt(Events.EndsAt, sql`now()`), NotBlocked(Actor.Id, Events.OrganizerId));
	const Open = and(inArray(HelpRequests.CommunityId, Ids), inArray(HelpRequests.Status, ["open", "responses"]), isNull(HelpRequests.RemovedAt), isNull(HelpRequests.DeletedAt), eq(HelpRequests.Direction, "request"), NotBlocked(Actor.Id, HelpRequests.AuthorId), NotMuted(Actor.Id, HelpRequests.AuthorId));
	const [Upcoming, [Week], Help, [Waiting], Fresh] = await Promise.all([
		Db.select({ Id: Events.Id, Title: Events.Title, StartsAt: Events.StartsAt, EndsAt: Events.EndsAt, Venue: Events.Venue, MyStatus: Tables.EventAttendees.Status }).from(Events).leftJoin(Tables.EventAttendees, and(eq(Tables.EventAttendees.EventId, Events.Id), eq(Tables.EventAttendees.UserId, Actor.Id))).where(Coming).orderBy(asc(Events.StartsAt)).limit(4),
		Db.select({ Total: count() }).from(Events).where(and(Coming, lte(Events.StartsAt, sql`now() + interval '7 days'`))),
		Db.select({ Id: HelpRequests.Id, Title: HelpRequests.Title, Timing: HelpRequests.Timing, Category: HelpRequests.Category, Name: Tables.user.name, CreatedAt: HelpRequests.CreatedAt }).from(HelpRequests).innerJoin(Tables.user, eq(Tables.user.id, HelpRequests.AuthorId)).where(and(Open, ne(HelpRequests.AuthorId, Actor.Id))).orderBy(desc(HelpRequests.CreatedAt)).limit(3),
		Db.select({ Total: count() }).from(HelpRequests).where(and(Open, ne(HelpRequests.AuthorId, Actor.Id))),
		Db.select({ Id: Listings.Id, Title: Listings.Title, Type: Listings.Type, PriceCents: Listings.PriceCents, Currency: Listings.Currency, MediaId: sql<string | null>`(select media_id from listing_media where listing_id = ${Listings.Id} order by position limit 1)` }).from(Listings).where(and(inArray(Listings.CommunityId, Ids), eq(Listings.Status, "available"), isNull(Listings.RemovedAt), isNull(Listings.DeletedAt), gt(Listings.ExpiresAt, sql`now()`), ne(Listings.SellerId, Actor.Id), NotBlocked(Actor.Id, Listings.SellerId), NotMuted(Actor.Id, Listings.SellerId))).orderBy(desc(Listings.CreatedAt)).limit(4),
	]);
	return { Events: Upcoming, Help, Listings: Fresh, WeekEvents: Week!.Total, OpenHelp: Waiting!.Total };
}

export async function LoadArrival(Actor: Viewer, CommunityId: string | null) {
	const Ids = await ScopeOf(Actor, CommunityId);
	if (Ids.length === 0) return null;
	const [Row] = await Db.select({ Name: Tables.Communities.Name, Slug: Tables.Communities.Slug, WelcomeMessage: Tables.Communities.WelcomeMessage })
		.from(Tables.Memberships)
		.innerJoin(Tables.Communities, eq(Tables.Communities.Id, Tables.Memberships.CommunityId))
		.where(and(eq(Tables.Memberships.UserId, Actor.Id), inArray(Tables.Memberships.CommunityId, Ids), eq(Tables.Memberships.Status, "active"), eq(Tables.Memberships.Role, "member"), gt(Tables.Memberships.CreatedAt, sql`now() - interval '7 days'`), sql`not ${exists(Db.select({ One: sql`1` }).from(Posts).where(and(eq(Posts.CommunityId, Tables.Memberships.CommunityId), eq(Posts.AuthorId, Actor.Id))))}`))
		.orderBy(desc(Tables.Memberships.CreatedAt))
		.limit(1);
	return Row ?? null;
}
