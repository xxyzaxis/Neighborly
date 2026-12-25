import "server-only";

import { and, asc, count, eq, inArray, isNull, sql } from "drizzle-orm";
import { z } from "zod";

import { DetectLanguage, Fold } from "@/features/feed/text";
import { PostHref, type CommentView } from "@/features/feed/types";

import { Track } from "../audit";
import { Db, Tables, type Executor } from "../db";
import { Env } from "../env";
import { AppError } from "../errors";
import { Notify } from "../notify";
import { HasRole, IsBlockedBetween, NotBlocked, RequireAuthor, RequireMember, RequireReader, RequireWriter } from "../permissions";
import { RateLimit } from "../ratelimit";
import type { Viewer } from "../session";
import { FindPost, ResolveMentions } from "./posts";

const { Comments, CommentHelpfuls, Posts } = Tables;
const PageSize = 20;
const ReplyLimit = 10;
const CommentText = z.string().trim().min(1, "Write something first.").max(4000, "Keep the comment under 4,000 characters.");
const IsId = (Value: string) => z.uuid().safeParse(Value).success;

type Row = { id: string; parent_id: string | null; depth: number; root: string; place: number; total: number };

export async function RecountComments(Connection: Executor, PostId: string) {
	await Connection.update(Posts).set({ CommentCount: sql`(select count(*) from comments where post_id = ${PostId} and deleted_at is null and removed_at is null)` }).where(eq(Posts.Id, PostId));
}

