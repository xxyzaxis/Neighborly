import "server-only";

import { and, asc, count, desc, eq, inArray, isNull, lte, ne, or, sql } from "drizzle-orm";
import { z } from "zod";

import type { Reason } from "@/features/feed/ranking";
import { DetectLanguage, Fold, MentionCandidates, ReactionKinds, type ReactionKind } from "@/features/feed/text";
import { PostHref, type Attachment, type Mention, type PostView, type SharedPost } from "@/features/feed/types";
import { PostCategories, type PostCategory } from "@/lib/catalog";

import { Audit, Track } from "../audit";
import { Db, Tables, type Executor } from "../db";
import { Env } from "../env";
import { AppError } from "../errors";
import { AttachMedia } from "../media";
import { ListMemberIds, Notify } from "../notify";
import { FindMembership, HasRole, IsBlockedBetween, ListMyCommunities, NotBlocked, RequireMember, RequireWriter } from "../permissions";
import { RequireEntitlement } from "../plans";
import { RateLimit } from "../ratelimit";
import type { Viewer } from "../session";
import { CreatePollRows, LoadPolls, PollInput } from "./polls";

const { Posts } = Tables;
const IsId = (Value: string) => z.uuid().safeParse(Value).success;

export function VisiblePosts(ViewerId: string) {
	return and(isNull(Posts.RemovedAt), isNull(Posts.DeletedAt), lte(Posts.PublishAt, sql`now()`), or(eq(Posts.IsOfficial, true), NotBlocked(ViewerId, Posts.AuthorId)))!;
}

export async function FindPost(Actor: Viewer, PostId: string) {
	const [Post] = IsId(PostId) ? await Db.select().from(Posts).where(eq(Posts.Id, PostId)) : [];
	const Found = Post && (await FindMembership(Actor.Id, Post.CommunityId));
	if (!Post || !Found || Found.Membership.Status !== "active" || Post.RemovedAt || Post.DeletedAt) throw new AppError("Not found.", "not_found");
	const IsStaff = HasRole(Found.Membership.Role, "moderator");
	const IsMine = Post.AuthorId === Actor.Id;
	if (Post.PublishAt > new Date() && !IsMine && !IsStaff) throw new AppError("Not found.", "not_found");
	if (!Post.IsOfficial && !IsMine && Post.AuthorId && (await IsBlockedBetween(Actor.Id, Post.AuthorId))) throw new AppError("Not found.", "not_found");
	return { Post, Community: Found.Community, Membership: Found.Membership, IsStaff, IsMine };
}

function RequireStandalone(Post: typeof Posts.$inferSelect) {
	if (Post.EventId) throw new AppError("This belongs to an event. Change or cancel it on the event page, so everyone who is going is told.", "conflict");
	if (Post.ListingId) throw new AppError("This belongs to a listing. Edit or remove it on the listing page.", "conflict");
	if (Post.HelpRequestId) throw new AppError("This belongs to a help request. Edit or cancel it on its page.", "conflict");
	if (Post.IssueId) throw new AppError("This belongs to a reported issue. Update or withdraw it on the issue page.", "conflict");
	if (Post.LostItemId) throw new AppError("This belongs to a lost and found notice. Edit or remove it on its page.", "conflict");
}

async function FindStaffPost(Actor: Viewer, PostId: string) {
	const Found = await FindPost(Actor, PostId);
	await RequireWriter(Actor, Found.Post.CommunityId, "moderator");
	return Found;
}

export async function ResolveMentions(CommunityId: string, Texts: string[], Connection: Executor = Db): Promise<Mention[]> {
	const Candidates = Texts.flatMap(MentionCandidates);
	if (Candidates.length === 0) return [];
	const Wanted = [...new Set(Candidates.flat().map(Fold))];
	const Rows = await Connection.select({ Id: Tables.user.id, Name: Tables.user.name })
		.from(Tables.Memberships)
		.innerJoin(Tables.user, eq(Tables.user.id, Tables.Memberships.UserId))
		.where(and(eq(Tables.Memberships.CommunityId, CommunityId), eq(Tables.Memberships.Status, "active"), or(inArray(sql`fold(${Tables.user.name})`, Wanted), inArray(sql`split_part(fold(${Tables.user.name}), ' ', 1)`, Wanted))))
		.limit(200);
	const Known = new Map<string, Mention>();
	for (const Options of Candidates) {
		for (const Option of Options) {
			const Plain = Fold(Option);
			const Full = Rows.filter((Row) => Fold(Row.Name) === Plain);
			const Matches = Full.length > 0 ? Full : Option.includes(" ") ? [] : Rows.filter((Row) => Fold(Row.Name).split(" ")[0] === Plain);
			if (Matches.length !== 1) continue;
			Known.set(Option, { Id: Matches[0]!.Id, Name: Option });
			break;
		}
	}
	return [...Known.values()];
}

