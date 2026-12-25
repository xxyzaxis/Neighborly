import "server-only";

import { and, count, desc, eq, gt, inArray, isNull, lte, notInArray, or, sql } from "drizzle-orm";
import { z } from "zod";

import { Interests } from "@/lib/catalog";

import { Db, Tables } from "../db";
import { AppError } from "../errors";
import { AttachMedia, DeleteMediaFiles } from "../media";
import { IsBlockedBetween } from "../permissions";
import { RateLimit } from "../ratelimit";
import type { Viewer } from "../session";

export const PersonName = z.string().trim().min(2, "Enter your name.").max(60, "Use 60 characters or fewer.").refine((Value) => !/[<>\p{C}]|https?:|www\./u.test(Value), "Enter your name.");

const ProfileInput = z.object({
	Name: PersonName,
	Bio: z.string().trim().max(400, "Use 400 characters or fewer."),
	Interests: z.array(z.enum(Object.keys(Interests) as [keyof typeof Interests])).max(8),
	PhotoId: z.uuid().nullable().optional(),
});

const PrivacyInput = z.object({
	ShowCommunities: z.boolean(),
	ShowPosts: z.boolean(),
	ShowListings: z.boolean(),
	ShowReadStatus: z.boolean(),
	AnalyticsConsent: z.boolean(),
	AllowMessages: z.enum(["everyone", "neighbors", "nobody"]),
}).partial();

export async function UpdateProfile(Actor: Viewer, Input: Partial<z.input<typeof ProfileInput>>) {
	const Values = ProfileInput.partial().parse(Input);
	await RateLimit(`profile:${Actor.Id}`, 60, 3600);
	const Previous = Actor.Image && !Actor.Image.includes("/") ? Actor.Image : null;
	const IsPhotoChanged = Values.PhotoId !== undefined && Values.PhotoId !== Previous;
	await Db.transaction(async (Connection) => {
		if (IsPhotoChanged && Values.PhotoId) await AttachMedia(Actor, [Values.PhotoId], "community", null, Connection);
		if (Values.Name !== undefined || IsPhotoChanged) await Connection.update(Tables.user).set({ ...(Values.Name === undefined ? {} : { name: Values.Name }), ...(IsPhotoChanged ? { image: Values.PhotoId } : {}), updatedAt: new Date() }).where(eq(Tables.user.id, Actor.Id));
		const Profile = { ...(Values.Bio === undefined ? {} : { Bio: Values.Bio }), ...(Values.Interests === undefined ? {} : { Interests: [...new Set(Values.Interests)] }) };
		if (Object.keys(Profile).length > 0) await Connection.update(Tables.Profiles).set(Profile).where(eq(Tables.Profiles.UserId, Actor.Id));
	});
	if (!IsPhotoChanged || !Previous) return;
	const Removed = await Db.delete(Tables.Media).where(and(eq(Tables.Media.Id, Previous), eq(Tables.Media.OwnerId, Actor.Id))).returning({ Key: Tables.Media.Key });
	await DeleteMediaFiles(Removed.map((Row) => Row.Key));
}

export async function GetPrivacy(Actor: Viewer) {
	const [Row] = await Db.select({
		ShowCommunities: Tables.Profiles.ShowCommunities,
		ShowPosts: Tables.Profiles.ShowPosts,
		ShowListings: Tables.Profiles.ShowListings,
		ShowReadStatus: Tables.Profiles.ShowReadStatus,
		AnalyticsConsent: Tables.Profiles.AnalyticsConsent,
		AllowMessages: Tables.Profiles.AllowMessages,
	}).from(Tables.Profiles).where(eq(Tables.Profiles.UserId, Actor.Id));
	return Row!;
}

export async function UpdatePrivacy(Actor: Viewer, Input: z.input<typeof PrivacyInput>) {
	const Values = PrivacyInput.parse(Input);
	if (Object.keys(Values).length === 0) return;
	await RateLimit(`profile:${Actor.Id}`, 60, 3600);
	await Db.update(Tables.Profiles).set(Values).where(eq(Tables.Profiles.UserId, Actor.Id));
	if (Values.AnalyticsConsent === false) await Db.update(Tables.AnalyticsEvents).set({ UserId: null }).where(eq(Tables.AnalyticsEvents.UserId, Actor.Id));
}

