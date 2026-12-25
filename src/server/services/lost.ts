import "server-only";

import { and, asc, desc, eq, inArray, isNotNull, isNull, ne, sql } from "drizzle-orm";
import { z } from "zod";

import { Track } from "../audit";
import { Db, Tables, type Transaction } from "../db";
import { AppError } from "../errors";
import { AttachMedia } from "../media";
import { Notify } from "../notify";
import { NotBlocked, RequireGoodStanding, RequireWriter } from "../permissions";
import { RateLimit } from "../ratelimit";
import type { Viewer } from "../session";
import { IsReadablePost, MatchesText, ParseId } from "./listings";
import { CreateCompanionPost, UpdateCompanionPost } from "./spine";

const { LostItems, Posts, PostMedia, Communities, user } = Tables;

const Input = z.object({
	Kind: z.enum(["lost", "found"]),
	Subject: z.enum(["pet", "item"]),
	Title: z.string().trim().min(3, "Say in a few words what it is.").max(100, "Keep the title under 100 characters."),
	Description: z.string().trim().max(3000, "Keep the description under 3,000 characters.").default(""),
	Area: z.string().trim().min(2, "Say roughly where, for example near the playground.").max(100, "Keep the area under 100 characters."),
	SeenAt: z.coerce.date("Choose the day and time.").nullable().default(null),
	MediaIds: z.array(z.uuid()).max(6, "Add up to 6 photos.").transform((Ids) => [...new Set(Ids)]).default([]),
});
export type LostInput = z.input<typeof Input>;

function Parse(Raw: unknown) {
	const Values = Input.parse(Raw);
	if (Values.SeenAt && Values.SeenAt.getTime() > Date.now() + 300_000) throw new AppError("The time cannot be in the future.", "invalid", "SeenAt");
	return Values;
}

const Filter = z.object({
	CommunityIds: z.array(z.uuid()).max(200),
	Kind: z.enum(["lost", "found"]).optional().catch(undefined),
	Subject: z.enum(["pet", "item"]).optional().catch(undefined),
	IsResolved: z.boolean().default(false),
	Query: z.string().trim().max(80).optional().catch(undefined),
	Limit: z.number().int().min(1).max(60).default(30),
});

const Fields = {
	Id: LostItems.Id,
	Kind: LostItems.Kind,
	Subject: LostItems.Subject,
	Title: LostItems.Title,
	Area: LostItems.Area,
	SeenAt: LostItems.SeenAt,
	ResolvedAt: LostItems.ResolvedAt,
	CreatedAt: LostItems.CreatedAt,
	Description: Posts.Body,
	AuthorId: LostItems.AuthorId,
	AuthorName: user.name,
	CommunityId: LostItems.CommunityId,
	CommunityName: Communities.Name,
	PostId: Posts.Id,
	CommentCount: Posts.CommentCount,
	CoverId: sql<string | null>`(select media_id from post_media where post_id = ${Posts.Id} order by position limit 1)`,
};

function SelectLost() {
	return Db.select(Fields).from(LostItems).innerJoin(Posts, eq(Posts.LostItemId, LostItems.Id)).innerJoin(user, eq(user.id, LostItems.AuthorId)).innerJoin(Communities, eq(Communities.Id, LostItems.CommunityId)).$dynamic();
}

export type LostRow = Awaited<ReturnType<typeof ListLost>>[number];

export async function ListLost(Actor: Viewer, Raw: z.input<typeof Filter>) {
	const Query = Filter.parse(Raw);
	if (Query.CommunityIds.length === 0) return [];
	return SelectLost()
		.where(
			and(
				IsReadablePost(Actor.Id),
				NotBlocked(Actor.Id, LostItems.AuthorId),
				inArray(LostItems.CommunityId, Query.CommunityIds),
				Query.IsResolved ? isNotNull(LostItems.ResolvedAt) : isNull(LostItems.ResolvedAt),
				Query.Kind ? eq(LostItems.Kind, Query.Kind) : undefined,
				Query.Subject ? eq(LostItems.Subject, Query.Subject) : undefined,
				Query.Query ? MatchesText(Query.Query, LostItems.Title, sql`${Posts.Body} || ' ' || ${LostItems.Area}`) : undefined,
			),
		)
		.orderBy(desc(Query.IsResolved ? LostItems.ResolvedAt : LostItems.CreatedAt))
		.limit(Query.Limit);
}

export async function GetLost(Actor: Viewer, RawId: string) {
	const Id = ParseId(RawId);
	const [Row] = await SelectLost().where(and(eq(LostItems.Id, Id), IsReadablePost(Actor.Id), NotBlocked(Actor.Id, LostItems.AuthorId)));
	if (!Row) throw new AppError("Not found.", "not_found");
	const Text = `${Row.Title} ${Row.Description}`.slice(0, 400);
	const Likeness = sql<number>`similarity(unaccent(${LostItems.Title} || ' ' || ${Posts.Body} || ' ' || ${LostItems.Area}), unaccent(${`${Text} ${Row.Area}`}))`;
	const [Images, Matches] = await Promise.all([
		Db.select({ Id: PostMedia.MediaId, Width: Tables.Media.Width, Height: Tables.Media.Height }).from(PostMedia).innerJoin(Tables.Media, eq(Tables.Media.Id, PostMedia.MediaId)).where(eq(PostMedia.PostId, Row.PostId)).orderBy(asc(PostMedia.Position)),
		Row.ResolvedAt
			? []
			: SelectLost()
					.where(and(IsReadablePost(Actor.Id), NotBlocked(Actor.Id, LostItems.AuthorId), ne(LostItems.Id, Id), ne(LostItems.AuthorId, Row.AuthorId), eq(LostItems.Subject, Row.Subject), eq(LostItems.Kind, Row.Kind === "lost" ? "found" : "lost"), isNull(LostItems.ResolvedAt), sql`${LostItems.CreatedAt} > now() - interval '60 days'`, sql`${Likeness} > 0.12`))
					.orderBy(desc(Likeness))
					.limit(3),
	]);
	return { ...Row, Images, Matches, IsMine: Row.AuthorId === Actor.Id };
}