export async function HydratePosts(Actor: Viewer, Ids: string[], Reasons: Map<string, Reason[]> = new Map()): Promise<PostView[]> {
	if (Ids.length === 0) return [];
	const [Rows, Mine] = await Promise.all([
		Db.select({ Post: Posts, Community: { Id: Tables.Communities.Id, Name: Tables.Communities.Name, Slug: Tables.Communities.Slug, Kind: Tables.Communities.Kind, Privacy: Tables.Communities.Privacy }, Author: { Id: Tables.user.id, Name: Tables.user.name, Image: Tables.user.image } })
			.from(Posts)
			.innerJoin(Tables.Communities, eq(Tables.Communities.Id, Posts.CommunityId))
			.leftJoin(Tables.user, eq(Tables.user.id, Posts.AuthorId))
			.where(inArray(Posts.Id, Ids)),
		ListMyCommunities(Actor.Id),
	]);
	const Allowed = Rows.filter((Row) => Mine.some((Community) => Community.Id === Row.Post.CommunityId));
	const Pick = (Name: "EventId" | "ListingId" | "HelpRequestId" | "PollId" | "IssueId" | "LostItemId" | "SharedPostId") => Allowed.flatMap((Row) => (Row.Post[Name] ? [Row.Post[Name]] : []));
	const AuthorIds = Allowed.flatMap((Row) => (Row.Post.AuthorId ? [Row.Post.AuthorId] : []));
	const [Media, Counts, Own, Saved, Followed, FollowedPeople, Reads, Linked, Shared, Mentions] = await Promise.all([
		Db.select({ PostId: Tables.PostMedia.PostId, Id: Tables.Media.Id, Alt: Tables.Media.Alt, Width: Tables.Media.Width, Height: Tables.Media.Height }).from(Tables.PostMedia).innerJoin(Tables.Media, eq(Tables.Media.Id, Tables.PostMedia.MediaId)).where(inArray(Tables.PostMedia.PostId, Ids)).orderBy(asc(Tables.PostMedia.Position)),
		Db.select({ PostId: Tables.Reactions.PostId, Kind: Tables.Reactions.Kind, Total: count() }).from(Tables.Reactions).where(inArray(Tables.Reactions.PostId, Ids)).groupBy(Tables.Reactions.PostId, Tables.Reactions.Kind),
		Db.select().from(Tables.Reactions).where(and(inArray(Tables.Reactions.PostId, Ids), eq(Tables.Reactions.UserId, Actor.Id))),
		Db.select().from(Tables.SavedItems).where(and(eq(Tables.SavedItems.UserId, Actor.Id), or(inArray(Tables.SavedItems.PostId, Ids), inArray(Tables.SavedItems.EventId, Pick("EventId")), inArray(Tables.SavedItems.ListingId, Pick("ListingId"))))),
		Db.select().from(Tables.PostFollows).where(and(eq(Tables.PostFollows.UserId, Actor.Id), inArray(Tables.PostFollows.PostId, Ids))),
		Db.select().from(Tables.UserFollows).where(and(eq(Tables.UserFollows.FollowerId, Actor.Id), inArray(Tables.UserFollows.FollowedId, AuthorIds))),
		Db.select().from(Tables.AnnouncementReads).where(and(eq(Tables.AnnouncementReads.UserId, Actor.Id), inArray(Tables.AnnouncementReads.PostId, Ids))),
		LoadAttachments(Actor, Pick),
		LoadShared(Actor, Pick("SharedPostId"), Mine.map((Community) => Community.Id)),
		Promise.all([...new Set(Allowed.map((Row) => Row.Post.CommunityId))].map(async (CommunityId) => [CommunityId, await ResolveMentions(CommunityId, Allowed.filter((Row) => Row.Post.CommunityId === CommunityId).map((Row) => Row.Post.Body))] as const)).then((Pairs) => new Map(Pairs)),
	]);
	const Now = new Date();
	const Views = Allowed.map(({ Post, Community, Author }): PostView => {
		const IsMine = Post.AuthorId === Actor.Id;
		const CanModerate = HasRole(Mine.find((Item) => Item.Id === Post.CommunityId)!.Role, "moderator");
		const LinkedId = Post.EventId ?? Post.ListingId ?? Post.HelpRequestId ?? Post.IssueId ?? Post.LostItemId;
		const Folded = Post.Body.includes("@") ? Fold(Post.Body) : "";
		return {
			Id: Post.Id,
			Community: { Id: Community.Id, Name: Community.Name, Slug: Community.Slug, Kind: Community.Kind, IsPublic: Community.Privacy === "public" },
			Author,
			Category: Post.Category,
			Title: Post.Title,
			Body: Post.Body,
			Language: Post.Language === "sk" ? "sk" : "en",
			Area: Post.Area,
			CommentsEnabled: Post.CommentsEnabled,
			IsOfficial: Post.IsOfficial,
			Priority: Post.Priority,
			PublishAt: Post.PublishAt,
			IsScheduled: Post.PublishAt > Now,
			ExpiresAt: Post.ExpiresAt,
			IsExpired: Post.ExpiresAt !== null && Post.ExpiresAt <= Now,
			EditedAt: LinkedId ? null : Post.EditedAt,
			IsPinned: Post.PinnedAt !== null,
			IsLocked: Post.LockedAt !== null,
			CommentCount: Post.CommentCount,
			Reactions: Counts.filter((Row) => Row.PostId === Post.Id && Row.Kind in ReactionKinds).map((Row) => ({ Kind: Row.Kind as ReactionKind, Count: Row.Total })).sort((First, Second) => Second.Count - First.Count),
			MyReaction: (Own.find((Row) => Row.PostId === Post.Id)?.Kind as ReactionKind | undefined) ?? null,
			IsSaved: Saved.some((Row) => (Post.EventId ? Row.EventId === Post.EventId : Post.ListingId ? Row.ListingId === Post.ListingId : Row.PostId === Post.Id)),
			IsFollowing: Followed.some((Row) => Row.PostId === Post.Id),
			FollowsAuthor: FollowedPeople.some((Row) => Row.FollowedId === Post.AuthorId),
			IsAcknowledged: Reads.some((Row) => Row.PostId === Post.Id && Row.AcknowledgedAt),
			Media: Media.filter((Row) => Row.PostId === Post.Id).map((Row) => ({ Id: Row.Id, Alt: Row.Alt, Width: Row.Width ?? 4, Height: Row.Height ?? 3 })),
			Mentions: (Mentions.get(Post.CommunityId) ?? []).filter((Person) => Folded.includes(`@${Fold(Person.Name)}`)),
			Attachment: Linked.get(Post.EventId ?? Post.ListingId ?? Post.HelpRequestId ?? Post.PollId ?? Post.IssueId ?? Post.LostItemId ?? "") ?? null,
			Shared: Post.SharedPostId ? (Shared.get(Post.SharedPostId) ?? "gone") : null,
			IsMine,
			CanEdit: !LinkedId && (IsMine || (Post.IsOfficial && CanModerate)),
			CanModerate,
			CanShare: Post.PublishAt <= Now && !Post.SharedPostId && (IsMine || Community.Privacy === "public"),
			CanTranslate: Boolean(Env.ANTHROPIC_API_KEY) && Post.Language !== Actor.Language && !LinkedId && (Post.Title + Post.Body).length > 0,
			Reasons: Reasons.get(Post.Id) ?? [],
		};
	});
	return Ids.flatMap((Id) => Views.find((Item) => Item.Id === Id) ?? []);
}