export async function LoadDiscussion(Actor: Viewer, PostId: string, Options: { After?: string | null; RootId?: string | null; FocusId?: string | null } = {}) {
	const { Post, Community, Membership, IsStaff } = await FindPost(Actor, PostId);
	const Own = Membership ? undefined : eq(Comments.AuthorId, Actor.Id);
	let HasEarlier = false;
	const RootId = Options.RootId && IsId(Options.RootId) ? Options.RootId : null;
	let From = Options.After && IsId(Options.After) ? sql`(created_at, id) > (select created_at, id from comments where id = ${Options.After})` : sql`true`;
	if (Options.FocusId && IsId(Options.FocusId)) {
		const Focus = await Db.execute<{ root: string; position: number }>(sql`
			with recursive up as (select id, parent_id, created_at from comments where id = ${Options.FocusId} and post_id = ${Post.Id} union all select c.id, c.parent_id, c.created_at from comments c join up on c.id = up.parent_id)
			select up.id as root, (select count(*)::int from comments c where c.post_id = ${Post.Id} and c.parent_id is null and (c.created_at, c.id) < (up.created_at, up.id)) as position from up where up.parent_id is null`);
		if (Focus.rows[0] && Focus.rows[0].position >= PageSize) {
			HasEarlier = true;
			From = sql`(created_at, id) >= (select created_at, id from comments where id = ${Focus.rows[0].root})`;
		}
	}
	const Roots = RootId
		? [{ id: RootId }]
		: (await Db.execute<{ id: string }>(sql`select id from comments where post_id = ${Post.Id} and parent_id is null and ${From} order by created_at, id limit ${PageSize + 1}`)).rows;
	const Page = Roots.slice(0, PageSize).map((Item) => Item.id);
	const Tree = Page.length === 0 ? [] : (await Db.execute<Row>(sql`
		with replies as (
			select c.id, c.parent_id, c.depth, c.created_at, coalesce(p.parent_id, p.id) as root from comments c join comments p on p.id = c.parent_id
			where c.post_id = ${Post.Id} and (p.id in ${Page} or p.parent_id in ${Page})
		), placed as (select *, row_number() over (partition by root order by created_at, id)::int as place, count(*) over (partition by root)::int as total from replies)
		select id, parent_id, depth, root, place, total from placed where place <= ${RootId || Options.FocusId ? 300 : ReplyLimit}`)).rows;
	const Ids = [...Page, ...Tree.map((Item) => Item.id)];
	const Rows = Ids.length === 0 ? [] : await Db.select({
		Comment: Comments,
		Author: { Id: Tables.user.id, Name: Tables.user.name, Image: Tables.user.image },
		Role: Tables.Memberships.Role,
		IsHelpful: sql<boolean>`exists (select 1 from comment_helpfuls where comment_id = ${Comments.Id} and user_id = ${Actor.Id})`,
		IsBlocked: sql<boolean>`not (${NotBlocked(Actor.Id, Comments.AuthorId)})`,
	})
		.from(Comments)
		.leftJoin(Tables.user, eq(Tables.user.id, Comments.AuthorId))
		.leftJoin(Tables.Memberships, and(eq(Tables.Memberships.UserId, Comments.AuthorId), eq(Tables.Memberships.CommunityId, Post.CommunityId), eq(Tables.Memberships.Status, "active")))
		.where(and(eq(Comments.PostId, Post.Id), inArray(Comments.Id, Ids), Own))
		.orderBy(asc(Comments.CreatedAt), asc(Comments.Id));
	const Mentions = await ResolveMentions(Post.CommunityId, Rows.map((Item) => Item.Comment.Body));
	const Build = (Item: (typeof Rows)[number]): CommentView | null => {
		const { Comment } = Item;
		const Replies = Rows.filter((Other) => Other.Comment.ParentId === Comment.Id).flatMap((Other) => Build(Other) ?? []);
		const State = Comment.DeletedAt ? "deleted" : Comment.RemovedAt ? "removed" : Item.IsBlocked ? "hidden" : "visible";
		if (State !== "visible" && Replies.length === 0) return null;
		const IsVisible = State === "visible";
		const Plain = IsVisible && Comment.Body.includes("@") ? Fold(Comment.Body) : "";
		const Threaded = Tree.find((Entry) => Entry.root === Comment.Id);
		return {
			Id: Comment.Id,
			ParentId: Comment.ParentId,
			Depth: Comment.Depth,
			State,
			Author: IsVisible ? Item.Author : null,
			Role: IsVisible ? Item.Role : null,
			Body: IsVisible ? Comment.Body : "",
			CanTranslate: IsVisible && Boolean(Env.ANTHROPIC_API_KEY) && DetectLanguage(Comment.Body, Actor.Language) !== Actor.Language,
			Mentions: Mentions.filter((Person) => Plain.includes(`@${Fold(Person.Name)}`)),
			HelpfulCount: Comment.HelpfulCount,
			IsHelpful: Item.IsHelpful,
			IsMine: Comment.AuthorId === Actor.Id,
			CreatedAt: Comment.CreatedAt,
			EditedAt: Comment.EditedAt,
			Replies,
			HiddenReplies: Membership && Comment.Depth === 0 && Threaded ? Threaded.total - Tree.filter((Entry) => Entry.root === Comment.Id).length : 0,
		};
	};
	const [Totals] = await Db.select({ All: count(), Answers: sql<number>`(count(*) filter (where ${Comments.ParentId} is null and ${Comments.AuthorId} is distinct from ${Post.AuthorId}))::int` }).from(Comments).where(and(eq(Comments.PostId, Post.Id), isNull(Comments.DeletedAt), isNull(Comments.RemovedAt), NotBlocked(Actor.Id, Comments.AuthorId), Own));
	const IsRestricted = Boolean(Membership?.RestrictedUntil && Membership.RestrictedUntil > new Date());
	return {
		PostId: Post.Id,
		CommunityId: Post.CommunityId,
		CommunityName: Community.Name,
		Category: Post.Category,
		Total: Totals!.All,
		Answers: Totals!.Answers,
		IsLocked: Post.LockedAt !== null,
		CommentsEnabled: Post.CommentsEnabled,
		IsRestricted,
		HasLeft: Membership === null,
		CanWrite: Post.CommentsEnabled && Membership !== null && (!Post.LockedAt || IsStaff) && !IsRestricted && !(Actor.SuspendedUntil && Actor.SuspendedUntil > new Date()) && Actor.EmailVerified && (!Community.RequiresVerification || Boolean(Membership.VerifiedAt) || IsStaff),
		CanSummarize: Boolean(Env.ANTHROPIC_API_KEY) && Membership !== null && Post.CommentCount >= 8,
		IsStaff,
		IsPostMine: Post.AuthorId === Actor.Id,
		Comments: Rows.filter((Item) => Item.Comment.ParentId === null || (!Membership && !Rows.some((Other) => Other.Comment.Id === Item.Comment.ParentId))).flatMap((Item) => Build(Item) ?? []),
		HasEarlier,
		Next: Roots.length > PageSize ? Page[PageSize - 1]! : null,
	};
}