export async function ListSharedCommunities(FirstId: string, SecondId: string) {
	const Mine = Db.select({ Id: Tables.Memberships.CommunityId }).from(Tables.Memberships).where(and(eq(Tables.Memberships.UserId, FirstId), eq(Tables.Memberships.Status, "active")));
	return Db.select({
		Id: Tables.Communities.Id,
		Slug: Tables.Communities.Slug,
		Name: Tables.Communities.Name,
		Kind: Tables.Communities.Kind,
		LogoId: Tables.Communities.LogoId,
		Role: Tables.Memberships.Role,
		IsVerified: sql<boolean>`${Tables.Memberships.VerifiedAt} is not null`,
	})
		.from(Tables.Memberships)
		.innerJoin(Tables.Communities, eq(Tables.Communities.Id, Tables.Memberships.CommunityId))
		.where(and(eq(Tables.Memberships.UserId, SecondId), eq(Tables.Memberships.Status, "active"), inArray(Tables.Memberships.CommunityId, Mine), isNull(Tables.Communities.DeletedAt)))
		.orderBy(sql`array_position(array['building','neighborhood','municipality','group']::community_kind[], ${Tables.Communities.Kind})`, Tables.Communities.Name);
}

export async function GetProfile(Actor: Viewer, PersonId: string) {
	const [Person] = await Db.select({
		Id: Tables.user.id,
		Name: Tables.user.name,
		Image: Tables.user.image,
		Bio: Tables.Profiles.Bio,
		Interests: Tables.Profiles.Interests,
		ShowCommunities: Tables.Profiles.ShowCommunities,
		ShowPosts: Tables.Profiles.ShowPosts,
		ShowListings: Tables.Profiles.ShowListings,
		AllowMessages: Tables.Profiles.AllowMessages,
		CreatedAt: Tables.Profiles.CreatedAt,
	}).from(Tables.user).innerJoin(Tables.Profiles, eq(Tables.Profiles.UserId, Tables.user.id)).where(eq(Tables.user.id, PersonId));
	if (!Person) throw new AppError("Not found.", "not_found");
	const IsSelf = Person.Id === Actor.Id;
	const [Blocks, Mutes, Follows, Shared] = await Promise.all([
		Db.select().from(Tables.Blocks).where(or(and(eq(Tables.Blocks.BlockerId, Actor.Id), eq(Tables.Blocks.BlockedId, PersonId)), and(eq(Tables.Blocks.BlockerId, PersonId), eq(Tables.Blocks.BlockedId, Actor.Id)))),
		Db.select().from(Tables.Mutes).where(and(eq(Tables.Mutes.MuterId, Actor.Id), eq(Tables.Mutes.MutedId, PersonId))),
		Db.select().from(Tables.UserFollows).where(and(eq(Tables.UserFollows.FollowerId, Actor.Id), eq(Tables.UserFollows.FollowedId, PersonId))),
		ListSharedCommunities(Actor.Id, PersonId),
	]);
	if (Blocks.some((Row) => Row.BlockerId === PersonId)) throw new AppError("Not found.", "not_found");
	const IsBlocked = Blocks.some((Row) => Row.BlockerId === Actor.Id);
	const ConversationId = IsSelf ? null : await FindConversation(Actor, PersonId);
	const CanMessage = !IsSelf && !IsBlocked && Person.AllowMessages !== "nobody";
	const Base = { Id: Person.Id, Name: Person.Name, Image: Person.Image, IsSelf, IsBlocked, CanMessage, ConversationId, IsRequest: Shared.length === 0 && Person.AllowMessages !== "everyone", IsMuted: Mutes.length > 0, IsFollowing: Follows.length > 0 };
	if (IsBlocked || (!IsSelf && Shared.length === 0)) return { ...Base, Image: null, IsMinimal: true as const };
	const SharedIds = Shared.map((Row) => Row.Id);
	const [Posts, Listings, Others] = await Promise.all([
		IsSelf || Person.ShowPosts ? ListPersonPosts(PersonId, IsSelf ? null : SharedIds, null) : null,
		IsSelf || Person.ShowListings ? ListPersonListings(PersonId, IsSelf ? null : SharedIds) : null,
		IsSelf || !Person.ShowCommunities
			? []
			: Db.select({ Id: Tables.Communities.Id, Slug: Tables.Communities.Slug, Name: Tables.Communities.Name, Kind: Tables.Communities.Kind, LogoId: Tables.Communities.LogoId })
				.from(Tables.Memberships)
				.innerJoin(Tables.Communities, eq(Tables.Communities.Id, Tables.Memberships.CommunityId))
				.where(and(eq(Tables.Memberships.UserId, PersonId), eq(Tables.Memberships.Status, "active"), eq(Tables.Communities.Privacy, "public"), isNull(Tables.Communities.DeletedAt), notInArray(Tables.Communities.Id, SharedIds)))
				.orderBy(Tables.Communities.Name)
				.limit(20),
	]);
	return {
		...Base,
		IsMinimal: false as const,
		Bio: Person.Bio,
		Interests: Person.Interests,
		JoinedAt: Person.CreatedAt,
		Shared,
		Others,
		Posts,
		Listings,
		Hidden: IsSelf ? { Communities: !Person.ShowCommunities, Posts: !Person.ShowPosts, Listings: !Person.ShowListings } : null,
	};
}