async function LoadAttachments(Actor: Viewer, Pick: (Name: "EventId" | "ListingId" | "HelpRequestId" | "PollId" | "IssueId" | "LostItemId") => string[]) {
	const { Events, EventAttendees, Listings, ListingMedia, HelpRequests, Issues, LostItems } = Tables;
	const [EventIds, ListingIds, HelpIds, PollIds, IssueIds, LostIds] = [Pick("EventId"), Pick("ListingId"), Pick("HelpRequestId"), Pick("PollId"), Pick("IssueId"), Pick("LostItemId")];
	const [EventRows, Going, ListingRows, Covers, HelpRows, Polls, IssueRows, LostRows] = await Promise.all([
		EventIds.length ? Db.select().from(Events).where(inArray(Events.Id, EventIds)) : [],
		EventIds.length ? Db.select({ Id: EventAttendees.EventId, Total: count() }).from(EventAttendees).where(and(inArray(EventAttendees.EventId, EventIds), eq(EventAttendees.Status, "going"))).groupBy(EventAttendees.EventId) : [],
		ListingIds.length ? Db.select().from(Listings).where(inArray(Listings.Id, ListingIds)) : [],
		ListingIds.length ? Db.select().from(ListingMedia).where(and(inArray(ListingMedia.ListingId, ListingIds), eq(ListingMedia.Position, 0))) : [],
		HelpIds.length ? Db.select().from(HelpRequests).where(inArray(HelpRequests.Id, HelpIds)) : [],
		LoadPolls(Actor, PollIds),
		IssueIds.length ? Db.select().from(Issues).where(inArray(Issues.Id, IssueIds)) : [],
		LostIds.length ? Db.select().from(LostItems).where(inArray(LostItems.Id, LostIds)) : [],
	]);
	const Result = new Map<string, Attachment>();
	for (const Row of EventRows) Result.set(Row.Id, { Kind: "event", Id: Row.Id, Title: Row.Title, StartsAt: Row.StartsAt, EndsAt: Row.EndsAt, Venue: Row.Venue, IsCancelled: Row.CancelledAt !== null, Going: Going.find((Item) => Item.Id === Row.Id)?.Total ?? 0, MediaId: Row.CoverId });
	for (const Row of ListingRows) Result.set(Row.Id, { Kind: "listing", Id: Row.Id, Title: Row.Title, Type: Row.Type, PriceCents: Row.PriceCents, Currency: Row.Currency, Status: Row.Status === "available" && Row.ExpiresAt < new Date() ? "expired" : Row.Status, Area: Row.Area, MediaId: Covers.find((Item) => Item.ListingId === Row.Id)?.MediaId ?? null });
	for (const Row of HelpRows) Result.set(Row.Id, { Kind: "help", Id: Row.Id, Title: Row.Title, Direction: Row.Direction, Status: Row.Status, Timing: Row.Timing, Category: Row.Category as "other" });
	for (const Row of Polls) Result.set(Row.Id, { Kind: "poll", Id: Row.Id, Poll: Row });
	for (const Row of IssueRows) Result.set(Row.Id, { Kind: "issue", Id: Row.Id, Title: Row.Title, Status: Row.Status, Location: Row.Location });
	for (const Row of LostRows) Result.set(Row.Id, { Kind: "lost", Id: Row.Id, Title: Row.Title, IsLost: Row.Kind !== "found", Area: Row.Area, IsResolved: Row.ResolvedAt !== null });
	return Result;
}

