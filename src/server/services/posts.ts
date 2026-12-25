import "server-only";

import { and, asc, count, desc, eq, inArray, isNull, lte, ne, or, sql } from "drizzle-orm";
import { z } from "zod";

import type { Reason } from "@/features/feed/ranking";
import { DetectLanguage, Fold, MentionCandidates, ReactionKinds, type ReactionKind } from "@/features/feed/text";
import { PostHref, type Attachment, type Mention, type PostView, type SharedPost } from "@/features/feed/types";
import { PostCategories, type PostCategory } from "@/lib/catalog";
import { ClaimsOfficial } from "@/lib/official";

import { Audit, Track } from "../audit";
import { Db, Tables, type Executor } from "../db";
import { Env } from "../env";
import { AppError } from "../errors";
import { AttachMedia } from "../media";
import { Notify } from "../notify";
import { HasRole, InAudience, IsBlockedBetween, ListMyCommunities, NotBlocked, ReachesEntrance, RequireAuthor, RequireMember, RequireReader, RequireWriter } from "../permissions";
import { RequireEntitlement } from "../plans";
import { RateLimit } from "../ratelimit";
import type { Viewer } from "../session";
import { RequireVersion, VersionOf } from "../versions";
import { EntranceName } from "./admission";
import { CheckPostClaim } from "./flagging";
import { MarkOpened } from "./notifications";
import { CreatePollRows, LoadPolls, PollInput } from "./polls";

const { Posts } = Tables;
const IsId = (Value: string) => z.uuid().safeParse(Value).success;

export function VisiblePosts(ViewerId: string) {
	return and(isNull(Posts.RemovedAt), isNull(Posts.DeletedAt), lte(Posts.PublishAt, sql`now()`), or(eq(Posts.IsOfficial, true), NotBlocked(ViewerId, Posts.AuthorId)), ReachesEntrance(ViewerId))!;
}

type Files = { MediaIds: string[]; DocumentIds: string[] };

function ReadState(Post: typeof Posts.$inferSelect, Files: Files) {
	return { Title: Post.Title, Body: Post.Body, AboutOn: Post.AboutOn, Entrance: Post.Entrance, ...Files };
}

function EditState(Post: typeof Posts.$inferSelect, Files: Files) {
	const IsPublished = Post.PublishAt <= new Date();
	return { ...ReadState(Post, Files), Area: Post.Area, Category: Post.Category, CommentsEnabled: Post.CommentsEnabled, Priority: Post.Priority, ExpiresAt: Post.ExpiresAt?.toISOString() ?? null, PublishAt: IsPublished ? null : Post.PublishAt.toISOString(), IsPublished };
}

async function LoadFiles(Connection: Executor, PostId: string): Promise<Files> {
	const Media = await Connection.select({ Id: Tables.PostMedia.MediaId }).from(Tables.PostMedia).where(eq(Tables.PostMedia.PostId, PostId)).orderBy(asc(Tables.PostMedia.Position));
	const Documents = await Connection.select({ Id: Tables.PostDocuments.MediaId }).from(Tables.PostDocuments).where(eq(Tables.PostDocuments.PostId, PostId)).orderBy(asc(Tables.PostDocuments.Position));
	return { MediaIds: Media.map((Row) => Row.Id), DocumentIds: Documents.map((Row) => Row.Id) };
}