export async function AddComment(Actor: Viewer, PostId: string, Raw: { Body: string; ParentId?: string | null }) {
	const Body = CommentText.parse(Raw.Body);
	const { Post, IsStaff } = await FindPost(Actor, PostId);
	await RequireWriter(Actor, Post.CommunityId);
	await RateLimit(`comment:${Actor.Id}`, 60, 3600);
	const Outcome = await Db.transaction(async (Connection) => {
		const [Current] = await Connection.select().from(Posts).where(eq(Posts.Id, Post.Id)).for("update");
		if (!Current || Current.DeletedAt || Current.RemovedAt) throw new AppError("Not found.", "not_found");
		if (!Current.CommentsEnabled) throw new AppError("Comments are turned off for this post.", "forbidden");
		if (Current.LockedAt && !IsStaff) throw new AppError("This discussion is locked.", "forbidden");
		const [Parent] = Raw.ParentId && IsId(Raw.ParentId) ? await Connection.select().from(Comments).where(and(eq(Comments.Id, Raw.ParentId), eq(Comments.PostId, Post.Id))) : [];
		if (Raw.ParentId && (!Parent || Parent.DeletedAt || Parent.RemovedAt || (Parent.AuthorId && (await IsBlockedBetween(Actor.Id, Parent.AuthorId))))) throw new AppError("The comment you are replying to is no longer available.", "conflict");
		const [Repeat] = await Connection.select({ Id: Comments.Id }).from(Comments).where(and(eq(Comments.PostId, Post.Id), eq(Comments.AuthorId, Actor.Id), eq(Comments.Body, Body), isNull(Comments.DeletedAt), sql`${Comments.CreatedAt} > now() - interval '30 seconds'`));
		if (Repeat) throw new AppError("You already posted this a moment ago.", "conflict");
		const [Created] = await Connection.insert(Comments).values({ PostId: Post.Id, AuthorId: Actor.Id, Body, ParentId: Parent ? (Parent.Depth >= 2 ? Parent.ParentId : Parent.Id) : null, Depth: Parent ? Math.min(Parent.Depth + 1, 2) : 0 }).returning();
		await RecountComments(Connection, Post.Id);
		await Connection.update(Posts).set({ LastActivityAt: new Date() }).where(eq(Posts.Id, Post.Id));
		await Connection.insert(Tables.PostFollows).values({ PostId: Post.Id, UserId: Actor.Id }).onConflictDoNothing();
		return { Comment: Created!, Parent };
	});
	const { Comment, Parent } = Outcome;
	const Active = (Ids: string[]) => Ids.length === 0 ? Promise.resolve([]) : Db.select({ Id: Tables.Memberships.UserId }).from(Tables.Memberships).where(and(eq(Tables.Memberships.CommunityId, Post.CommunityId), eq(Tables.Memberships.Status, "active"), inArray(Tables.Memberships.UserId, Ids))).then((Found) => Found.map((Item) => Item.Id));
	const Mentioned = (await ResolveMentions(Post.CommunityId, [Body])).slice(0, 10).map((Person) => Person.Id);
	const Replied = Parent?.AuthorId && !Mentioned.includes(Parent.AuthorId) ? await Active([Parent.AuthorId]) : [];
	const Followers = await Db.select({ Id: Tables.PostFollows.UserId }).from(Tables.PostFollows).innerJoin(Tables.Memberships, and(eq(Tables.Memberships.UserId, Tables.PostFollows.UserId), eq(Tables.Memberships.CommunityId, Post.CommunityId), eq(Tables.Memberships.Status, "active"))).where(eq(Tables.PostFollows.PostId, Post.Id));
	const Watching = Followers.map((Item) => Item.Id).filter((Id) => !Mentioned.includes(Id) && !Replied.includes(Id));
	const Title = (Post.Title || Post.Body).replace(/\s+/g, " ").slice(0, 80);
	const Common = { Href: `${PostHref(Post)}#comment-${Comment.Id}`, ActorId: Actor.Id, CommunityId: Post.CommunityId };
	await Notify(Mentioned, { ...Common, Kind: "mention", Template: "{name} mentioned you in a comment", Params: { name: Actor.Name } });
	await Notify(Replied, { ...Common, Kind: "reply", Template: "{name} replied to your comment on {title}", Params: { name: Actor.Name, title: Title } });
	await Notify(Watching.filter((Id) => Id === Post.AuthorId), { ...Common, Kind: "reply", Template: "{name} commented on your post: {title}", Params: { name: Actor.Name, title: Title }, GroupKey: `comments:${Post.Id}` });
	await Notify(Watching.filter((Id) => Id !== Post.AuthorId), { ...Common, Kind: "reply", Template: "{name} commented in a discussion you follow: {title}", Params: { name: Actor.Name, title: Title }, GroupKey: `comments:${Post.Id}` });
	await Track(Post.Category === "question" && Post.AuthorId !== Actor.Id && !Parent ? "question_answered" : "comment_created", Actor, Post.CommunityId, Post.AuthorId !== Actor.Id);
	return { Id: Comment.Id };
}

async function FindOwnComment(Actor: Viewer, CommentId: string) {
	const [Row] = IsId(CommentId) ? await Db.select({ Comment: Comments, Post: Posts }).from(Comments).innerJoin(Posts, eq(Posts.Id, Comments.PostId)).where(eq(Comments.Id, CommentId)) : [];
	if (!Row || Row.Comment.RemovedAt) throw new AppError("Not found.", "not_found");
	const Reader = await RequireReader(Actor, { CommunityId: Row.Post.CommunityId, AuthorId: Row.Comment.AuthorId });
	if (!Reader.IsOwn) throw new AppError("You do not have permission to do that.", "forbidden");
	return { ...Row, IsMember: Reader.IsMember, IsStaff: Reader.Membership !== null && HasRole(Reader.Membership.Role, "moderator") };
}