async function LoadShared(Actor: Viewer, Ids: string[], MyCommunityIds: string[]) {
	const Result = new Map<string, SharedPost>();
	if (Ids.length === 0) return Result;
	const Rows = await Db.select({ Post: Posts, Name: Tables.Communities.Name, Slug: Tables.Communities.Slug, Author: Tables.user.name, MediaId: sql<string | null>`(select media_id from post_media where post_id = ${Posts.Id} order by position limit 1)` })
		.from(Posts)
		.innerJoin(Tables.Communities, eq(Tables.Communities.Id, Posts.CommunityId))
		.leftJoin(Tables.user, eq(Tables.user.id, Posts.AuthorId))
		.where(and(inArray(Posts.Id, Ids), VisiblePosts(Actor.Id), isNull(Tables.Communities.DeletedAt)));
	for (const Row of Rows) {
		const CanOpen = MyCommunityIds.includes(Row.Post.CommunityId);
		Result.set(Row.Post.Id, { Id: Row.Post.Id, Title: Row.Post.Title, Excerpt: Row.Post.Body.length > 280 ? `${Row.Post.Body.slice(0, 280).trimEnd()}…` : Row.Post.Body, AuthorName: Row.Post.IsOfficial ? Row.Name : (Row.Author ?? ""), CommunityName: Row.Name, CommunitySlug: Row.Slug, Href: CanOpen ? PostHref(Row.Post) : null, MediaId: CanOpen ? Row.MediaId : null });
	}
	return Result;
}

export async function GetPost(Actor: Viewer, PostId: string) {
	const Found = await FindPost(Actor, PostId);
	const [View] = await HydratePosts(Actor, [Found.Post.Id]);
	if (!View) throw new AppError("Not found.", "not_found");
	return { View, LinkedHref: PostHref(Found.Post) === `/p/${Found.Post.Id}` ? null : PostHref(Found.Post) };
}

export async function ListPersonPosts(Actor: Viewer, AuthorId: string, Options: { After?: string; Limit?: number } = {}) {
	const Mine = await ListMyCommunities(Actor.Id);
	if (Mine.length === 0) return { Items: [], Next: null };
	const Limit = Math.min(Options.Limit ?? 10, 30);
	const Rows = await Db.select({ Id: Posts.Id }).from(Posts)
		.where(and(eq(Posts.AuthorId, AuthorId), eq(Posts.IsOfficial, false), inArray(Posts.CommunityId, Mine.map((Community) => Community.Id)), VisiblePosts(Actor.Id), Options.After && IsId(Options.After) ? sql`(${Posts.CreatedAt}, ${Posts.Id}) < (select created_at, id from posts where id = ${Options.After})` : undefined))
		.orderBy(desc(Posts.CreatedAt), desc(Posts.Id)).limit(Limit + 1);
	return { Items: await HydratePosts(Actor, Rows.slice(0, Limit).map((Row) => Row.Id)), Next: Rows.length > Limit ? Rows[Limit - 1]!.Id : null };
}

const Moment = z.union([z.date(), z.iso.datetime()]).transform((Value) => new Date(Value));
const Content = {
	Title: z.string().trim().max(140, "Keep the title under 140 characters.").default(""),
	Body: z.string().trim().max(8000, "Keep the text under 8,000 characters.").default(""),
	Area: z.string().trim().max(80, "Keep the area under 80 characters.").default(""),
	MediaIds: z.array(z.uuid()).max(8, "Add up to 8 photos.").default([]).transform((Ids) => [...new Set(Ids)]),
	CommentsEnabled: z.boolean().default(true),
	Priority: z.enum(["normal", "important", "urgent"]).default("normal"),
	ExpiresAt: Moment.nullable().default(null),
	PublishAt: Moment.nullable().default(null),
};
const PostInput = z.object({
	...Content,
	Kind: z.enum(["post", "question", "recommendation", "poll", "announcement"]),
	CommunityId: z.uuid("Choose a community."),
	Category: z.enum(["general", "safety", "news"]).default("general"),
	Poll: PollInput.nullable().default(null),
});
export type PostInput = z.input<typeof PostInput>;