export async function FindPost(Actor: Viewer, PostId: string) {
	const [Post] = IsId(PostId) ? await Db.select().from(Posts).where(eq(Posts.Id, PostId)) : [];
	if (!Post || Post.RemovedAt || Post.DeletedAt) throw new AppError("Not found.", "not_found");
	const { Community, Membership, IsOwn: IsMine } = await RequireReader(Actor, Post);
	if (!Membership && Post.IsOfficial) throw new AppError("Not found.", "not_found");
	const IsStaff = Membership !== null && HasRole(Membership.Role, "moderator");
	if (Post.PublishAt > new Date() && !IsMine && !IsStaff) throw new AppError("Not found.", "not_found");
	if (Post.Entrance && !IsMine && !IsStaff && Fold(Membership?.Entrance ?? "") !== Fold(Post.Entrance)) throw new AppError("Not found.", "not_found");
	if (!Post.IsOfficial && !IsMine && Post.AuthorId && (await IsBlockedBetween(Actor.Id, Post.AuthorId))) throw new AppError("Not found.", "not_found");
	return { Post, Community, Membership, IsStaff, IsMine };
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
		Db.select({ Post: Posts, Community: { Id: Tables.Communities.Id, Name: Tables.Communities.Name, Slug: Tables.Communities.Slug, Kind: Tables.Communities.Kind, Privacy: Tables.Communities.Privacy }, Author: { Id: Tables.user.id, Name: Tables.user.name, Image: Tables.user.image }, IsByStaff: sql<boolean>`exists (select 1 from memberships seat where seat.community_id = ${Posts.CommunityId} and seat.user_id = ${Posts.AuthorId} and seat.status = 'active' and seat.role <> 'member')` })
			.from(Posts)
			.innerJoin(Tables.Communities, eq(Tables.Communities.Id, Posts.CommunityId))
			.leftJoin(Tables.user, eq(Tables.user.id, Posts.AuthorId))
			.where(and(inArray(Posts.Id, Ids), ReachesEntrance(Actor.Id))),
		ListMyCommunities(Actor.Id),
	]);
	const Allowed = Rows.filter((Row) => (Row.Post.AuthorId === Actor.Id && !Row.Post.IsOfficial) || Mine.some((Community) => Community.Id === Row.Post.CommunityId));
	const Pick = (Name: "EventId" | "ListingId" | "HelpRequestId" | "PollId" | "IssueId" | "LostItemId" | "SharedPostId") => Allowed.flatMap((Row) => (Row.Post[Name] ? [Row.Post[Name]] : []));
	const AuthorIds = Allowed.flatMap((Row) => (Row.Post.AuthorId ? [Row.Post.AuthorId] : []));
	const [Media, Documents, Unseen, Counts, Own, Saved, Followed, FollowedPeople, Reads, Linked, Shared, Mentions] = await Promise.all([
		Db.select({ PostId: Tables.PostMedia.PostId, Id: Tables.Media.Id, Alt: Tables.Media.Alt, Width: Tables.Media.Width, Height: Tables.Media.Height }).from(Tables.PostMedia).innerJoin(Tables.Media, eq(Tables.Media.Id, Tables.PostMedia.MediaId)).where(inArray(Tables.PostMedia.PostId, Ids)).orderBy(asc(Tables.PostMedia.Position)),
		Db.select({ PostId: Tables.PostDocuments.PostId, Id: Tables.Media.Id, Name: Tables.Media.Name, Bytes: Tables.Media.Bytes }).from(Tables.PostDocuments).innerJoin(Tables.Media, eq(Tables.Media.Id, Tables.PostDocuments.MediaId)).where(inArray(Tables.PostDocuments.PostId, Ids)).orderBy(asc(Tables.PostDocuments.Position)),
		Db.select({ PostId: Tables.Comments.PostId, Total: count() }).from(Tables.Comments).where(and(inArray(Tables.Comments.PostId, Ids), isNull(Tables.Comments.DeletedAt), isNull(Tables.Comments.RemovedAt), sql`not ${NotBlocked(Actor.Id, Tables.Comments.AuthorId)}`)).groupBy(Tables.Comments.PostId),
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
	const Views = Allowed.map(({ Post, Community, Author, IsByStaff }): PostView => {
		const IsMine = Post.AuthorId === Actor.Id;
		const Membership = Mine.find((Item) => Item.Id === Post.CommunityId);
		const CanModerate = Membership !== undefined && HasRole(Membership.Role, "moderator");
		const LinkedId = Post.EventId ?? Post.ListingId ?? Post.HelpRequestId ?? Post.IssueId ?? Post.LostItemId;
		const Folded = Post.Body.includes("@") ? Fold(Post.Body) : "";
		const Files = { MediaIds: Media.filter((Row) => Row.PostId === Post.Id).map((Row) => Row.Id), DocumentIds: Documents.filter((Row) => Row.PostId === Post.Id).map((Row) => Row.Id) };
		return {
			Id: Post.Id,
			Version: VersionOf(ReadState(Post, Files)),
			EditVersion: VersionOf(EditState(Post, Files)),
			Community: { Id: Community.Id, Name: Community.Name, Slug: Community.Slug, Kind: Community.Kind, IsPublic: Community.Privacy === "public" },
			Author,
			Category: Post.Category,
			Title: Post.Title,
			Body: Post.Body,
			Language: Post.Language === "sk" ? "sk" : "en",
			Area: Post.Area,
			CommentsEnabled: Post.CommentsEnabled,
			IsOfficial: Post.IsOfficial,
			IsClaimingOfficial: !Post.IsOfficial && !IsByStaff && ClaimsOfficial(Post.Title, Post.Body),
			Priority: Post.Priority,
			PublishAt: Post.PublishAt,
			IsScheduled: Post.PublishAt > Now,
			ExpiresAt: Post.ExpiresAt,
			AboutOn: Post.AboutOn,
			Entrance: Post.Entrance,
			IsExpired: Post.ExpiresAt !== null && Post.ExpiresAt <= Now,
			EditedAt: LinkedId ? null : Post.EditedAt,
			IsPinned: Post.PinnedAt !== null,
			IsLocked: Post.LockedAt !== null,
			CommentCount: Math.max(0, Post.CommentCount - (Unseen.find((Row) => Row.PostId === Post.Id)?.Total ?? 0)),
			Reactions: Counts.filter((Row) => Row.PostId === Post.Id && Row.Kind in ReactionKinds).map((Row) => ({ Kind: Row.Kind as ReactionKind, Count: Row.Total })).sort((First, Second) => Second.Count - First.Count),
			MyReaction: (Own.find((Row) => Row.PostId === Post.Id)?.Kind as ReactionKind | undefined) ?? null,
			IsSaved: Saved.some((Row) => (Post.EventId ? Row.EventId === Post.EventId : Post.ListingId ? Row.ListingId === Post.ListingId : Row.PostId === Post.Id)),
			IsFollowing: Followed.some((Row) => Row.PostId === Post.Id),
			FollowsAuthor: FollowedPeople.some((Row) => Row.FollowedId === Post.AuthorId),
			IsAcknowledged: (IsMine && Post.IsOfficial) || Reads.some((Row) => Row.PostId === Post.Id && Row.AcknowledgedAt),
			Media: Media.filter((Row) => Row.PostId === Post.Id).map((Row) => ({ Id: Row.Id, Alt: Row.Alt, Width: Row.Width ?? 4, Height: Row.Height ?? 3 })),
			Documents: Documents.filter((Row) => Row.PostId === Post.Id).map((Row) => ({ Id: Row.Id, Name: Row.Name, Bytes: Row.Bytes })),
			Mentions: (Mentions.get(Post.CommunityId) ?? []).filter((Person) => Folded.includes(`@${Fold(Person.Name)}`)),
			Attachment: Linked.get(Post.EventId ?? Post.ListingId ?? Post.HelpRequestId ?? Post.PollId ?? Post.IssueId ?? Post.LostItemId ?? "") ?? null,
			Shared: Post.SharedPostId ? (Shared.get(Post.SharedPostId) ?? "gone") : null,
			IsMine,
			HasLeft: Membership === undefined,
			CanEdit: !LinkedId && (IsMine || (Post.IsOfficial && CanModerate)),
			CanModerate,
			CanShare: Post.PublishAt <= Now && !Post.SharedPostId && !Post.Entrance && (IsMine || Community.Privacy === "public"),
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
	for (const Row of ListingRows) Result.set(Row.Id, { Kind: "listing", Id: Row.Id, Title: Row.Title, Type: Row.Type, PriceCents: Row.PriceCents, Currency: Row.Currency, Status: Row.Status === "available" && Row.ExpiresAt < new Date() ? "expired" : Row.Status, Category: Row.Category, Area: Row.Area, MediaId: Covers.find((Item) => Item.ListingId === Row.Id)?.MediaId ?? null });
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
		Result.set(Row.Post.Id, { Id: Row.Post.Id, Title: Row.Post.Title, Excerpt: Row.Post.Body.length > 280 ? `${Row.Post.Body.slice(0, 280).trimEnd()}…` : Row.Post.Body, IsClaimingOfficial: !Row.Post.IsOfficial && ClaimsOfficial(Row.Post.Title, Row.Post.Body), AuthorName: Row.Post.IsOfficial ? Row.Name : (Row.Author ?? ""), CommunityName: Row.Name, CommunitySlug: Row.Slug, Href: CanOpen ? PostHref(Row.Post) : null, MediaId: CanOpen ? Row.MediaId : null });
	}
	return Result;
}

export async function GetPost(Actor: Viewer, PostId: string) {
	const Found = await FindPost(Actor, PostId);
	const [View] = await HydratePosts(Actor, [Found.Post.Id]);
	if (!View) throw new AppError("Not found.", "not_found");
	return { View, LinkedHref: PostHref(Found.Post) === `/p/${Found.Post.Id}` ? null : PostHref(Found.Post) };
}

export async function ListPostingLimits(Actor: Viewer) {
	const Rows = await Db.select({ Id: Tables.Memberships.CommunityId, Role: Tables.Memberships.Role, IsRestricted: sql<boolean>`coalesce(${Tables.Memberships.RestrictedUntil} > now(), false)`, NeedsVerification: sql<boolean>`${Tables.Communities.RequiresVerification} and ${Tables.Memberships.VerifiedAt} is null` })
		.from(Tables.Memberships).innerJoin(Tables.Communities, eq(Tables.Communities.Id, Tables.Memberships.CommunityId))
		.where(and(eq(Tables.Memberships.UserId, Actor.Id), eq(Tables.Memberships.Status, "active")));
	const Limits = new Map<string, "restricted" | "unverified">();
	for (const Row of Rows) {
		if (Row.IsRestricted) Limits.set(Row.Id, "restricted");
		else if (Row.NeedsVerification && !HasRole(Row.Role, "moderator")) Limits.set(Row.Id, "unverified");
	}
	return Limits;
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
	DocumentIds: z.array(z.uuid()).max(5, "Add up to 5 documents.").default([]).transform((Ids) => [...new Set(Ids)]),
	CommentsEnabled: z.boolean().default(true),
	Priority: z.enum(["normal", "important", "urgent"]).default("normal"),
	ExpiresAt: Moment.nullable().default(null),
	PublishAt: Moment.nullable().default(null),
	AboutOn: z.iso.date("Enter a valid date.").nullable().default(null),
	Entrance: EntranceName.default(""),
};
const PostInput = z.object({
	...Content,
	Kind: z.enum(["post", "question", "recommendation", "poll", "announcement"]),
	CommunityId: z.uuid("Choose a community."),
	Category: z.enum(["general", "safety", "news"]).default("general"),
	Poll: PollInput.nullable().default(null),
});
export type PostInput = z.input<typeof PostInput>;

function CheckContent(Input: { Title: string; Body: string; MediaIds: string[]; DocumentIds: string[]; ExpiresAt: Date | null; PublishAt: Date | null }, NeedsTitle: boolean) {
	if (NeedsTitle && !Input.Title) throw new AppError("Add a title so people see what it is about.", "invalid", "Title");
	if (!Input.Title && !Input.Body && Input.MediaIds.length + Input.DocumentIds.length === 0) throw new AppError("Write something first.", "invalid", "Body");
	const From = Input.PublishAt && Input.PublishAt > new Date() ? Input.PublishAt : new Date();
	if (Input.ExpiresAt && Input.ExpiresAt <= From) throw new AppError("The end date has to be after the announcement is published.", "invalid", "ExpiresAt");
	if (Input.PublishAt && Input.PublishAt.getTime() > Date.now() + 365 * 86_400_000) throw new AppError("You can schedule up to a year ahead.", "invalid", "PublishAt");
}

async function RequireEntrance(CommunityId: string, Entrance: string) {
	if (Entrance && (await CountAudience(CommunityId, Entrance)) === 0) throw new AppError("Nobody in the member list has this entrance yet. Fill in entrances under Members first.", "invalid", "Entrance");
}

async function CountAudience(CommunityId: string, Entrance: string, ExceptId = "") {
	return Db.$count(Tables.Memberships, and(eq(Tables.Memberships.CommunityId, CommunityId), eq(Tables.Memberships.Status, "active"), ne(Tables.Memberships.UserId, ExceptId), Entrance ? sql`fold(${Tables.Memberships.Entrance}) = fold(${Entrance})` : undefined));
}

export async function CountWithoutEntrance(Actor: Viewer, CommunityId: string) {
	await RequireMember(Actor, CommunityId, "moderator");
	return Db.$count(Tables.Memberships, and(eq(Tables.Memberships.CommunityId, CommunityId), eq(Tables.Memberships.Status, "active"), ne(Tables.Memberships.UserId, Actor.Id), eq(Tables.Memberships.Entrance, "")));
}

export async function CountRecipients(Actor: Viewer, CommunityId: string, Entrance = "") {
	await RequireMember(Actor, CommunityId, "moderator");
	return CountAudience(CommunityId, EntranceName.parse(Entrance), Actor.Id);
}

async function SetDocuments(Connection: Executor, Actor: Viewer, PostId: string, CommunityId: string, Ids: string[], HasAttached = false) {
	const Existing = await Connection.select({ Id: Tables.PostDocuments.MediaId }).from(Tables.PostDocuments).where(eq(Tables.PostDocuments.PostId, PostId));
	if (!HasAttached) await AttachMedia(Actor, Ids.filter((Id) => !Existing.some((Row) => Row.Id === Id)), "community", CommunityId, Connection, true);
	await Connection.delete(Tables.PostDocuments).where(eq(Tables.PostDocuments.PostId, PostId));
	if (Ids.length > 0) await Connection.insert(Tables.PostDocuments).values(Ids.map((MediaId, Position) => ({ PostId, MediaId, Position })));
}

export async function CreatePost(Actor: Viewer, Raw: PostInput) {
	const Input = PostInput.parse(Raw);
	const IsOfficial = Input.Kind === "announcement";
	const { Community, Membership } = await RequireWriter(Actor, Input.CommunityId, IsOfficial ? "moderator" : "member");
	if (Input.Kind === "poll" && !Input.Poll) throw new AppError("Add at least two answers.", "invalid", "Poll");
	CheckContent(Input, Input.Kind !== "post");
	if (Input.DocumentIds.length > 0 && !HasRole(Membership.Role, "moderator")) throw new AppError("Only the people who run a community can add documents.", "forbidden", "DocumentIds");
	if (IsOfficial) await RequireEntrance(Community.Id, Input.Entrance);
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
			AboutOn: IsOfficial ? Input.AboutOn : null,
			Entrance: IsOfficial ? Input.Entrance : "",
			...(IsScheduled ? { PublishAt: Input.PublishAt!, LastActivityAt: Input.PublishAt! } : {}),
			PollId,
		}).returning();
		if (Input.MediaIds.length > 0) await Connection.insert(Tables.PostMedia).values(Input.MediaIds.map((MediaId, Position) => ({ PostId: Row!.Id, MediaId, Position })));
		if (Input.DocumentIds.length > 0) await SetDocuments(Connection, Actor, Row!.Id, Community.Id, Input.DocumentIds);
		await Connection.insert(Tables.PostFollows).values({ PostId: Row!.Id, UserId: Actor.Id });
		if (IsOfficial) await Audit(Actor.Id, "announcement.created", { CommunityId: Community.Id, TargetType: "post", TargetId: Row!.Id, Data: { Title: Input.Title, Priority: Input.Priority, IsScheduled } }, Connection);
		return Row!;
	});
	if (!IsScheduled) await AnnouncePost(Post.Id);
	await CheckPostClaim(Post.Id);
	await Track(IsOfficial ? "announcement_created" : "post_created", Actor, Community.Id);
	return { Id: Post.Id, IsScheduled };
}

