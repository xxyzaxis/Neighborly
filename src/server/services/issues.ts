import "server-only";

import { and, asc, count, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import { z } from "zod";

import { IssueCategories, IssueStatuses } from "@/lib/catalog";

import { Audit, Track } from "../audit";
import { Db, Tables } from "../db";
import { AppError } from "../errors";
import { AttachMedia } from "../media";
import { ListMemberIds, Notify } from "../notify";
import { FindMembership, HasRole, RequireGoodStanding, RequireMember, RequireWriter } from "../permissions";
import { RateLimit } from "../ratelimit";
import type { Viewer } from "../session";
import { IsReadablePost, ParseId } from "./listings";
import { CreateCompanionPost } from "./spine";

const { Issues, IssueUpdates, Posts, PostMedia, Communities, user } = Tables;
type Status = keyof typeof IssueStatuses;

const Input = z.object({
	Title: z.string().trim().min(3, "Say in a few words what is wrong.").max(100, "Keep the title under 100 characters."),
	Description: z.string().trim().max(3000, "Keep the description under 3,000 characters.").default(""),
	Category: z.enum(Object.keys(IssueCategories) as [keyof typeof IssueCategories], "Choose a category."),
	Location: z.string().trim().min(3, "Say where it is, so others can find it.").max(120, "Keep the place under 120 characters."),
	Lat: z.number().min(-90).max(90).nullable().default(null),
	Lng: z.number().min(-180).max(180).nullable().default(null),
	MediaIds: z.array(z.uuid()).max(4, "Add up to 4 photos.").transform((Ids) => [...new Set(Ids)]).default([]),
});
export type IssueInput = z.input<typeof Input>;

const Filter = z.object({
	CommunityIds: z.array(z.uuid()).max(200),
	State: z.enum(["open", "closed"]).catch("open").default("open"),
	Category: z.enum(Object.keys(IssueCategories) as [keyof typeof IssueCategories]).optional().catch(undefined),
	Page: z.number().int().min(1).max(200).catch(1).default(1),
});

const Fields = {
	Id: Issues.Id,
	Title: Issues.Title,
	Category: Issues.Category,
	Location: Issues.Location,
	Lat: Issues.Lat,
	Lng: Issues.Lng,
	Status: Issues.Status,
	ForwardedTo: Issues.ForwardedTo,
	CreatedAt: Issues.CreatedAt,
	CommunityName: Communities.Name,
	CoverId: sql<string | null>`(select media_id from post_media where post_id = ${Posts.Id} order by position limit 1)`,
	ChangedAt: sql<string>`(select max(u.created_at) from issue_updates u where u.issue_id = ${Issues.Id})`,
};

function Readable(Actor: Viewer) {
	return and(
		isNull(Issues.RemovedAt),
		IsReadablePost(Actor.Id),
		sql`(not exists (select 1 from blocks where (blocker_id = ${Actor.Id} and blocked_id = ${Issues.ReporterId}) or (blocker_id = ${Issues.ReporterId} and blocked_id = ${Actor.Id})) or exists (select 1 from memberships s where s.community_id = ${Issues.CommunityId} and s.user_id = ${Actor.Id} and s.status = 'active' and s.role <> 'member'))`,
	);
}

export type IssueRow = Awaited<ReturnType<typeof ListIssues>>["Items"][number];

export async function ListIssues(Actor: Viewer, Raw: z.input<typeof Filter>) {
	const Query = Filter.parse(Raw);
	if (Query.CommunityIds.length === 0) return { Items: [], HasMore: false, OpenCount: 0, ClosedCount: 0 };
	const Scope = and(Readable(Actor), inArray(Issues.CommunityId, Query.CommunityIds), Query.Category ? eq(Issues.Category, Query.Category) : undefined);
	const Closed: Status[] = ["resolved", "declined"];
	const Open: Status[] = ["submitted", "reviewed", "forwarded"];
	const [Rows, Counts] = await Promise.all([
		Db.select(Fields)
			.from(Issues)
			.innerJoin(Posts, eq(Posts.IssueId, Issues.Id))
			.innerJoin(Communities, eq(Communities.Id, Issues.CommunityId))
			.where(and(Scope, inArray(Issues.Status, Query.State === "open" ? Open : Closed)))
			.orderBy(desc(Issues.CreatedAt), desc(Issues.Id))
			.limit(31)
			.offset((Query.Page - 1) * 30),
		Db.select({ IsClosed: sql<boolean>`${Issues.Status} in ('resolved', 'declined')`, Total: count() }).from(Issues).innerJoin(Posts, eq(Posts.IssueId, Issues.Id)).where(Scope).groupBy(sql`1`),
	]);
	return { Items: Rows.slice(0, 30).map((Row) => ({ ...Row, ChangedAt: new Date(Row.ChangedAt ?? Row.CreatedAt) })), HasMore: Rows.length > 30, OpenCount: Counts.find((Row) => !Row.IsClosed)?.Total ?? 0, ClosedCount: Counts.find((Row) => Row.IsClosed)?.Total ?? 0 };
}

export async function GetIssue(Actor: Viewer, RawId: string) {
	const Id = ParseId(RawId);
	const [Row] = await Db.select({ ...Fields, Description: Issues.Description, CommunityId: Issues.CommunityId, ReporterId: Issues.ReporterId, ReporterName: user.name, ResolvedAt: Issues.ResolvedAt, PostId: Posts.Id })
		.from(Issues)
		.innerJoin(Posts, eq(Posts.IssueId, Issues.Id))
		.innerJoin(Communities, eq(Communities.Id, Issues.CommunityId))
		.leftJoin(user, eq(user.id, Issues.ReporterId))
		.where(and(eq(Issues.Id, Id), Readable(Actor)));
	if (!Row) throw new AppError("Not found.", "not_found");
	const [Images, Updates, Seat] = await Promise.all([
		Db.select({ Id: PostMedia.MediaId, Width: Tables.Media.Width, Height: Tables.Media.Height }).from(PostMedia).innerJoin(Tables.Media, eq(Tables.Media.Id, PostMedia.MediaId)).where(eq(PostMedia.PostId, Row.PostId)).orderBy(asc(PostMedia.Position)),
		Db.select({ Id: IssueUpdates.Id, Status: IssueUpdates.Status, Note: IssueUpdates.Note, CreatedAt: IssueUpdates.CreatedAt, ActorId: IssueUpdates.ActorId, ActorName: user.name }).from(IssueUpdates).leftJoin(user, eq(user.id, IssueUpdates.ActorId)).where(eq(IssueUpdates.IssueId, Id)).orderBy(asc(IssueUpdates.CreatedAt)).limit(100),
		FindMembership(Actor.Id, Row.CommunityId),
	]);
	const { ReporterId, ...Issue } = Row;
	return { ...Issue, IsMine: ReporterId === Actor.Id, ReporterId, CanManage: Seat !== null && HasRole(Seat.Membership.Role, "moderator"), Images, Updates: Updates.map(({ ActorId, ...Update }) => ({ ...Update, IsReporter: ActorId !== null && ActorId === ReporterId })) };
}

export async function FindSimilarIssues(Actor: Viewer, RawCommunityId: string, Text: string, Category?: string) {
	const CommunityId = ParseId(RawCommunityId);
	await RequireMember(Actor, CommunityId);
	const Query = z.string().trim().max(240).parse(Text);
	if (Query.length < 4) return [];
	await RateLimit(`issue-similar:${Actor.Id}`, 120, 600);
	const Score = sql<number>`greatest(similarity(unaccent(${Issues.Title} || ' ' || ${Issues.Location}), unaccent(${Query})), word_similarity(unaccent(${Issues.Title}), unaccent(${Query}))) + case when ${Issues.Category} = ${Category ?? ""} then 0.08 else 0 end`;
	return Db.select({ Id: Issues.Id, Title: Issues.Title, Location: Issues.Location, Status: Issues.Status, CreatedAt: Issues.CreatedAt })
		.from(Issues)
		.innerJoin(Posts, eq(Posts.IssueId, Issues.Id))
		.where(and(Readable(Actor), eq(Issues.CommunityId, CommunityId), inArray(Issues.Status, ["submitted", "reviewed", "forwarded"]), sql`${Score} > 0.34`))
		.orderBy(desc(Score))
		.limit(3);
}

export async function CreateIssue(Actor: Viewer, Raw: IssueInput & { CommunityId: string }) {
	const CommunityId = ParseId(Raw.CommunityId);
	await RequireWriter(Actor, CommunityId);
	const { MediaIds, ...Values } = Input.parse(Raw);
	if ((Values.Lat === null) !== (Values.Lng === null)) throw new AppError("Choose the place on the map again.");
	await RateLimit(`issue:${Actor.Id}`, 10, 86_400);
	const Round = (Value: number | null) => (Value === null ? null : Math.round(Value * 1000) / 1000);
	const Staff = await ListMemberIds(CommunityId, "moderator");
	const Issue = await Db.transaction(async (Work) => {
		const [Row] = await Work.insert(Issues).values({ ...Values, Lat: Round(Values.Lat), Lng: Round(Values.Lng), CommunityId, ReporterId: Actor.Id }).returning();
		await Work.insert(IssueUpdates).values({ IssueId: Row!.Id, ActorId: Actor.Id, Status: "submitted" });
		await AttachMedia(Actor, MediaIds, "community", CommunityId, Work);
		await CreateCompanionPost(Work, Actor, { CommunityId, Category: "issue", Title: Values.Title, Body: Values.Description, Area: Values.Location, IssueId: Row!.Id, MediaIds });
		await Notify(Staff, { Kind: "reply", Template: "{name} reported an issue: {title}", Params: { name: Actor.Name, title: Values.Title }, Href: `/issues/${Row!.Id}`, ActorId: Actor.Id, CommunityId }, Work);
		return Row!;
	});
	await Track("issue_created", Actor, CommunityId);
	return { Id: Issue.Id };
}

const Change = z.object({
	Status: z.enum(["reviewed", "forwarded", "resolved", "declined"], "Choose the new status."),
	Note: z.string().trim().max(1000, "Keep the note under 1,000 characters.").default(""),
	ForwardedTo: z.string().trim().max(100, "Keep the recipient under 100 characters.").default(""),
});

export async function UpdateIssueStatus(Actor: Viewer, RawId: string, Raw: z.input<typeof Change>) {
	const Values = Change.parse(Raw);
	RequireGoodStanding(Actor);
	const Issue = await GetIssue(Actor, RawId);
	if (!Issue.CanManage && !(Issue.IsMine && Values.Status === "resolved")) throw new AppError("You do not have permission to do that.", "forbidden");
	if (Values.Status === "forwarded" && !Values.ForwardedTo) throw new AppError("Say who you passed it to.", "invalid", "ForwardedTo");
	if (Values.Status === "declined" && !Values.Note) throw new AppError("Explain why this is being closed.", "invalid", "Note");
	await RateLimit(`issue-status:${Actor.Id}`, 60, 3600);
	await Db.transaction(async (Work) => {
		const [Current] = await Work.select().from(Issues).where(eq(Issues.Id, Issue.Id)).for("update");
		if (Current!.Status === Values.Status && !Values.Note && Values.ForwardedTo === Current!.ForwardedTo) throw new AppError("Nothing changed. Choose another status or write a note.");
		if (!Issue.CanManage && ["resolved", "declined"].includes(Current!.Status)) throw new AppError("This is already closed.", "conflict");
		await Work.update(Issues).set({ Status: Values.Status, ResolvedAt: Values.Status === "resolved" ? new Date() : null, ...(Values.Status === "forwarded" ? { ForwardedTo: Values.ForwardedTo } : {}) }).where(eq(Issues.Id, Issue.Id));
		await Work.insert(IssueUpdates).values({ IssueId: Issue.Id, ActorId: Actor.Id, Status: Values.Status, Note: Values.Note });
		const Followers = await Work.select({ UserId: Tables.PostFollows.UserId }).from(Tables.PostFollows).innerJoin(Tables.Memberships, and(eq(Tables.Memberships.UserId, Tables.PostFollows.UserId), eq(Tables.Memberships.CommunityId, Issue.CommunityId), eq(Tables.Memberships.Status, "active"))).where(eq(Tables.PostFollows.PostId, Issue.PostId)).limit(2000);
		const Details = { Kind: "reply" as const, Params: { title: Issue.Title, recipient: Values.ForwardedTo }, Href: `/issues/${Issue.Id}`, ActorId: Actor.Id, CommunityId: Issue.CommunityId };
		const Everyone = [...(Issue.ReporterId ? [Issue.ReporterId] : []), ...Followers.map((Row) => Row.UserId)];
		if (Values.Status === "reviewed") await Notify(Everyone, { ...Details, Template: "An administrator reviewed the report {title}." }, Work);
		else if (Values.Status === "forwarded") await Notify(Everyone, { ...Details, Template: "The report {title} was forwarded to {recipient}." }, Work);
		else if (Values.Status === "resolved") await Notify(Everyone, { ...Details, Template: "The report {title} is resolved." }, Work);
		else await Notify(Everyone, { ...Details, Template: "The report {title} was closed without action. The reason is in the timeline." }, Work);
		if (Issue.CanManage) await Audit(Actor.Id, "issue.status", { CommunityId: Issue.CommunityId, TargetType: "issue", TargetId: Issue.Id, Data: { From: Current!.Status, To: Values.Status } }, Work);
	});
	if (Values.Status === "resolved") await Track("issue_resolved", Actor, Issue.CommunityId, true);
}

export async function WithdrawIssue(Actor: Viewer, RawId: string) {
	const Issue = await GetIssue(Actor, RawId);
	if (!Issue.IsMine) throw new AppError("Not found.", "not_found");
	await Db.transaction(async (Work) => {
		const [Gone] = await Work.update(Issues).set({ RemovedAt: new Date() }).where(and(eq(Issues.Id, Issue.Id), eq(Issues.Status, "submitted"))).returning({ Id: Issues.Id });
		if (!Gone) throw new AppError("An administrator is already working with this report, so it stays on record.", "conflict");
		await Work.update(Posts).set({ DeletedAt: new Date() }).where(eq(Posts.IssueId, Issue.Id));
	});
}