function CheckContent(Input: { Title: string; Body: string; MediaIds: string[]; ExpiresAt: Date | null; PublishAt: Date | null }, NeedsTitle: boolean) {
	if (NeedsTitle && !Input.Title) throw new AppError("Add a title so people see what it is about.", "invalid", "Title");
	if (!Input.Title && !Input.Body && Input.MediaIds.length === 0) throw new AppError("Write something first.", "invalid", "Body");
	const From = Input.PublishAt && Input.PublishAt > new Date() ? Input.PublishAt : new Date();
	if (Input.ExpiresAt && Input.ExpiresAt <= From) throw new AppError("The end date has to be after the announcement is published.", "invalid", "ExpiresAt");
	if (Input.PublishAt && Input.PublishAt.getTime() > Date.now() + 365 * 86_400_000) throw new AppError("You can schedule up to a year ahead.", "invalid", "PublishAt");
}

export async function CreatePost(Actor: Viewer, Raw: PostInput) {
	const Input = PostInput.parse(Raw);
	const IsOfficial = Input.Kind === "announcement";
	const { Community } = await RequireWriter(Actor, Input.CommunityId, IsOfficial ? "moderator" : "member");
	if (Input.Kind === "poll" && !Input.Poll) throw new AppError("Add at least two answers.", "invalid", "Poll");
	CheckContent(Input, Input.Kind !== "post");
	const IsScheduled = Input.PublishAt !== null && Input.PublishAt.getTime() > Date.now() + 30_000;
	if (IsScheduled) {
		if (!IsOfficial) throw new AppError("Only official announcements can be scheduled.", "invalid", "PublishAt");
		await RequireEntitlement(Community.Id, "ScheduledAnnouncements");
	}
	await RateLimit(`post:${Actor.Id}`, 20, 3600);
	const [Repeat] = await Db.select({ Id: Posts.Id }).from(Posts).where(and(eq(Posts.AuthorId, Actor.Id), eq(Posts.CommunityId, Community.Id), eq(Posts.Title, Input.Title), eq(Posts.Body, Input.Body), isNull(Posts.DeletedAt), sql`${Posts.CreatedAt} > now() - interval '10 minutes'`)).limit(1);
	if (Repeat && Input.MediaIds.length === 0) throw new AppError("You already posted this a moment ago.", "conflict");
	const Category: PostCategory = Input.Kind === "post" ? Input.Category : IsOfficial ? (Input.Category === "safety" ? "safety" : "announcement") : Input.Kind;
	const Post = await Db.transaction(async (Connection) => {
		await AttachMedia(Actor, Input.MediaIds, "community", Community.Id, Connection);
		const PollId = Input.Kind === "poll" ? await CreatePollRows(Connection, Community.Id, Input.Title, Input.Poll!) : null;
		const [Row] = await Connection.insert(Posts).values({
			CommunityId: Community.Id,
			AuthorId: Actor.Id,
			Category,
			Title: Input.Title,
			Body: Input.Body,
			Language: DetectLanguage(`${Input.Title} ${Input.Body}`, Actor.Language),
			Area: Input.Area,
			CommentsEnabled: Input.CommentsEnabled,
			IsOfficial,
			Priority: IsOfficial ? Input.Priority : "normal",
			ExpiresAt: IsOfficial ? Input.ExpiresAt : null,
			...(IsScheduled ? { PublishAt: Input.PublishAt!, LastActivityAt: Input.PublishAt! } : {}),
			PollId,
		}).returning();
		if (Input.MediaIds.length > 0) await Connection.insert(Tables.PostMedia).values(Input.MediaIds.map((MediaId, Position) => ({ PostId: Row!.Id, MediaId, Position })));
		await Connection.insert(Tables.PostFollows).values({ PostId: Row!.Id, UserId: Actor.Id });
		if (IsOfficial) await Audit(Actor.Id, "announcement.created", { CommunityId: Community.Id, TargetType: "post", TargetId: Row!.Id, Data: { Priority: Input.Priority, IsScheduled } }, Connection);
		return Row!;
	});
	if (!IsScheduled) await AnnouncePost(Post.Id);
	await Track(IsOfficial ? "announcement_created" : "post_created", Actor, Community.Id);
	return { Id: Post.Id, IsScheduled };
}

const EditInput = z.object({ ...Content, Category: z.enum(Object.keys(PostCategories) as [PostCategory, ...PostCategory[]]).optional() });