async function FindComment(Actor: Viewer, CommentId: string) {
	const [Comment] = IsId(CommentId) ? await Db.select().from(Comments).where(eq(Comments.Id, CommentId)) : [];
	if (!Comment || Comment.RemovedAt) throw new AppError("Not found.", "not_found");
	return { Comment, ...(await FindPost(Actor, Comment.PostId)) };
}

export async function EditComment(Actor: Viewer, CommentId: string, Text: string) {
	const Body = CommentText.parse(Text);
	const { Comment, Post, IsStaff } = await FindOwnComment(Actor, CommentId);
	if (Comment.DeletedAt) throw new AppError("Not found.", "not_found");
	await RequireAuthor(Actor, { CommunityId: Post.CommunityId, AuthorId: Comment.AuthorId });
	if (Post.LockedAt && !IsStaff) throw new AppError("This discussion is locked.", "forbidden");
	await RateLimit(`comment-edit:${Actor.Id}`, 60, 3600);
	await Db.update(Comments).set({ Body, EditedAt: new Date() }).where(eq(Comments.Id, Comment.Id));
}

export async function DeleteComment(Actor: Viewer, CommentId: string, IsOn = true) {
	const { Comment, Post } = await FindOwnComment(Actor, CommentId);
	if (IsOn === Boolean(Comment.DeletedAt)) return;
	if (!IsOn) {
		await RequireAuthor(Actor, { CommunityId: Post.CommunityId, AuthorId: Comment.AuthorId });
		if (Comment.DeletedAt!.getTime() < Date.now() - 600_000) throw new AppError("It is too late to bring this back.", "conflict");
	}
	await Db.transaction(async (Connection) => {
		await Connection.select({ Id: Posts.Id }).from(Posts).where(eq(Posts.Id, Post.Id)).for("update");
		await Connection.update(Comments).set({ DeletedAt: IsOn ? new Date() : null }).where(eq(Comments.Id, Comment.Id));
		await RecountComments(Connection, Post.Id);
	});
}

export async function MarkHelpful(Actor: Viewer, CommentId: string, IsOn: boolean) {
	const { Comment, Post } = await FindComment(Actor, CommentId);
	if (Comment.DeletedAt) throw new AppError("Not found.", "not_found");
	if (Comment.AuthorId === Actor.Id) throw new AppError("You cannot mark your own comment as helpful.");
	if (Comment.AuthorId && (await IsBlockedBetween(Actor.Id, Comment.AuthorId))) throw new AppError("Not found.", "not_found");
	await RequireWriter(Actor, Post.CommunityId);
	await RateLimit(`react:${Actor.Id}`, 200, 3600);
	await Db.transaction(async (Connection) => {
		await Connection.select({ Id: Comments.Id }).from(Comments).where(eq(Comments.Id, Comment.Id)).for("update");
		if (IsOn) await Connection.insert(CommentHelpfuls).values({ CommentId: Comment.Id, UserId: Actor.Id }).onConflictDoNothing();
		else await Connection.delete(CommentHelpfuls).where(and(eq(CommentHelpfuls.CommentId, Comment.Id), eq(CommentHelpfuls.UserId, Actor.Id)));
		await Connection.update(Comments).set({ HelpfulCount: sql`(select count(*) from comment_helpfuls where comment_id = ${Comment.Id})` }).where(eq(Comments.Id, Comment.Id));
	});
}

export async function SuggestMembers(Actor: Viewer, CommunityId: string, Prefix: string) {
	await RequireMember(Actor, CommunityId);
	const Plain = Fold(Prefix.trim()).replace(/[%_\\]/g, "").slice(0, 40);
	if (!Plain) return [];
	return Db.select({ Id: Tables.user.id, Name: Tables.user.name, Image: Tables.user.image })
		.from(Tables.Memberships)
		.innerJoin(Tables.user, eq(Tables.user.id, Tables.Memberships.UserId))
		.where(and(eq(Tables.Memberships.CommunityId, CommunityId), eq(Tables.Memberships.Status, "active"), sql`${Tables.user.id} <> ${Actor.Id}`, sql`(fold(${Tables.user.name}) like ${`${Plain}%`} or fold(${Tables.user.name}) like ${`% ${Plain}%`})`, NotBlocked(Actor.Id, Tables.user.id)))
		.orderBy(asc(Tables.user.name))
		.limit(6);
}