async function FindConversation(Actor: Viewer, PersonId: string) {
	const Found = await Db.execute<{ id: string }>(sql`
		select c.id from conversations c join conversation_members m on m.conversation_id = c.id and m.user_id = ${Actor.Id} join conversation_members o on o.conversation_id = c.id and o.user_id = ${PersonId}
		where (m.state <> 'declined' or exists (select 1 from blocks b where b.blocker_id = ${Actor.Id} and b.blocked_id = ${PersonId})) and exists (select 1 from messages x where x.conversation_id = c.id and (not x.is_withheld or x.sender_id = ${Actor.Id}) and x.created_at > coalesce(m.cleared_at, '-infinity')) order by c.last_message_at desc limit 1`);
	return Found.rows[0]?.id ?? null;
}

export async function ListPersonPosts(PersonId: string, CommunityIds: string[] | null, Before: Date | null) {
	if (CommunityIds?.length === 0) return { Rows: [], HasMore: false };
	const Rows = await Db.select({
		Id: Tables.Posts.Id,
		Category: Tables.Posts.Category,
		Title: Tables.Posts.Title,
		Body: sql<string>`left(${Tables.Posts.Body}, 280)`,
		CommunityName: Tables.Communities.Name,
		CommentCount: Tables.Posts.CommentCount,
		PublishAt: Tables.Posts.PublishAt,
	})
		.from(Tables.Posts)
		.innerJoin(Tables.Communities, eq(Tables.Communities.Id, Tables.Posts.CommunityId))
		.where(and(eq(Tables.Posts.AuthorId, PersonId), CommunityIds ? and(inArray(Tables.Posts.CommunityId, CommunityIds), eq(Tables.Posts.Entrance, "")) : undefined, isNull(Tables.Posts.RemovedAt), isNull(Tables.Posts.DeletedAt), isNull(Tables.Posts.ListingId), lte(Tables.Posts.PublishAt, sql`now()`), Before ? lte(Tables.Posts.PublishAt, Before) : undefined))
		.orderBy(desc(Tables.Posts.PublishAt), desc(Tables.Posts.Id))
		.limit(11);
	return { Rows: Rows.slice(0, 10), HasMore: Rows.length > 10 };
}

export async function ListMorePosts(Actor: Viewer, PersonId: string, Before: Date) {
	const [Person] = await Db.select({ ShowPosts: Tables.Profiles.ShowPosts }).from(Tables.Profiles).where(eq(Tables.Profiles.UserId, PersonId));
	if (!Person || (Actor.Id !== PersonId && (!Person.ShowPosts || (await IsBlockedBetween(Actor.Id, PersonId))))) throw new AppError("Not found.", "not_found");
	const CommunityIds = Actor.Id === PersonId ? null : (await ListSharedCommunities(Actor.Id, PersonId)).map((Row) => Row.Id);
	return ListPersonPosts(PersonId, CommunityIds, new Date(Before.getTime() - 1));
}

async function ListPersonListings(PersonId: string, CommunityIds: string[] | null) {
	if (CommunityIds?.length === 0) return [];
	return Db.select({
		Id: Tables.Listings.Id,
		Title: Tables.Listings.Title,
		Type: Tables.Listings.Type,
		Status: Tables.Listings.Status,
		PriceCents: Tables.Listings.PriceCents,
		PriceNote: Tables.Listings.PriceNote,
		Currency: Tables.Listings.Currency,
		MediaId: sql<string | null>`(select media_id from listing_media where listing_id = ${Tables.Listings.Id} order by position limit 1)`,
	})
		.from(Tables.Listings)
		.where(and(eq(Tables.Listings.SellerId, PersonId), CommunityIds ? inArray(Tables.Listings.CommunityId, CommunityIds) : undefined, inArray(Tables.Listings.Status, ["available", "reserved"]), gt(Tables.Listings.ExpiresAt, sql`now()`), isNull(Tables.Listings.RemovedAt), isNull(Tables.Listings.DeletedAt)))
		.orderBy(desc(Tables.Listings.CreatedAt))
		.limit(12);
}