export async function EditPost(Actor: Viewer, PostId: string, Raw: z.input<typeof EditInput>) {
	const Input = EditInput.parse(Raw);
	const { Post, IsMine, IsStaff } = await FindPost(Actor, PostId);
	await RequireWriter(Actor, Post.CommunityId, Post.IsOfficial ? "moderator" : "member");
	if (!IsMine && !(Post.IsOfficial && IsStaff)) throw new AppError("You do not have permission to do that.", "forbidden");
	RequireStandalone(Post);
	CheckContent(Input, Post.Category !== "general" && Post.Category !== "news" && !(Post.Category === "safety" && !Post.IsOfficial));
	const IsPending = Post.IsOfficial && Post.PublishAt > new Date();
	if (IsPending && Input.PublishAt && Input.PublishAt > new Date()) await RequireEntitlement(Post.CommunityId, "ScheduledAnnouncements");
	const Free: PostCategory[] = ["general", "safety", "news", "question", "recommendation"];
	const Existing = await Db.select({ Id: Tables.PostMedia.MediaId }).from(Tables.PostMedia).where(eq(Tables.PostMedia.PostId, Post.Id));
	await RateLimit(`post-edit:${Actor.Id}`, 60, 3600);
	await Db.transaction(async (Connection) => {
		await AttachMedia(Actor, Input.MediaIds.filter((Id) => !Existing.some((Row) => Row.Id === Id)), "community", Post.CommunityId, Connection);
		await Connection.delete(Tables.PostMedia).where(eq(Tables.PostMedia.PostId, Post.Id));
		if (Input.MediaIds.length > 0) await Connection.insert(Tables.PostMedia).values(Input.MediaIds.map((MediaId, Position) => ({ PostId: Post.Id, MediaId, Position })));
		const When = Input.PublishAt && Input.PublishAt > new Date() ? Input.PublishAt : new Date();
		await Connection.update(Posts).set({
			Title: Input.Title,
			Body: Input.Body,
			Area: Input.Area,
			CommentsEnabled: Input.CommentsEnabled,
			Language: DetectLanguage(`${Input.Title} ${Input.Body}`, Actor.Language),
			EditedAt: IsPending ? null : new Date(),
			...(!Post.IsOfficial && Input.Category && Free.includes(Post.Category) && Free.includes(Input.Category) ? { Category: Input.Category } : {}),
			...(Post.IsOfficial ? { Priority: Input.Priority, ExpiresAt: Input.ExpiresAt, ...(Input.Category === "safety" || Input.Category === "announcement" ? { Category: Input.Category } : {}) } : {}),
			...(IsPending ? { PublishAt: When, LastActivityAt: When } : {}),
		}).where(eq(Posts.Id, Post.Id));
		if (Post.PollId) await Connection.update(Tables.Polls).set({ Question: Input.Title }).where(eq(Tables.Polls.Id, Post.PollId));
		if (Post.IsOfficial) await Audit(Actor.Id, "announcement.edited", { CommunityId: Post.CommunityId, TargetType: "post", TargetId: Post.Id }, Connection);
	});
	if (IsPending) await AnnouncePost(Post.Id);
	return { Id: Post.Id };
}

export async function DeletePost(Actor: Viewer, PostId: string) {
	const { Post, IsMine, IsStaff } = await FindPost(Actor, PostId);
	if (!IsMine && !(Post.IsOfficial && IsStaff)) throw new AppError("You do not have permission to do that.", "forbidden");
	RequireStandalone(Post);
	await Db.update(Posts).set({ DeletedAt: new Date() }).where(eq(Posts.Id, Post.Id));
	if (Post.IsOfficial) await Audit(Actor.Id, "announcement.deleted", { CommunityId: Post.CommunityId, TargetType: "post", TargetId: Post.Id });
}

export async function RestorePost(Actor: Viewer, PostId: string) {
	const [Post] = IsId(PostId) ? await Db.select().from(Posts).where(eq(Posts.Id, PostId)) : [];
	if (!Post?.DeletedAt || Post.RemovedAt) throw new AppError("Not found.", "not_found");
	if (Post.AuthorId !== Actor.Id && !Post.IsOfficial) throw new AppError("Not found.", "not_found");
	await RequireWriter(Actor, Post.CommunityId, Post.AuthorId === Actor.Id && !Post.IsOfficial ? "member" : "moderator");
	RequireStandalone(Post);
	if (Post.DeletedAt.getTime() < Date.now() - 600_000) throw new AppError("It is too late to bring this back.", "conflict");
	await Db.update(Posts).set({ DeletedAt: null }).where(eq(Posts.Id, Post.Id));
	if (Post.IsOfficial) await Audit(Actor.Id, "announcement.restored", { CommunityId: Post.CommunityId, TargetType: "post", TargetId: Post.Id });
}