async function LinkMedia(Work: Transaction, Actor: Viewer, PostId: string, CommunityId: string, MediaIds: string[]) {
	await AttachMedia(Actor, MediaIds, "community", CommunityId, Work);
	await Work.delete(PostMedia).where(eq(PostMedia.PostId, PostId));
	if (MediaIds.length > 0) await Work.insert(PostMedia).values(MediaIds.map((MediaId, Position) => ({ PostId, MediaId, Position })));
}

export async function CreateLost(Actor: Viewer, Raw: LostInput & { CommunityId: string }) {
	const CommunityId = ParseId(Raw.CommunityId);
	await RequireWriter(Actor, CommunityId);
	const { MediaIds, Description, ...Values } = Parse(Raw);
	await RateLimit(`lost:${Actor.Id}`, 10, 86_400);
	const Item = await Db.transaction(async (Work) => {
		const [Row] = await Work.insert(LostItems).values({ ...Values, CommunityId, AuthorId: Actor.Id }).returning();
		const Post = await CreateCompanionPost(Work, Actor, { CommunityId, Category: "lost_found", Title: Values.Title, Body: Description, Area: Values.Area, LostItemId: Row!.Id });
		await LinkMedia(Work, Actor, Post.Id, CommunityId, MediaIds);
		return Row!;
	});
	await Track("lost_created", Actor, CommunityId);
	return { Id: Item.Id };
}

async function LockOwn(Work: Transaction, Actor: Viewer, RawId: string) {
	const [Row] = await Work.select({ Item: LostItems, PostId: Posts.Id })
		.from(LostItems)
		.innerJoin(Posts, eq(Posts.LostItemId, LostItems.Id))
		.where(and(eq(LostItems.Id, ParseId(RawId)), eq(LostItems.AuthorId, Actor.Id), isNull(Posts.RemovedAt), isNull(Posts.DeletedAt)))
		.for("update", { of: LostItems });
	if (!Row) throw new AppError("Not found.", "not_found");
	return { ...Row.Item, PostId: Row.PostId };
}

export async function UpdateLost(Actor: Viewer, Id: string, Raw: LostInput) {
	const { MediaIds, Description, ...Values } = Parse(Raw);
	await RateLimit(`lost-step:${Actor.Id}`, 60, 3600);
	await Db.transaction(async (Work) => {
		const Current = await LockOwn(Work, Actor, Id);
		await RequireWriter(Actor, Current.CommunityId);
		await Work.update(LostItems).set(Values).where(eq(LostItems.Id, Current.Id));
		await UpdateCompanionPost(Work, { LostItemId: Current.Id }, { Title: Values.Title, Body: Description, Area: Values.Area });
		await LinkMedia(Work, Actor, Current.PostId, Current.CommunityId, MediaIds);
	});
	return { Id };
}

export async function SetLostResolved(Actor: Viewer, Id: string, IsResolved: boolean) {
	RequireGoodStanding(Actor);
	await RateLimit(`lost-step:${Actor.Id}`, 60, 3600);
	const Item = await Db.transaction(async (Work) => {
		const Current = await LockOwn(Work, Actor, Id);
		if (Boolean(Current.ResolvedAt) === IsResolved) return null;
		await Work.update(LostItems).set({ ResolvedAt: IsResolved ? new Date() : null }).where(eq(LostItems.Id, Current.Id));
		if (IsResolved) {
			const Followers = await Work.select({ UserId: Tables.PostFollows.UserId }).from(Tables.PostFollows).innerJoin(Tables.Memberships, and(eq(Tables.Memberships.UserId, Tables.PostFollows.UserId), eq(Tables.Memberships.CommunityId, Current.CommunityId), eq(Tables.Memberships.Status, "active"))).where(eq(Tables.PostFollows.PostId, Current.PostId)).limit(2000);
			await Notify(Followers.map((Row) => Row.UserId), { Kind: "reply", Template: "Good news: {title} is back where it belongs.", Params: { title: Current.Title }, Href: `/lost/${Current.Id}`, ActorId: Actor.Id, CommunityId: Current.CommunityId }, Work);
		}
		return Current;
	});
	if (Item && IsResolved) await Track("lost_resolved", Actor, Item.CommunityId, true);
}

export async function DeleteLost(Actor: Viewer, Id: string) {
	await Db.transaction(async (Work) => {
		const Current = await LockOwn(Work, Actor, Id);
		await UpdateCompanionPost(Work, { LostItemId: Current.Id }, { DeletedAt: new Date() });
	});
}
