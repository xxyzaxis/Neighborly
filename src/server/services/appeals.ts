import "server-only";

import { and, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import { z } from "zod";

import { Audit } from "../audit";
import { Db, Tables, type Executor } from "../db";
import { AppError } from "../errors";
import { Notify } from "../notify";
import { FindMembership, HasRole, RequireMember, RequirePlatform, RequireWriter } from "../permissions";
import { RateLimit } from "../ratelimit";
import type { Viewer } from "../session";
import { IsPlatformAction, ReasonText, ReverseAction } from "./moderation";

const Restrictive = ["remove_content", "warn", "restrict", "ban", "remove_member", "suspend"] as const;
const AppealBody = z.string().trim().min(10, "Explain in a sentence or two why the decision is wrong.").max(3000, "Keep the appeal under 3000 characters.");
const ByPlatform = sql`(${Tables.ModerationActions.CommunityId} is null or exists (select 1 from audit_logs l where l.target_type = 'action' and l.target_id = ${Tables.ModerationActions.Id}::text and l.action = 'platform.' || ${Tables.ModerationActions.Kind}::text))`;
const CommunityCanDecide = sql`exists (select 1 from memberships d join profiles q on q.user_id = d.user_id where d.community_id = ${Tables.ModerationActions.CommunityId} and d.status = 'active' and d.role in ('admin', 'owner') and d.user_id is distinct from ${Tables.ModerationActions.ModeratorId} and d.user_id <> ${Tables.Appeals.UserId} and (q.suspended_until is null or q.suspended_until < now()))`;

export async function ListMyDecisions(Actor: Viewer) {
	const Rows = await Db.select({ Action: Tables.ModerationActions, Appeal: Tables.Appeals, Community: { Name: Tables.Communities.Name, Rules: Tables.Communities.Rules }, Snapshot: Tables.Reports.Snapshot, HasReport: Tables.Reports.Id, Title: Tables.Posts.Title, Body: Tables.Posts.Body, Comment: Tables.Comments.Body, IsPlatform: ByPlatform })
		.from(Tables.ModerationActions)
		.leftJoin(Tables.Appeals, eq(Tables.Appeals.ActionId, Tables.ModerationActions.Id))
		.leftJoin(Tables.Communities, eq(Tables.Communities.Id, Tables.ModerationActions.CommunityId))
		.leftJoin(Tables.Reports, eq(Tables.Reports.Id, Tables.ModerationActions.ReportId))
		.leftJoin(Tables.Posts, eq(Tables.Posts.Id, Tables.ModerationActions.PostId))
		.leftJoin(Tables.Comments, eq(Tables.Comments.Id, Tables.ModerationActions.CommentId))
		.where(and(eq(Tables.ModerationActions.TargetUserId, Actor.Id), inArray(Tables.ModerationActions.Kind, [...Restrictive])))
		.orderBy(desc(Tables.ModerationActions.CreatedAt))
		.limit(50);
	return Rows.map((Row) => {
		const Deadline = new Date(Row.Action.CreatedAt);
		Deadline.setMonth(Deadline.getMonth() + 6);
		return {
			Id: Row.Action.Id,
			Kind: Row.Action.Kind as (typeof Restrictive)[number],
			Reason: Row.Action.Reason,
			Community: Row.Community?.Name ?? null,
			Excerpt: Row.Action.Kind === "remove_content" || Row.Action.PostId || Row.Action.CommentId ? (Row.Snapshot?.Title || Row.Snapshot?.Body || Row.Title || Row.Comment || Row.Body || "").slice(0, 300) : "",
			CameFromReport: Row.HasReport !== null,
			IsPlatform: Boolean(Row.IsPlatform),
			CreatedAt: Row.Action.CreatedAt,
			ExpiresAt: Row.Action.ExpiresAt,
			IsReversed: Row.Action.ReversedAt !== null,
			Deadline,
			CanAppeal: !Row.Appeal && !Row.Action.ReversedAt && Deadline > new Date(),
			Appeal: Row.Appeal ? { Status: Row.Appeal.Status, Body: Row.Appeal.Body, Decision: Row.Appeal.Decision, CreatedAt: Row.Appeal.CreatedAt, DecidedAt: Row.Appeal.DecidedAt } : null,
		};
	});
}

async function ListDeciders(CommunityId: string, Excluded: (string | null)[], Connection: Executor = Db) {
	const Rows = await Connection.select({ Id: Tables.Memberships.UserId }).from(Tables.Memberships).innerJoin(Tables.Profiles, eq(Tables.Profiles.UserId, Tables.Memberships.UserId)).where(and(eq(Tables.Memberships.CommunityId, CommunityId), eq(Tables.Memberships.Status, "active"), inArray(Tables.Memberships.Role, ["admin", "owner"]), sql`(${Tables.Profiles.SuspendedUntil} is null or ${Tables.Profiles.SuspendedUntil} < now())`));
	return Rows.map((Row) => Row.Id).filter((Id) => !Excluded.includes(Id));
}

export async function CreateAppeal(Actor: Viewer, ActionId: string, Body: string) {
	const Text = AppealBody.parse(Body);
	await RateLimit(`appeal:${Actor.Id}`, 10, 86_400);
	const [Row] = await Db.select().from(Tables.ModerationActions).where(and(eq(Tables.ModerationActions.Id, z.uuid("Not found.").parse(ActionId)), eq(Tables.ModerationActions.TargetUserId, Actor.Id), inArray(Tables.ModerationActions.Kind, [...Restrictive])));
	if (!Row) throw new AppError("Not found.", "not_found");
	if (Row.ReversedAt) throw new AppError("This decision was already reversed.", "conflict");
	const Deadline = new Date(Row.CreatedAt);
	Deadline.setMonth(Deadline.getMonth() + 6);
	if (Deadline < new Date()) throw new AppError("The six months for an appeal have passed.", "conflict");
	const [Created] = await Db.insert(Tables.Appeals).values({ ActionId: Row.Id, UserId: Actor.Id, Body: Text }).onConflictDoNothing().returning();
	if (!Created) throw new AppError("You have already appealed this decision.", "conflict");
	const Deciders = Row.CommunityId && !(await IsPlatformAction(Row)) ? await ListDeciders(Row.CommunityId, [Row.ModeratorId, Actor.Id]) : [];
	if (Deciders.length > 0) {
		const [Community] = await Db.select({ Slug: Tables.Communities.Slug, Name: Tables.Communities.Name }).from(Tables.Communities).where(eq(Tables.Communities.Id, Row.CommunityId!));
		await Notify(Deciders, { Kind: "moderation", CommunityId: Row.CommunityId!, Template: "Someone appealed a decision in {community}.", Params: { community: Community!.Name }, Href: `/c/${Community!.Slug}/manage/moderation?view=appeals`, GroupKey: `appeals:${Row.CommunityId}` });
	} else {
		const Staff = await Db.select({ Id: Tables.Profiles.UserId }).from(Tables.Profiles).where(inArray(Tables.Profiles.PlatformRole, ["moderator", "admin"]));
		await Notify(Staff.map((Person) => Person.Id).filter((Id) => Id !== Row.ModeratorId), { Kind: "moderation", Template: "There are appeals waiting for the platform team.", Href: "/platform/escalations", GroupKey: "platform-appeals" });
	}
	return { Id: Created.Id };
}

export async function ListAppeals(Actor: Viewer, Options: { CommunityId?: string; Filter?: "open" | "decided"; Page?: number } = {}) {
	if (Options.CommunityId) await RequireMember(Actor, Options.CommunityId, "admin");
	else RequirePlatform(Actor, "moderator");
	const Size = 20;
	const Where = Options.CommunityId ? and(eq(Tables.ModerationActions.CommunityId, Options.CommunityId), sql`not ${ByPlatform}`) : sql`(${ByPlatform} or not ${CommunityCanDecide} or ${Tables.Appeals.CreatedAt} < now() - interval '7 days')`;
	const Rows = await Db.select({ Appeal: Tables.Appeals, Action: Tables.ModerationActions, Person: { Id: Tables.user.id, Name: Tables.user.name, Image: Tables.user.image }, Community: { Name: Tables.Communities.Name, Slug: Tables.Communities.Slug }, Snapshot: Tables.Reports.Snapshot, Title: Tables.Posts.Title, Body: Tables.Posts.Body, Comment: Tables.Comments.Body })
		.from(Tables.Appeals)
		.innerJoin(Tables.ModerationActions, eq(Tables.ModerationActions.Id, Tables.Appeals.ActionId))
		.innerJoin(Tables.user, eq(Tables.user.id, Tables.Appeals.UserId))
		.leftJoin(Tables.Communities, eq(Tables.Communities.Id, Tables.ModerationActions.CommunityId))
		.leftJoin(Tables.Reports, eq(Tables.Reports.Id, Tables.ModerationActions.ReportId))
		.leftJoin(Tables.Posts, eq(Tables.Posts.Id, Tables.ModerationActions.PostId))
		.leftJoin(Tables.Comments, eq(Tables.Comments.Id, Tables.ModerationActions.CommentId))
		.where(and(Where, sql`${Tables.Appeals.UserId} <> ${Actor.Id}`, (Options.Filter ?? "open") === "open" ? eq(Tables.Appeals.Status, "open") : inArray(Tables.Appeals.Status, ["upheld", "overturned"])))
		.orderBy((Options.Filter ?? "open") === "open" ? Tables.Appeals.CreatedAt : desc(Tables.Appeals.DecidedAt))
		.limit(Size + 1)
		.offset(Math.max(0, Options.Page ?? 0) * Size);
	return {
		HasMore: Rows.length > Size,
		Appeals: Rows.slice(0, Size).map((Row) => ({
			Id: Row.Appeal.Id,
			Body: Row.Appeal.Body,
			Status: Row.Appeal.Status,
			Decision: Row.Appeal.Decision,
			CreatedAt: Row.Appeal.CreatedAt,
			DecidedAt: Row.Appeal.DecidedAt,
			Person: Row.Person,
			Community: Row.Community,
			Action: { Id: Row.Action.Id, Kind: Row.Action.Kind, Reason: Row.Action.Reason, CreatedAt: Row.Action.CreatedAt, ExpiresAt: Row.Action.ExpiresAt, Excerpt: (Row.Snapshot?.Title || Row.Snapshot?.Body || Row.Title || Row.Comment || Row.Body || "").slice(0, 600) },
			IsOwnDecision: Row.Action.ModeratorId === Actor.Id,
		})),
	};
}

export type AppealItem = Awaited<ReturnType<typeof ListAppeals>>["Appeals"][number];

export async function DecideAppeal(Actor: Viewer, AppealId: string, Input: { Outcome: "upheld" | "overturned"; Decision: string }) {
	const Data = z.object({ Outcome: z.enum(["upheld", "overturned"]), Decision: ReasonText }).parse(Input);
	const [Found] = await Db.select({ Appeal: Tables.Appeals, Action: Tables.ModerationActions, CanCommunityDecide: CommunityCanDecide }).from(Tables.Appeals).innerJoin(Tables.ModerationActions, eq(Tables.ModerationActions.Id, Tables.Appeals.ActionId)).where(eq(Tables.Appeals.Id, z.uuid("Not found.").parse(AppealId)));
	if (!Found) throw new AppError("Not found.", "not_found");
	const { Appeal, Action } = Found;
	const Seat = Action.CommunityId ? await FindMembership(Actor.Id, Action.CommunityId) : null;
	const IsStaff = Seat?.Membership.Status === "active" && HasRole(Seat.Membership.Role, "admin");
	const IsPlatformPerson = Actor.PlatformRole === "moderator" || Actor.PlatformRole === "admin";
	if (!IsStaff && !IsPlatformPerson) throw new AppError("Not found.", "not_found");
	if (Appeal.UserId === Actor.Id || Action.ModeratorId === Actor.Id) throw new AppError("Someone other than you has to decide this appeal.", "forbidden");
	if (!IsPlatformPerson) {
		await RequireWriter(Actor, Action.CommunityId!, "admin");
		if (await IsPlatformAction(Action)) throw new AppError("The Neighborly team made this decision, so they decide the appeal.", "forbidden");
	} else if (!IsStaff && Found.CanCommunityDecide && !(await IsPlatformAction(Action)) && Appeal.CreatedAt.getTime() > Date.now() - 7 * 86_400_000) throw new AppError("The community has seven days to decide this appeal first.", "forbidden");
	await Db.transaction(async (Connection) => {
		const [Updated] = await Connection.update(Tables.Appeals).set({ Status: Data.Outcome, Decision: Data.Decision, DecidedBy: Actor.Id, DecidedAt: new Date() }).where(and(eq(Tables.Appeals.Id, Appeal.Id), eq(Tables.Appeals.Status, "open"))).returning();
		if (!Updated) throw new AppError("Someone else has already decided this appeal.", "conflict");
		if (Data.Outcome === "overturned") await ReverseAction(Connection, Action);
		await Audit(Actor.Id, `appeal.${Data.Outcome}`, { CommunityId: Action.CommunityId, TargetType: "appeal", TargetId: Appeal.Id, Data: { UserId: Appeal.UserId, Reason: Data.Decision } }, Connection);
		await Notify([Appeal.UserId], { Kind: "moderation", CommunityId: Action.CommunityId ?? undefined, Href: "/settings/appeals", Priority: "important", Params: { reason: Data.Decision.slice(0, 300) }, ...(Data.Outcome === "overturned" ? { Template: "Your appeal was accepted and the decision was reversed. {reason}" } : { Template: "Your appeal was reviewed and the decision stays. {reason}" }) }, Connection);
	});
}

export async function CountOpenAppeals(Actor: Viewer, CommunityId: string) {
	const Seat = await RequireMember(Actor, CommunityId, "moderator");
	if (!HasRole(Seat.Membership.Role, "admin")) return 0;
	const [Row] = await Db.select({ Total: sql<number>`count(*)::int` }).from(Tables.Appeals).innerJoin(Tables.ModerationActions, eq(Tables.ModerationActions.Id, Tables.Appeals.ActionId)).where(and(eq(Tables.ModerationActions.CommunityId, CommunityId), eq(Tables.Appeals.Status, "open"), isNull(Tables.Appeals.DecidedAt), sql`not ${ByPlatform}`, sql`${Tables.Appeals.UserId} <> ${Actor.Id}`, sql`${Tables.ModerationActions.ModeratorId} is distinct from ${Actor.Id}`));
	return Row!.Total;
}