export async function AnnouncePost(PostId: string) {
	return Db.transaction(async (Connection) => {
		const [Post] = await Connection.update(Posts).set({ NotifiedAt: new Date() }).where(and(eq(Posts.Id, PostId), isNull(Posts.NotifiedAt), lte(Posts.PublishAt, sql`now()`), isNull(Posts.DeletedAt), isNull(Posts.RemovedAt))).returning();
		if (!Post) return false;
		if (Post.IsOfficial) {
			if (Post.PublishAt.getTime() < Date.now() - 2 * 86_400_000 || (Post.ExpiresAt && Post.ExpiresAt <= new Date())) return true;
			const [Community] = await Connection.select({ Name: Tables.Communities.Name }).from(Tables.Communities).where(and(eq(Tables.Communities.Id, Post.CommunityId), isNull(Tables.Communities.DeletedAt)));
			if (!Community) return true;
			const Recipients = (await ListMemberIds(Post.CommunityId)).filter((Id) => Id !== Post.AuthorId);
			await Notify(Recipients, {
				Kind: Post.Category === "safety" ? "safety" : "announcement",
				Template: Post.Priority === "urgent" ? "Urgent from {community}: {title}" : "New announcement in {community}: {title}",
				Params: { community: Community.Name, title: Post.Title },
				Href: `/p/${Post.Id}`,
				CommunityId: Post.CommunityId,
				GroupKey: `announcement:${Post.Id}`,
				Priority: Post.Priority,
			}, Connection);
			return true;
		}
		const People = (await ResolveMentions(Post.CommunityId, [Post.Body], Connection)).slice(0, 10);
		if (People.length > 0 && Post.AuthorId) {
			const [Author] = await Connection.select({ Name: Tables.user.name }).from(Tables.user).where(eq(Tables.user.id, Post.AuthorId));
			await Notify(People.map((Person) => Person.Id), { Kind: "mention", Template: "{name} mentioned you in a post", Params: { name: Author?.Name ?? "" }, Href: `/p/${Post.Id}`, ActorId: Post.AuthorId, CommunityId: Post.CommunityId }, Connection);
		}
		return true;
	});
}

export async function PublishDuePosts() {
	const Due = await Db.select({ Id: Posts.Id }).from(Posts).where(and(isNull(Posts.NotifiedAt), lte(Posts.PublishAt, sql`now()`), isNull(Posts.DeletedAt), isNull(Posts.RemovedAt))).orderBy(asc(Posts.PublishAt)).limit(50);
	let Published = 0;
	for (const Row of Due) if (await AnnouncePost(Row.Id)) Published++;
	return Published;
}

export async function ReactToPost(Actor: Viewer, PostId: string, Kind: ReactionKind | null) {
	const Chosen = z.enum(Object.keys(ReactionKinds) as [ReactionKind, ...ReactionKind[]]).nullable().parse(Kind);
	const { Post } = await FindPost(Actor, PostId);
	await RequireWriter(Actor, Post.CommunityId);
	await RateLimit(`react:${Actor.Id}`, 200, 3600);
	await Db.transaction(async (Connection) => {
		await Connection.select({ Id: Posts.Id }).from(Posts).where(eq(Posts.Id, Post.Id)).for("update");
		if (Chosen) await Connection.insert(Tables.Reactions).values({ PostId: Post.Id, UserId: Actor.Id, Kind: Chosen }).onConflictDoUpdate({ target: [Tables.Reactions.PostId, Tables.Reactions.UserId], set: { Kind: Chosen } });
		else await Connection.delete(Tables.Reactions).where(and(eq(Tables.Reactions.PostId, Post.Id), eq(Tables.Reactions.UserId, Actor.Id)));
		await Connection.update(Posts).set({ ReactionCount: sql`(select count(*) from reactions where post_id = ${Post.Id})` }).where(eq(Posts.Id, Post.Id));
	});
}

export async function FollowPost(Actor: Viewer, PostId: string, IsOn: boolean) {
	const { Post } = await FindPost(Actor, PostId);
	if (IsOn) await Db.insert(Tables.PostFollows).values({ PostId: Post.Id, UserId: Actor.Id }).onConflictDoNothing();
	else await Db.delete(Tables.PostFollows).where(and(eq(Tables.PostFollows.PostId, Post.Id), eq(Tables.PostFollows.UserId, Actor.Id)));
}

export async function HidePost(Actor: Viewer, PostId: string, IsOn: boolean) {
	const { Post } = await FindPost(Actor, PostId);
	if (IsOn) await Db.insert(Tables.HiddenPosts).values({ PostId: Post.Id, UserId: Actor.Id }).onConflictDoNothing();
	else await Db.delete(Tables.HiddenPosts).where(and(eq(Tables.HiddenPosts.PostId, Post.Id), eq(Tables.HiddenPosts.UserId, Actor.Id)));
}

export async function PinPost(Actor: Viewer, PostId: string, IsOn: boolean) {
	const { Post } = await FindStaffPost(Actor, PostId);
	if (IsOn) {
		const [Pinned] = await Db.select({ Total: count() }).from(Posts).where(and(eq(Posts.CommunityId, Post.CommunityId), sql`${Posts.PinnedAt} is not null`, isNull(Posts.DeletedAt), isNull(Posts.RemovedAt), ne(Posts.Id, Post.Id)));
		if (Pinned!.Total >= 3) throw new AppError("Three posts are already pinned. Unpin one first.", "conflict");
	}
	await Db.update(Posts).set({ PinnedAt: IsOn ? new Date() : null }).where(eq(Posts.Id, Post.Id));
	await Audit(Actor.Id, IsOn ? "post.pinned" : "post.unpinned", { CommunityId: Post.CommunityId, TargetType: "post", TargetId: Post.Id });
}

