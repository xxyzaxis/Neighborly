import "server-only";

import { and, asc, count, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import { z } from "zod";

import { IssueCategories, IssueStatuses } from "@/lib/catalog";
import { AddDays, Today } from "@/lib/zoned";

import { Audit, Track } from "../audit";
import { Db, Tables } from "../db";
import { AppError } from "../errors";
import { AttachMedia } from "../media";
import { ListMemberIds, Notify } from "../notify";
import { FindMembership, HasRole, NotBlocked, RequireGoodStanding, RequireMember, RequireWriter } from "../permissions";
import { RateLimit } from "../ratelimit";
import type { Viewer } from "../session";
import { RequireUnchanged, type Base } from "../versions";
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
	Show: z.enum(["overdue", "mine"]).optional().catch(undefined),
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

const RunsIt = (Actor: Viewer) => sql<boolean>`exists (select 1 from memberships s where s.community_id = ${Issues.CommunityId} and s.user_id = ${Actor.Id} and s.status = 'active' and s.role <> 'member')`;
const IsLate = () => sql<boolean>`coalesce(${Issues.DueOn} < ${Today()}::date and ${Issues.Status} not in ('resolved', 'declined'), false)`;

function Readable(Actor: Viewer) {
	return and(
		isNull(Issues.RemovedAt),
		IsReadablePost(Actor.Id),
		sql`(${NotBlocked(Actor.Id, Issues.ReporterId)} or exists (select 1 from memberships s where s.community_id = ${Issues.CommunityId} and s.user_id = ${Actor.Id} and s.status = 'active' and s.role <> 'member'))`,
	);
}

export type IssueRow = Awaited<ReturnType<typeof ListIssues>>["Items"][number];

export async function ListIssues(Actor: Viewer, Raw: z.input<typeof Filter>) {
	const Query = Filter.parse(Raw);
	if (Query.CommunityIds.length === 0) return { Items: [], HasMore: false, OpenCount: 0, ClosedCount: 0, OverdueCount: 0, MineCount: 0 };
	const Scope = and(Readable(Actor), inArray(Issues.CommunityId, Query.CommunityIds), Query.Category ? eq(Issues.Category, Query.Category) : undefined);
	const Shown = Query.Show ? and(RunsIt(Actor), Query.Show === "overdue" ? IsLate() : eq(Issues.AssigneeId, Actor.Id)) : undefined;
	const Closed: Status[] = ["resolved", "declined"];
	const Open: Status[] = ["submitted", "reviewed", "forwarded"];
	const [Rows, Counts, [Staff]] = await Promise.all([
		Db.select({ ...Fields, DueOn: sql<string | null>`case when ${RunsIt(Actor)} then ${Issues.DueOn}::text end`, IsOverdue: sql<boolean>`${RunsIt(Actor)} and ${IsLate()}`, Assignee: sql<string | null>`case when ${RunsIt(Actor)} then (select u.name from "user" u where u.id = ${Issues.AssigneeId}) end` })
			.from(Issues)
			.innerJoin(Posts, eq(Posts.IssueId, Issues.Id))
			.innerJoin(Communities, eq(Communities.Id, Issues.CommunityId))
			.where(and(Scope, Shown, inArray(Issues.Status, Query.State === "open" ? Open : Closed)))
			.orderBy(desc(Issues.CreatedAt), desc(Issues.Id))
			.limit(31)
			.offset((Query.Page - 1) * 30),
		Db.select({ IsClosed: sql<boolean>`${Issues.Status} in ('resolved', 'declined')`, Total: count() }).from(Issues).innerJoin(Posts, eq(Posts.IssueId, Issues.Id)).where(Scope).groupBy(sql`1`),
		Db.select({ Overdue: sql<number>`(count(*) filter (where ${IsLate()}))::int`, Mine: sql<number>`(count(*) filter (where ${Issues.AssigneeId} = ${Actor.Id}))::int` }).from(Issues).innerJoin(Posts, eq(Posts.IssueId, Issues.Id)).where(and(Scope, RunsIt(Actor), inArray(Issues.Status, Open))),
	]);
	return { Items: Rows.slice(0, 30).map((Row) => ({ ...Row, ChangedAt: new Date(Row.ChangedAt ?? Row.CreatedAt) })), HasMore: Rows.length > 30, OpenCount: Counts.find((Row) => !Row.IsClosed)?.Total ?? 0, ClosedCount: Counts.find((Row) => Row.IsClosed)?.Total ?? 0, OverdueCount: Staff!.Overdue, MineCount: Staff!.Mine };
}

function ListTeam(CommunityId: string) {
	return Db.select({ Id: user.id, Name: user.name }).from(Tables.Memberships).innerJoin(user, eq(user.id, Tables.Memberships.UserId)).where(and(eq(Tables.Memberships.CommunityId, CommunityId), eq(Tables.Memberships.Status, "active"), sql`${Tables.Memberships.Role} <> 'member'`)).orderBy(asc(user.name)).limit(200);
}

export async function GetIssue(Actor: Viewer, RawId: string) {
	const Id = ParseId(RawId);
	const [Row] = await Db.select({ ...Fields, Description: Issues.Description, CommunityId: Issues.CommunityId, ReporterId: Issues.ReporterId, ReporterName: user.name, ResolvedAt: Issues.ResolvedAt, PostId: Posts.Id, AssigneeId: Issues.AssigneeId, DueOn: Issues.DueOn, StaffNote: Issues.StaffNote })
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
	const { ReporterId, AssigneeId, DueOn, StaffNote, ...Issue } = Row;
	const CanManage = Seat?.Membership.Status === "active" && HasRole(Seat.Membership.Role, "moderator");
	const Team = CanManage ? await ListTeam(Row.CommunityId) : [];
	const Staff = CanManage ? { Team, AssigneeId: Team.some((Person) => Person.Id === AssigneeId) ? AssigneeId : null, DueOn, StaffNote, IsOverdue: DueOn !== null && DueOn < Today() && !["resolved", "declined"].includes(Row.Status) } : null;
	return { ...Issue, IsMine: ReporterId === Actor.Id, ReporterId, CanManage, Staff, Images, Updates: Updates.map(({ ActorId, ...Update }) => ({ ...Update, IsReporter: ActorId !== null && ActorId === ReporterId })) };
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
	const { Issue, IsNew } = await Db.transaction(async (Work) => {
		await Work.execute(sql`select pg_advisory_xact_lock(hashtext(${`issue:${Actor.Id}`}))`);
		const [Repeat] = await Work.select({ Id: Issues.Id }).from(Issues).where(and(eq(Issues.ReporterId, Actor.Id), eq(Issues.CommunityId, CommunityId), eq(Issues.Title, Values.Title), eq(Issues.Location, Values.Location), eq(Issues.Description, Values.Description), isNull(Issues.RemovedAt), sql`${Issues.CreatedAt} > now() - interval '10 minutes'`)).limit(1);
		if (Repeat) return { Issue: Repeat, IsNew: false };
		const [Row] = await Work.insert(Issues).values({ ...Values, Lat: Round(Values.Lat), Lng: Round(Values.Lng), CommunityId, ReporterId: Actor.Id }).returning();
		await Work.insert(IssueUpdates).values({ IssueId: Row!.Id, ActorId: Actor.Id, Status: "submitted" });
		await AttachMedia(Actor, MediaIds, "community", CommunityId, Work);
		await CreateCompanionPost(Work, Actor, { CommunityId, Category: "issue", Title: Values.Title, Body: Values.Description, Area: Values.Location, IssueId: Row!.Id, MediaIds });
		await Notify(Staff, { Kind: "reply", Template: "{name} reported an issue: {title}", Params: { name: Actor.Name, title: Values.Title }, Href: `/issues/${Row!.Id}`, ActorId: Actor.Id, CommunityId }, Work);
		return { Issue: Row!, IsNew: true };
	});
	if (IsNew) await Track("issue_created", Actor, CommunityId);
	return { Id: Issue.Id };
}

const Change = z.object({
	From: z.enum(["submitted", "reviewed", "forwarded", "resolved", "declined"]).optional(),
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
	const IsChanged = await Db.transaction(async (Work) => {
		const [Current] = await Work.select().from(Issues).where(eq(Issues.Id, Issue.Id)).for("update");
		const [Last] = await Work.select().from(IssueUpdates).where(eq(IssueUpdates.IssueId, Issue.Id)).orderBy(desc(IssueUpdates.CreatedAt)).limit(1);
		if (Last && Last.ActorId === Actor.Id && Last.Status === Values.Status && Last.Note === Values.Note && Current!.Status === Values.Status && (Values.Status !== "forwarded" || Current!.ForwardedTo === Values.ForwardedTo) && Last.CreatedAt.getTime() > Date.now() - 60_000) return false;
		if (Values.From && Values.From !== Current!.Status) throw new AppError("Someone else has changed the status while you had this open. Check the timeline first.", "changed", undefined, undefined, { Current: { Status: Current!.Status, ForwardedTo: Current!.ForwardedTo } });
		if (Current!.Status === Values.Status && !Values.Note && (Values.Status !== "forwarded" || Values.ForwardedTo === Current!.ForwardedTo)) throw new AppError("Nothing changed. Choose another status or write a note.");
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
		if (Issue.CanManage) await Audit(Actor.Id, "issue.status", { CommunityId: Issue.CommunityId, TargetType: "issue", TargetId: Issue.Id, Data: { Title: Issue.Title, From: Current!.Status, To: Values.Status } }, Work);
		return true;
	});
	if (IsChanged && Values.Status === "resolved") await Track("issue_resolved", Actor, Issue.CommunityId, true);
}

const StaffInput = z.object({
	AssigneeId: z.string().max(100).nullable(),
	DueOn: z.iso.date("Enter a valid date.").nullable(),
	StaffNote: z.string().trim().max(2000, "Keep the note under 2,000 characters."),
});

export async function PlanIssue(Actor: Viewer, RawId: string, Raw: z.input<typeof StaffInput>, Before?: Base) {
	const Values = StaffInput.parse(Raw);
	const Issue = await GetIssue(Actor, RawId);
	if (!Issue.CanManage) throw new AppError("Not found.", "not_found");
	await RequireWriter(Actor, Issue.CommunityId, "moderator");
	await RateLimit(`issue-plan:${Actor.Id}`, 120, 3600);
	const Team = await ListTeam(Issue.CommunityId);
	if (Values.AssigneeId && !Team.some((Person) => Person.Id === Values.AssigneeId)) throw new AppError("Choose someone who helps run the community.", "invalid", "AssigneeId");
	return Db.transaction(async (Work) => {
		const [Current] = await Work.select({ AssigneeId: Issues.AssigneeId, DueOn: Issues.DueOn, StaffNote: Issues.StaffNote }).from(Issues).where(eq(Issues.Id, Issue.Id)).for("update");
		const Now = { ...Current!, AssigneeId: Team.some((Person) => Person.Id === Current!.AssigneeId) ? Current!.AssigneeId : null };
		RequireUnchanged(Before, Now);
		if (Values.DueOn && Values.DueOn !== Now.DueOn && (Values.DueOn < Today() || Values.DueOn > AddDays(Today(), 1100))) throw new AppError("Choose a day from today on.", "invalid", "DueOn");
		const HasNewPlan = Values.AssigneeId !== Now.AssigneeId || Values.DueOn !== Now.DueOn;
		await Work.update(Issues).set({ ...Values, ...(HasNewPlan ? { RemindedAt: null } : {}) }).where(eq(Issues.Id, Issue.Id));
		if (Values.AssigneeId && Values.AssigneeId !== Now.AssigneeId) await Notify([Values.AssigneeId], { Kind: "reply", Template: "{name} asked you to look after the report {title}.", Params: { name: Actor.Name, title: Issue.Title }, Href: `/issues/${Issue.Id}`, ActorId: Actor.Id, CommunityId: Issue.CommunityId, Priority: "important" }, Work);
		if (HasNewPlan) await Audit(Actor.Id, "issue.planned", { CommunityId: Issue.CommunityId, TargetType: "issue", TargetId: Issue.Id, Data: { Title: Issue.Title, UserId: Values.AssigneeId, DueOn: Values.DueOn } }, Work);
		return Values;
	});
}

export async function RemindIssues(Moment = new Date()) {
	const Hour = Number(new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Bratislava", hour: "2-digit", hourCycle: "h23" }).format(Moment));
	if (Hour < 8 || Hour >= 18) return 0;
	const Day = Today();
	return Db.transaction(async (Work) => {
		const Due = await Work.execute<{ id: string; title: string; assignee_id: string; community_id: string; is_late: boolean }>(sql`
			update issues i set reminded_at = now()
			where i.assignee_id is not null and i.due_on <= ${Day}::date and i.status not in ('resolved', 'declined') and i.removed_at is null
				and (i.reminded_at is null or i.reminded_at < now() - interval '3 days' or (i.due_on = ${Day}::date and i.reminded_at < now() - interval '1 day'))
				and exists (select 1 from memberships m join communities c on c.id = m.community_id where m.community_id = i.community_id and m.user_id = i.assignee_id and m.status = 'active' and m.role <> 'member' and c.deleted_at is null)
			returning i.id, i.title, i.assignee_id, i.community_id, i.due_on < ${Day}::date as is_late`);
		for (const Row of Due.rows) await Notify([Row.assignee_id], { Kind: "reply", ...(Row.is_late ? { Template: "The report {title} is past its date. Finish it, or change the date or the person." } : { Template: "The report {title} is due today." }), Params: { title: Row.title }, Href: `/issues/${Row.id}`, CommunityId: Row.community_id, GroupKey: `issue-due:${Row.id}` }, Work);
		return Due.rows.length;
	});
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
