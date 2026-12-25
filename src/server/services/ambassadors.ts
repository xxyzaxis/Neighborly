import "server-only";

import { and, asc, count, eq, sql } from "drizzle-orm";
import { z } from "zod";

import { Audit } from "../audit";
import { Db, Tables } from "../db";
import { AppError } from "../errors";
import { Notify } from "../notify";
import { NotBlocked, RequireGoodStanding, RequirePlatform } from "../permissions";
import { RateLimit } from "../ratelimit";
import type { Viewer } from "../session";

const ApplicationSchema = z.object({
	Area: z.string().trim().min(2, "Say which area you know.").max(80, "Keep the area under 80 characters."),
	Motivation: z.string().trim().min(20, "Write at least a sentence or two.").max(1000, "Keep this under 1,000 characters."),
});

export async function ApplyAsAmbassador(Actor: Viewer, Input: z.input<typeof ApplicationSchema>) {
	RequireGoodStanding(Actor);
	const Values = ApplicationSchema.parse(Input);
	await RateLimit(`ambassador:${Actor.Id}`, 5, 86_400);
	const [Current] = await Db.select().from(Tables.AmbassadorApplications).where(eq(Tables.AmbassadorApplications.UserId, Actor.Id));
	if (Current && Current.Status !== "rejected") throw new AppError("You have already applied.", "conflict");
	if (Current?.DecidedAt && Current.DecidedAt.getTime() > Date.now() - 30 * 86_400_000) throw new AppError("You can apply again 30 days after the last decision.", "conflict");
	await Db.insert(Tables.AmbassadorApplications).values({ UserId: Actor.Id, ...Values }).onConflictDoUpdate({ target: Tables.AmbassadorApplications.UserId, set: { ...Values, Status: "pending", DecidedAt: null, CreatedAt: new Date() } });
}

export async function LeaveAmbassadors(Actor: Viewer) {
	await Db.delete(Tables.AmbassadorApplications).where(eq(Tables.AmbassadorApplications.UserId, Actor.Id));
}

export async function CountAttribution(UserId: string) {
	const Rows = await Db.execute<{ invited: string; active: string; communities: string }>(sql`
		with mine as (select distinct m.user_id, m.community_id from memberships m where m.invited_by = ${UserId} and m.status = 'active' and m.user_id <> ${UserId})
		select count(distinct user_id) as invited,
			count(distinct user_id) filter (where exists (select 1 from posts p where p.author_id = mine.user_id and p.deleted_at is null and p.removed_at is null)
				or exists (select 1 from comments c where c.author_id = mine.user_id and c.deleted_at is null and c.removed_at is null)
				or exists (select 1 from event_attendees a where a.user_id = mine.user_id and a.status = 'going')
				or exists (select 1 from help_responses h where h.user_id = mine.user_id and h.withdrawn_at is null)) as active,
			count(distinct community_id) as communities
		from mine`);
	const Row = Rows.rows[0]!;
	return { Invited: Number(Row.invited), TookPart: Number(Row.active), Communities: Number(Row.communities) };
}

export async function GetMyAmbassadorship(Actor: Viewer) {
	const [Application] = await Db.select().from(Tables.AmbassadorApplications).where(eq(Tables.AmbassadorApplications.UserId, Actor.Id));
	const Attribution = await CountAttribution(Actor.Id);
	const Milestones = [
		{ Key: "first_neighbor", Reached: Attribution.Invited, Goal: 1 },
		{ Key: "first_voice", Reached: Attribution.TookPart, Goal: 1 },
		{ Key: "stairwell", Reached: Attribution.Invited, Goal: 10 },
		{ Key: "lively", Reached: Attribution.TookPart, Goal: 10 },
		{ Key: "bridge", Reached: Attribution.Communities, Goal: 2 },
		{ Key: "neighborhood", Reached: Attribution.Invited, Goal: 50 },
	] as const;
	return { Application: Application ? { Area: Application.Area, Motivation: Application.Motivation, Status: Application.Status, CreatedAt: Application.CreatedAt, DecidedAt: Application.DecidedAt } : null, Attribution, Milestones };
}

export async function ListAmbassadors(Actor: Viewer) {
	return Db.select({ Id: Tables.user.id, Name: Tables.user.name, Image: Tables.user.image, Area: Tables.AmbassadorApplications.Area })
		.from(Tables.AmbassadorApplications)
		.innerJoin(Tables.user, eq(Tables.user.id, Tables.AmbassadorApplications.UserId))
		.where(and(eq(Tables.AmbassadorApplications.Status, "approved"), NotBlocked(Actor.Id, Tables.AmbassadorApplications.UserId)))
		.orderBy(asc(Tables.AmbassadorApplications.Area), asc(Tables.user.name))
		.limit(100);
}

export async function ListApplications(Actor: Viewer, Status: "pending" | "approved" | "rejected") {
	RequirePlatform(Actor, "moderator");
	const Rows = await Db.select({ UserId: Tables.user.id, Name: Tables.user.name, Image: Tables.user.image, Area: Tables.AmbassadorApplications.Area, Motivation: Tables.AmbassadorApplications.Motivation, Status: Tables.AmbassadorApplications.Status, CreatedAt: Tables.AmbassadorApplications.CreatedAt })
		.from(Tables.AmbassadorApplications)
		.innerJoin(Tables.user, eq(Tables.user.id, Tables.AmbassadorApplications.UserId))
		.where(eq(Tables.AmbassadorApplications.Status, Status))
		.orderBy(asc(Tables.AmbassadorApplications.CreatedAt))
		.limit(100);
	return Promise.all(Rows.map(async (Row) => ({ ...Row, Attribution: await CountAttribution(Row.UserId) })));
}

export async function CountPendingApplications() {
	const [Row] = await Db.select({ Total: count() }).from(Tables.AmbassadorApplications).where(eq(Tables.AmbassadorApplications.Status, "pending"));
	return Row!.Total;
}

export async function DecideApplication(Actor: Viewer, UserId: string, IsApproved: boolean) {
	RequirePlatform(Actor, "moderator");
	if (UserId === Actor.Id) throw new AppError("Someone else has to decide about your own application.", "forbidden");
	await Db.transaction(async (Connection) => {
		const [Row] = await Connection.update(Tables.AmbassadorApplications).set({ Status: IsApproved ? "approved" : "rejected", DecidedAt: new Date() }).where(and(eq(Tables.AmbassadorApplications.UserId, UserId), eq(Tables.AmbassadorApplications.Status, "pending"))).returning();
		if (!Row) throw new AppError("This application was already decided.", "conflict");
		await Audit(Actor.Id, IsApproved ? "ambassador.approved" : "ambassador.rejected", { TargetType: "user", TargetId: UserId }, Connection);
		if (IsApproved) await Notify([UserId], { Kind: "membership", Template: "You are now a Neighborly ambassador for {area}", Params: { area: Row.Area }, Href: "/ambassadors" }, Connection);
		else await Notify([UserId], { Kind: "membership", Template: "Your ambassador application was not accepted this time. You can apply again in 30 days.", Href: "/ambassadors" }, Connection);
	});
}