const EditInput = z.object({ ...Content, Version: z.string().max(40).optional(), IsEverywhere: z.boolean().default(false), Change: z.enum(["small", "important"]).default("small"), Category: z.enum(Object.keys(PostCategories) as [PostCategory, ...PostCategory[]]).optional() });

async function ListCopies(Actor: Viewer, Post: typeof Posts.$inferSelect) {
	if (!Post.BatchId) return [];
	const Rows = await Db.select({ Post: Posts }).from(Posts)
		.innerJoin(Tables.Memberships, and(eq(Tables.Memberships.CommunityId, Posts.CommunityId), eq(Tables.Memberships.UserId, Actor.Id), eq(Tables.Memberships.Status, "active"), ne(Tables.Memberships.Role, "member")))
		.innerJoin(Tables.Communities, and(eq(Tables.Communities.Id, Posts.CommunityId), isNull(Tables.Communities.DeletedAt)))
		.where(and(eq(Posts.BatchId, Post.BatchId), ne(Posts.Id, Post.Id), eq(Posts.Title, Post.Title), eq(Posts.Body, Post.Body), isNull(Posts.DeletedAt), isNull(Posts.RemovedAt))).limit(200);
	return Rows.map((Row) => Row.Post);
}

export async function CountCopies(Actor: Viewer, PostId: string) {
	const { Post, IsStaff } = await FindPost(Actor, PostId);
	return IsStaff ? (await ListCopies(Actor, Post)).length : 0;
}