export async function LockPost(Actor: Viewer, PostId: string, IsOn: boolean) {
	const { Post } = await FindStaffPost(Actor, PostId);
	await Db.update(Posts).set({ LockedAt: IsOn ? new Date() : null }).where(eq(Posts.Id, Post.Id));
	await Audit(Actor.Id, IsOn ? "post.locked" : "post.unlocked", { CommunityId: Post.CommunityId, TargetType: "post", TargetId: Post.Id });
}

export async function SharePost(Actor: Viewer, PostId: string, Raw: { CommunityId: string; Note: string }) {
	const Input = z.object({ CommunityId: z.uuid("Choose a community."), Note: z.string().trim().max(1000, "Keep the note under 1,000 characters.") }).parse(Raw);
	const { Post, Community, IsMine } = await FindPost(Actor, PostId);
	if (Post.SharedPostId || Post.PublishAt > new Date() || (!IsMine && Community.Privacy !== "public")) throw new AppError("Only the author can share a post from a private community.", "forbidden");
	if (Input.CommunityId === Post.CommunityId) throw new AppError("Choose another community. This post is already here.", "invalid", "CommunityId");
	await RequireWriter(Actor, Input.CommunityId);
	await RateLimit(`post:${Actor.Id}`, 20, 3600);
	const [Earlier] = await Db.select({ Id: Posts.Id }).from(Posts).where(and(eq(Posts.AuthorId, Actor.Id), eq(Posts.CommunityId, Input.CommunityId), eq(Posts.SharedPostId, Post.Id), isNull(Posts.DeletedAt))).limit(1);
	if (Earlier) throw new AppError("You already shared this post there.", "conflict");
	const [Row] = await Db.insert(Posts).values({ CommunityId: Input.CommunityId, AuthorId: Actor.Id, Category: Post.IsOfficial || Post.Category === "poll" ? "news" : Post.Category, Body: Input.Note, Language: Input.Note ? DetectLanguage(Input.Note, Actor.Language) : Post.Language, SharedPostId: Post.Id, NotifiedAt: new Date() }).returning({ Id: Posts.Id });
	await Db.insert(Tables.PostFollows).values({ PostId: Row!.Id, UserId: Actor.Id });
	return { Id: Row!.Id };
}

export async function MarkAnnouncement(Actor: Viewer, PostId: string, IsAcknowledged: boolean) {
	const { Post, IsMine } = await FindPost(Actor, PostId);
	if (!Post.IsOfficial) return;
	const Inserted = await Db.insert(Tables.AnnouncementReads).values({ PostId: Post.Id, UserId: Actor.Id, AcknowledgedAt: IsAcknowledged ? new Date() : null }).onConflictDoNothing().returning({ Id: Tables.AnnouncementReads.PostId });
	if (Inserted.length === 0 && IsAcknowledged) await Db.update(Tables.AnnouncementReads).set({ AcknowledgedAt: new Date() }).where(and(eq(Tables.AnnouncementReads.PostId, Post.Id), eq(Tables.AnnouncementReads.UserId, Actor.Id), isNull(Tables.AnnouncementReads.AcknowledgedAt)));
	if (Inserted.length > 0 && !IsMine) await Track("announcement_viewed", Actor, Post.CommunityId, true);
}

export async function CountAnnouncementReads(Actor: Viewer, PostId: string) {
	const { Post, IsStaff } = await FindPost(Actor, PostId);
	if (!Post.IsOfficial || !IsStaff) return null;
	const [[Members], [Reads]] = await Promise.all([
		Db.select({ Total: count() }).from(Tables.Memberships).where(and(eq(Tables.Memberships.CommunityId, Post.CommunityId), eq(Tables.Memberships.Status, "active"))),
		Db.select({ Read: count(), Acknowledged: count(Tables.AnnouncementReads.AcknowledgedAt) }).from(Tables.AnnouncementReads).innerJoin(Tables.Memberships, and(eq(Tables.Memberships.UserId, Tables.AnnouncementReads.UserId), eq(Tables.Memberships.CommunityId, Post.CommunityId), eq(Tables.Memberships.Status, "active"))).where(eq(Tables.AnnouncementReads.PostId, Post.Id)),
	]);
	return { Members: Members!.Total, Read: Reads!.Read, Acknowledged: Reads!.Acknowledged };
}

export async function ListScheduled(Actor: Viewer, CommunityId: string) {
	await RequireMember(Actor, CommunityId, "moderator");
	return Db.select({ Id: Posts.Id, Title: Posts.Title, PublishAt: Posts.PublishAt, Priority: Posts.Priority }).from(Posts).where(and(eq(Posts.CommunityId, CommunityId), eq(Posts.IsOfficial, true), sql`${Posts.PublishAt} > now()`, isNull(Posts.DeletedAt), isNull(Posts.RemovedAt))).orderBy(asc(Posts.PublishAt)).limit(50);
}