async function RequireNeighbor(Actor: Viewer, PersonId: string) {
	if (Actor.Id === PersonId) throw new AppError("You cannot do that to yourself.");
	await RateLimit(`relation:${Actor.Id}`, 60, 3600);
	const [Person] = await Db.select({ Id: Tables.user.id }).from(Tables.user).where(eq(Tables.user.id, PersonId));
	if (!Person) throw new AppError("Not found.", "not_found");
}

export async function SetFollow(Actor: Viewer, PersonId: string, IsOn: boolean) {
	await RequireNeighbor(Actor, PersonId);
	if (!IsOn) {
		await Db.delete(Tables.UserFollows).where(and(eq(Tables.UserFollows.FollowerId, Actor.Id), eq(Tables.UserFollows.FollowedId, PersonId)));
		return;
	}
	const Shared = await ListSharedCommunities(Actor.Id, PersonId);
	if (Shared.length === 0 || (await IsBlockedBetween(Actor.Id, PersonId))) throw new AppError("You can follow people who share a community with you.", "forbidden");
	await Db.insert(Tables.UserFollows).values({ FollowerId: Actor.Id, FollowedId: PersonId }).onConflictDoNothing();
}

export async function SetMute(Actor: Viewer, PersonId: string, IsOn: boolean) {
	await RequireNeighbor(Actor, PersonId);
	if (IsOn) await Db.insert(Tables.Mutes).values({ MuterId: Actor.Id, MutedId: PersonId }).onConflictDoNothing();
	else await Db.delete(Tables.Mutes).where(and(eq(Tables.Mutes.MuterId, Actor.Id), eq(Tables.Mutes.MutedId, PersonId)));
}

export async function SetBlock(Actor: Viewer, PersonId: string, IsOn: boolean) {
	await RequireNeighbor(Actor, PersonId);
	if (!IsOn) {
		await Db.delete(Tables.Blocks).where(and(eq(Tables.Blocks.BlockerId, Actor.Id), eq(Tables.Blocks.BlockedId, PersonId)));
		return;
	}
	await Db.transaction(async (Connection) => {
		await Connection.insert(Tables.Blocks).values({ BlockerId: Actor.Id, BlockedId: PersonId }).onConflictDoNothing();
		await Connection.delete(Tables.UserFollows).where(or(and(eq(Tables.UserFollows.FollowerId, Actor.Id), eq(Tables.UserFollows.FollowedId, PersonId)), and(eq(Tables.UserFollows.FollowerId, PersonId), eq(Tables.UserFollows.FollowedId, Actor.Id))));
		await Connection.delete(Tables.Notifications).where(and(eq(Tables.Notifications.UserId, Actor.Id), eq(Tables.Notifications.ActorId, PersonId)));
	});
}

export async function ListIgnored(Actor: Viewer) {
	const [Blocked, Muted] = await Promise.all([
		Db.select({ Id: Tables.user.id, Name: Tables.user.name, Image: Tables.user.image, CreatedAt: Tables.Blocks.CreatedAt }).from(Tables.Blocks).innerJoin(Tables.user, eq(Tables.user.id, Tables.Blocks.BlockedId)).where(eq(Tables.Blocks.BlockerId, Actor.Id)).orderBy(desc(Tables.Blocks.CreatedAt)).limit(100),
		Db.select({ Id: Tables.user.id, Name: Tables.user.name, Image: Tables.user.image, CreatedAt: Tables.Mutes.CreatedAt }).from(Tables.Mutes).innerJoin(Tables.user, eq(Tables.user.id, Tables.Mutes.MutedId)).where(eq(Tables.Mutes.MuterId, Actor.Id)).orderBy(desc(Tables.Mutes.CreatedAt)).limit(500),
	]);
	return { Blocked: await Promise.all(Blocked.map(async (Row) => ({ ...Row, ConversationId: await FindConversation(Actor, Row.Id) }))), Muted: Muted.map((Row) => ({ ...Row, ConversationId: null })) };
}

export async function CountIgnored(Actor: Viewer) {
	const [Blocked, Muted] = await Promise.all([
		Db.select({ Total: count() }).from(Tables.Blocks).where(eq(Tables.Blocks.BlockerId, Actor.Id)),
		Db.select({ Total: count() }).from(Tables.Mutes).where(eq(Tables.Mutes.MuterId, Actor.Id)),
	]);
	return Blocked[0]!.Total + Muted[0]!.Total;
}