export async function EditPost(Actor: Viewer, PostId: string, Raw: z.input<typeof EditInput>, HasAttached = false) {
	const Input = EditInput.parse(Raw);
	const { Post, Community, IsMine, IsStaff } = await FindPost(Actor, PostId);
	const Copies = Input.IsEverywhere && Post.IsOfficial ? await ListCopies(Actor, Post) : [];
	if (Post.IsOfficial) await RequireWriter(Actor, Post.CommunityId, "moderator");
	else await RequireAuthor(Actor, Post);
	if (!IsMine && !(Post.IsOfficial && IsStaff)) throw new AppError("You do not have permission to do that.", "forbidden");
	RequireStandalone(Post);
	CheckContent(Input, Post.Category !== "general" && Post.Category !== "news" && !(Post.Category === "safety" && !Post.IsOfficial));
	const IsPending = Post.IsOfficial && Post.PublishAt > new Date();
	const IsAnnounced = Post.IsOfficial && !IsPending;
	const IsImportant = IsAnnounced && Input.Change === "important";
	const IsReworded = Input.Title !== Post.Title || Input.Body !== Post.Body;
	const Attached = (await Db.select({ Id: Tables.PostDocuments.MediaId }).from(Tables.PostDocuments).where(eq(Tables.PostDocuments.PostId, Post.Id))).map((Row) => Row.Id);
	if (!IsStaff && Input.DocumentIds.some((Id) => !Attached.includes(Id))) throw new AppError("Only the people who run a community can add documents.", "forbidden", "DocumentIds");
	const HasNewAudience = Post.IsOfficial && Fold(Input.Entrance) !== Fold(Post.Entrance);
	if (HasNewAudience) {
		if (IsAnnounced && !IsImportant) throw new AppError("Choose important change, so the people in the right entrance are told.", "invalid", "Entrance");
		await RequireEntrance(Post.CommunityId, Input.Entrance);
	}
	if (IsPending && Input.PublishAt && Input.PublishAt > new Date()) await RequireEntitlement(Post.CommunityId, "ScheduledAnnouncements");
	const Free: PostCategory[] = ["general", "safety", "news", "question", "recommendation"];
	const Existing = await Db.select({ Id: Tables.PostMedia.MediaId }).from(Tables.PostMedia).where(eq(Tables.PostMedia.PostId, Post.Id));
	await RateLimit(`post-edit:${Actor.Id}`, 60, 3600);
	await Db.transaction(async (Connection) => {
		const [Current] = await Connection.select().from(Posts).where(eq(Posts.Id, Post.Id)).for("update");
		if (!Current || Current.DeletedAt || Current.RemovedAt) throw new AppError("Not found.", "not_found");
		RequireVersion(Input.Version, EditState(Current, await LoadFiles(Connection, Post.Id)));
		if (Post.IsOfficial && Current.PublishAt > new Date() !== IsPending) throw new AppError("This announcement has just been published. Open it again to change it.", "conflict");
		if (!HasAttached) await AttachMedia(Actor, Input.MediaIds.filter((Id) => !Existing.some((Row) => Row.Id === Id)), "community", Post.CommunityId, Connection);
		await Connection.delete(Tables.PostMedia).where(eq(Tables.PostMedia.PostId, Post.Id));
		if (Input.MediaIds.length > 0) await Connection.insert(Tables.PostMedia).values(Input.MediaIds.map((MediaId, Position) => ({ PostId: Post.Id, MediaId, Position })));
		await SetDocuments(Connection, Actor, Post.Id, Post.CommunityId, Input.DocumentIds, HasAttached);
		const When = Input.PublishAt && Input.PublishAt > new Date() ? Input.PublishAt : new Date();
		await Connection.update(Posts).set({
			Title: Input.Title,
			Body: Input.Body,
			Area: Input.Area,
			CommentsEnabled: Input.CommentsEnabled,
			Language: DetectLanguage(`${Input.Title} ${Input.Body}`, Actor.Language),
			EditedAt: IsPending ? null : new Date(),
			...(!Post.IsOfficial && Input.Category && Free.includes(Post.Category) && Free.includes(Input.Category) ? { Category: Input.Category } : {}),
			...(Post.IsOfficial ? { Priority: Input.Priority, ExpiresAt: Input.ExpiresAt, AboutOn: Input.AboutOn, Entrance: Input.Entrance, ...(IsImportant ? { RemindedAt: null } : {}), ...(Input.Category === "safety" || Input.Category === "announcement" ? { Category: Input.Category } : {}) } : {}),
			...(IsPending ? { PublishAt: When, LastActivityAt: When } : {}),
		}).where(eq(Posts.Id, Post.Id));
		if (Post.PollId) await Connection.update(Tables.Polls).set({ Question: Input.Title }).where(eq(Tables.Polls.Id, Post.PollId));
		if (IsAnnounced && (IsReworded || IsImportant)) {
			const Confirmed = await Connection.$count(Tables.AnnouncementReads, and(eq(Tables.AnnouncementReads.PostId, Post.Id), sql`${Tables.AnnouncementReads.AcknowledgedAt} is not null`));
			const [Revision] = await Connection.insert(Tables.PostRevisions).values({ PostId: Post.Id, EditorId: Actor.Id, IsImportant, Title: Post.Title, Body: Post.Body, Confirmed }).returning({ Id: Tables.PostRevisions.Id });
			if (IsImportant) {
				await Connection.delete(Tables.AnnouncementReads).where(eq(Tables.AnnouncementReads.PostId, Post.Id));
				await Connection.delete(Tables.DismissedNotices).where(eq(Tables.DismissedNotices.PostId, Post.Id));
				await Connection.delete(Tables.Notifications).where(and(eq(Tables.Notifications.Href, `/p/${Post.Id}`), inArray(Tables.Notifications.Kind, ["announcement", "safety"]), HasNewAudience ? undefined : isNull(Tables.Notifications.ReadAt)));
				await TellAudience(Connection, { ...Post, Title: Input.Title, Priority: Input.Priority }, { Template: Input.Priority === "urgent" ? "Urgent change from {community}: {title}" : "Changed announcement in {community}: {title}", GroupKey: `announcement:${Post.Id}:${Revision!.Id}` }, Community.Name, Actor.Id);
			}
		}
		if (Post.IsOfficial) await Audit(Actor.Id, "announcement.edited", { CommunityId: Post.CommunityId, TargetType: "post", TargetId: Post.Id, Data: { Title: Input.Title, IsImportant } }, Connection);
	});
	if (IsPending) await AnnouncePost(Post.Id);
	await CheckPostClaim(Post.Id);
	for (const Copy of Copies) await EditPost(Actor, Copy.Id, { ...Raw, Entrance: Copy.Entrance, Version: undefined, IsEverywhere: false }, true);
	return { Id: Post.Id, Copies: Copies.length };
}

export async function DeletePost(Actor: Viewer, PostId: string, IsEverywhere = false) {
	const { Post, Community, IsMine, IsStaff } = await FindPost(Actor, PostId);
	if (!IsMine && !(Post.IsOfficial && IsStaff)) throw new AppError("You do not have permission to do that.", "forbidden");
	RequireStandalone(Post);
	const Gone = [Post, ...(IsEverywhere && Post.IsOfficial ? await ListCopies(Actor, Post) : [])];
	const DeletedAt = new Date();
	await Db.transaction(async (Connection) => {
		const Deleted = await Connection.update(Posts).set({ DeletedAt }).where(and(inArray(Posts.Id, Gone.map((Row) => Row.Id)), isNull(Posts.DeletedAt))).returning({ Id: Posts.Id });
		if (!Post.IsOfficial || Deleted.length === 0) return;
		for (const Row of Gone.filter((Item) => Deleted.some((Done) => Done.Id === Item.Id))) await Audit(Actor.Id, "announcement.deleted", { CommunityId: Row.CommunityId, TargetType: "post", TargetId: Row.Id, Data: { Title: Row.Title } }, Connection);
		if (Post.AuthorId && !IsMine) await Notify([Post.AuthorId], { Kind: "moderation", Template: "{name} deleted your announcement {title}. It can be restored for 30 days.", Params: { name: Actor.Name, title: Post.Title }, Href: `/c/${Community.Slug}/manage/announcements?view=deleted`, ActorId: Actor.Id, CommunityId: Post.CommunityId }, Connection);
	});
}

export async function RestorePost(Actor: Viewer, PostId: string) {
	const [Post] = IsId(PostId) ? await Db.select().from(Posts).where(eq(Posts.Id, PostId)) : [];
	if (!Post?.DeletedAt || Post.RemovedAt) throw new AppError("Not found.", "not_found");
	if (Post.AuthorId !== Actor.Id && !Post.IsOfficial) throw new AppError("Not found.", "not_found");
	if (Post.IsOfficial) await RequireWriter(Actor, Post.CommunityId, "moderator");
	else await RequireAuthor(Actor, Post);
	RequireStandalone(Post);
	if (Post.DeletedAt.getTime() < Date.now() - (Post.IsOfficial ? 30 * 86_400_000 : 600_000)) throw new AppError("It is too late to bring this back.", "conflict");
	const Together = and(eq(Posts.BatchId, Post.BatchId ?? Post.Id), eq(Posts.DeletedAt, Post.DeletedAt), isNull(Posts.RemovedAt), sql`exists (select 1 from memberships seat where seat.community_id = posts.community_id and seat.user_id = ${Actor.Id} and seat.status = 'active' and seat.role <> 'member')`);
	const Restored = await Db.update(Posts).set({ DeletedAt: null }).where(or(eq(Posts.Id, Post.Id), Together)).returning({ Id: Posts.Id, CommunityId: Posts.CommunityId, Title: Posts.Title });
	if (Post.IsOfficial) for (const Row of Restored) await Audit(Actor.Id, "announcement.restored", { CommunityId: Row.CommunityId, TargetType: "post", TargetId: Row.Id, Data: { Title: Row.Title } });
}

async function TellAudience(Connection: Executor, Post: typeof Posts.$inferSelect, Message: { Template: string; GroupKey: string }, CommunityName: string, ExceptId: string | null, Missing: "read" | "confirmed" | null = null) {
	const Found = await Connection.execute<{ id: string }>(sql`
		select m.user_id as id from memberships m join posts on posts.id = ${Post.Id} where ${InAudience(sql`m`, sql`posts`)} and m.user_id is distinct from ${ExceptId}
			${Missing ? sql`and not exists (select 1 from announcement_reads r where r.post_id = posts.id and r.user_id = m.user_id ${Missing === "confirmed" ? sql`and r.acknowledged_at is not null` : sql``})` : sql``}`);
	await Notify(Found.rows.map((Row) => Row.id), { Kind: Post.Category === "safety" ? "safety" : "announcement", ...Message, Params: { community: CommunityName, title: Post.Title }, Href: `/p/${Post.Id}`, CommunityId: Post.CommunityId, Priority: Post.Priority }, Connection);
	return Found.rows.length;
}

export async function RemindReaders(Actor: Viewer, PostId: string) {
	const { Post, Community } = await FindStaffPost(Actor, PostId);
	if (!Post.IsOfficial || Post.EventId || Post.PublishAt > new Date() || (Post.ExpiresAt && Post.ExpiresAt <= new Date())) throw new AppError("Reminders are only for current announcements.", "conflict");
	const Missing = Post.Priority === "normal" ? "read" : "confirmed";
	return Db.transaction(async (Connection) => {
		const [Claimed] = await Connection.update(Posts).set({ RemindedAt: new Date() }).where(and(eq(Posts.Id, Post.Id), sql`(${Posts.RemindedAt} is null or ${Posts.RemindedAt} < now() - interval '24 hours')`)).returning({ Id: Posts.Id });
		if (!Claimed) throw new AppError("You already sent a reminder in the last 24 hours.", "rate_limited");
		const Total = await TellAudience(Connection, Post, { ...(Missing === "read" ? { Template: "Reminder from {community}: {title}" } : { Template: "Please confirm that you read this, {community}: {title}" }), GroupKey: `reminder:${Post.Id}:${Date.now()}` }, Community.Name, Actor.Id, Missing);
		if (Total === 0) throw new AppError(Missing === "read" ? "Everyone has already read this." : "Everyone has already confirmed this.", "conflict");
		await Audit(Actor.Id, "announcement.reminded", { CommunityId: Post.CommunityId, TargetType: "post", TargetId: Post.Id, Data: { Title: Post.Title, Total } }, Connection);
		return { Total };
	});
}

export async function ListRevisions(Actor: Viewer, PostId: string) {
	const { Post, IsStaff } = await FindPost(Actor, PostId);
	if (!Post.IsOfficial) return [];
	const Rows = await Db.select({ Id: Tables.PostRevisions.Id, IsImportant: Tables.PostRevisions.IsImportant, Title: Tables.PostRevisions.Title, Body: Tables.PostRevisions.Body, Confirmed: Tables.PostRevisions.Confirmed, CreatedAt: Tables.PostRevisions.CreatedAt }).from(Tables.PostRevisions).where(eq(Tables.PostRevisions.PostId, Post.Id)).orderBy(desc(Tables.PostRevisions.CreatedAt)).limit(20);
	return Rows.map((Row, Position) => ({ ...Row, Confirmed: IsStaff && Post.Priority !== "normal" ? Row.Confirmed : null, NextTitle: Rows[Position - 1]?.Title ?? Post.Title, NextBody: Rows[Position - 1]?.Body ?? Post.Body }));
}

export async function AnnouncePost(PostId: string) {
	return Db.transaction(async (Connection) => {
		const [Post] = await Connection.update(Posts).set({ NotifiedAt: new Date() }).where(and(eq(Posts.Id, PostId), isNull(Posts.NotifiedAt), lte(Posts.PublishAt, sql`now()`), isNull(Posts.DeletedAt), isNull(Posts.RemovedAt))).returning();
		if (!Post) return false;
		if (Post.IsOfficial) {
			if (Post.PublishAt.getTime() < Date.now() - 2 * 86_400_000 || (Post.ExpiresAt && Post.ExpiresAt <= new Date())) return true;
			const [Community] = await Connection.select({ Name: Tables.Communities.Name }).from(Tables.Communities).where(and(eq(Tables.Communities.Id, Post.CommunityId), isNull(Tables.Communities.DeletedAt)));
			if (!Community) return true;
			await TellAudience(Connection, Post, { Template: Post.Priority === "urgent" ? "Urgent from {community}: {title}" : "New announcement in {community}: {title}", GroupKey: `announcement:${Post.Id}` }, Community.Name, Post.AuthorId);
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
	if (Post.Entrance) throw new AppError("This announcement is only for one entrance, so it cannot be shared.", "forbidden");
	if (Input.CommunityId === Post.CommunityId) throw new AppError("Choose another community. This post is already here.", "invalid", "CommunityId");
	await RequireWriter(Actor, Input.CommunityId);
	await RateLimit(`post:${Actor.Id}`, 20, 3600);
	const [Earlier] = await Db.select({ Id: Posts.Id }).from(Posts).where(and(eq(Posts.AuthorId, Actor.Id), eq(Posts.CommunityId, Input.CommunityId), eq(Posts.SharedPostId, Post.Id), isNull(Posts.DeletedAt))).limit(1);
	if (Earlier) throw new AppError("You already shared this post there.", "conflict");
	const [Row] = await Db.insert(Posts).values({ CommunityId: Input.CommunityId, AuthorId: Actor.Id, Category: Post.IsOfficial || Post.Category === "poll" ? "news" : Post.Category, Body: Input.Note, Language: Input.Note ? DetectLanguage(Input.Note, Actor.Language) : Post.Language, SharedPostId: Post.Id, NotifiedAt: new Date() }).returning({ Id: Posts.Id });
	await Db.insert(Tables.PostFollows).values({ PostId: Row!.Id, UserId: Actor.Id });
	return { Id: Row!.Id };
}

export async function MarkAnnouncement(Actor: Viewer, PostId: string, IsAcknowledged: boolean, Seen?: string) {
	const { Post, IsMine } = await FindPost(Actor, PostId);
	if (!Post.IsOfficial) return;
	const Inserted = await Db.transaction(async (Connection) => {
		const [Current] = await Connection.select().from(Posts).where(eq(Posts.Id, Post.Id)).for("share");
		if (Seen !== undefined) {
			const State = ReadState(Current!, await LoadFiles(Connection, Post.Id));
			if (VersionOf(State) !== Seen) {
				if (!IsAcknowledged) return null;
				throw new AppError("This notice has changed. Read the new text and confirm it again.", "changed", undefined, undefined, { Version: VersionOf(State), Current: State });
			}
		}
		const Rows = await Connection.insert(Tables.AnnouncementReads).values({ PostId: Post.Id, UserId: Actor.Id, AcknowledgedAt: IsAcknowledged ? new Date() : null }).onConflictDoNothing().returning({ Id: Tables.AnnouncementReads.PostId });
		if (Rows.length === 0 && IsAcknowledged) await Connection.update(Tables.AnnouncementReads).set({ AcknowledgedAt: new Date() }).where(and(eq(Tables.AnnouncementReads.PostId, Post.Id), eq(Tables.AnnouncementReads.UserId, Actor.Id), isNull(Tables.AnnouncementReads.AcknowledgedAt)));
		return Rows;
	});
	if (!Inserted) return;
	await MarkOpened(Actor, `/p/${Post.Id}`);
	if (Inserted.length > 0 && !IsMine) await Track("announcement_viewed", Actor, Post.CommunityId, true);
}

export async function CountAnnouncementReads(Actor: Viewer, PostId: string) {
	const { Post, IsStaff } = await FindPost(Actor, PostId);
	if (!Post.IsOfficial || !IsStaff) return null;
	const Found = await Db.execute<{ total: number; read: number; confirmed: number }>(sql`
		select count(*)::int as total, count(r.user_id)::int as read, count(r.acknowledged_at)::int as confirmed
		from posts join memberships m on ${InAudience(sql`m`, sql`posts`)} left join announcement_reads r on r.post_id = posts.id and r.user_id = m.user_id where posts.id = ${Post.Id}`);
	const Row = Found.rows[0]!;
	return { Members: Row.total, Read: Row.read, Acknowledged: Row.confirmed, RemindedAt: Post.RemindedAt, CanRemind: !Post.EventId && (Post.Priority === "normal" ? Row.read : Row.confirmed) < Row.total && !(Post.ExpiresAt && Post.ExpiresAt <= new Date()) && !(Post.RemindedAt && Post.RemindedAt.getTime() > Date.now() - 86_400_000) };
}

export async function ListScheduled(Actor: Viewer, CommunityId: string) {
	await RequireMember(Actor, CommunityId, "moderator");
	return Db.select({ Id: Posts.Id, Title: Posts.Title, PublishAt: Posts.PublishAt, Priority: Posts.Priority }).from(Posts).where(and(eq(Posts.CommunityId, CommunityId), eq(Posts.IsOfficial, true), sql`${Posts.PublishAt} > now()`, isNull(Posts.DeletedAt), isNull(Posts.RemovedAt))).orderBy(asc(Posts.PublishAt)).limit(50);
}
