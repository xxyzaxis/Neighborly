import "server-only";

import { and, asc, desc, eq, gt, isNotNull, isNull, lte, or, sql } from "drizzle-orm";
import { z } from "zod";

import { Today } from "@/lib/zoned";

import { Audit } from "../audit";
import { Db, Tables, type Executor, type Transaction } from "../db";
import { AppError } from "../errors";
import { ListMemberIds, Notify } from "../notify";
import { RequireGoodStanding, RequirePlatform } from "../permissions";
import { IsLive } from "../plans";
import { RateLimit } from "../ratelimit";
import type { Viewer } from "../session";
import { DescribeTarget, IsBillingOpen, PlanDetails, PlansFor, RequirePayer, TargetOf, TargetSchema, TargetValues, type BillingTarget } from "./billing";

const { PlanGrants, PlanRequests, Subscriptions } = Tables;
const Reason = z.string().trim().min(3, "Give a reason.").max(500, "Keep the reason under 500 characters.");
const Match = (Table: typeof PlanGrants | typeof PlanRequests | typeof Subscriptions, Target: BillingTarget) => eq(Target.Kind === "community" ? Table.CommunityId : Target.Kind === "business" ? Table.BusinessId : Table.OrganizationId, Target.Id);

async function ListRunners(Connection: Executor, Target: BillingTarget) {
	if (Target.Kind === "community") return ListMemberIds(Target.Id, "admin", Connection);
	if (Target.Kind === "business") return (await Connection.select({ Id: Tables.Businesses.OwnerId }).from(Tables.Businesses).where(eq(Tables.Businesses.Id, Target.Id))).flatMap((Row) => Row.Id ?? []);
	return (await Connection.select({ Id: Tables.OrganizationMembers.UserId }).from(Tables.OrganizationMembers).where(and(eq(Tables.OrganizationMembers.OrganizationId, Target.Id), sql`${Tables.OrganizationMembers.Role} in ('admin', 'owner')`))).map((Row) => Row.Id);
}

async function TellRunners(Connection: Transaction, Target: BillingTarget, Moment: Date, Message: { Template: string; Params: Record<string, string>; Href: string }) {
	const People = await ListRunners(Connection, Target);
	for (const UserId of People) {
		const [Person] = await Connection.select({ Language: Tables.Profiles.Language }).from(Tables.Profiles).where(eq(Tables.Profiles.UserId, UserId));
		const date = new Intl.DateTimeFormat(Person?.Language === "sk" ? "sk-SK" : "en-US", { timeZone: "Europe/Bratislava", dateStyle: "long" }).format(Moment);
		await Notify([UserId], { Kind: Target.Kind === "business" ? "business" : "membership", ...Message, Params: { ...Message.Params, date }, CommunityId: Target.Kind === "community" ? Target.Id : undefined, Priority: "important" }, Connection);
	}
}

const GrantInput = z.object({
	Plan: z.enum(["pro", "plus", "organization", "business_pro"], "Choose a plan."),
	Until: z.iso.date("Choose an end date."),
	Reason,
});

export async function GrantPilot(Actor: Viewer, Raw: BillingTarget, Input: z.input<typeof GrantInput>) {
	RequirePlatform(Actor, "admin");
	const Target = TargetSchema.parse(Raw);
	const Values = GrantInput.parse(Input);
	if (!PlansFor[Target.Kind].includes(Values.Plan)) throw new AppError("Choose a plan.", "invalid", "Plan");
	const EndsAt = new Date(`${Values.Until}T21:59:00Z`);
	if (Values.Until <= Today()) throw new AppError("Choose an end date in the future.", "invalid", "Until");
	if (EndsAt.getTime() > Date.now() + 367 * 86_400_000) throw new AppError("A pilot can last up to one year.", "invalid", "Until");
	const About = await DescribeTarget(Target);
	if (!About) throw new AppError("Not found.", "not_found");
	return Db.transaction(async (Connection) => {
		await Connection.execute(sql`select pg_advisory_xact_lock(hashtext(${`pilot:${Target.Id}`}))`);
		const [Paid] = await Connection.select().from(Subscriptions).where(Match(Subscriptions, Target));
		if (Paid && IsLive(Paid)) throw new AppError("There is already a paid plan, so a pilot would change nothing.", "conflict");
		const [Current] = await Connection.select().from(PlanGrants).where(and(Match(PlanGrants, Target), isNull(PlanGrants.RevokedAt)));
		if (Current && Current.Plan === Values.Plan && Current.Reason === Values.Reason && Current.EndsAt.getTime() === EndsAt.getTime()) return { Id: Current.Id };
		if (Current) await Connection.update(PlanGrants).set({ RevokedAt: new Date(), RevokedReason: "replaced" }).where(eq(PlanGrants.Id, Current.Id));
		const [Row] = await Connection.insert(PlanGrants).values({ ...TargetValues(Target), Plan: Values.Plan, Reason: Values.Reason, GrantedBy: Actor.Id, EndsAt }).returning({ Id: PlanGrants.Id });
		await Connection.update(PlanRequests).set({ Status: "approved", DecidedBy: Actor.Id, DecidedAt: new Date() }).where(and(Match(PlanRequests, Target), eq(PlanRequests.Status, "pending")));
		await Audit(Actor.Id, "pilot.granted", { CommunityId: Target.Kind === "community" ? Target.Id : null, TargetType: Target.Kind, TargetId: Target.Id, Data: { Name: About.Name, Plan: Values.Plan, Until: Values.Until, Reason: Values.Reason } }, Connection);
		await TellRunners(Connection, Target, EndsAt, { Template: "{name} has the tools of {plan} as a pilot, free until {date}. It ends by itself and nobody is charged.", Params: { name: About.Name, plan: PlanDetails(Values.Plan)!.Name }, Href: About.Href });
		return { Id: Row!.Id };
	});
}

export async function RevokePilot(Actor: Viewer, GrantId: string, Note: string) {
	RequirePlatform(Actor, "admin");
	const Text = Reason.parse(Note);
	await Db.transaction(async (Connection) => {
		const [Row] = await Connection.update(PlanGrants).set({ RevokedAt: new Date(), RevokedReason: Text }).where(and(eq(PlanGrants.Id, z.uuid().parse(GrantId)), isNull(PlanGrants.RevokedAt), gt(PlanGrants.EndsAt, sql`now()`))).returning();
		if (!Row) throw new AppError("This pilot has already ended.", "conflict");
		const Target = TargetOf(Row);
		const About = await DescribeTarget(Target, Connection);
		await Audit(Actor.Id, "pilot.revoked", { CommunityId: Row.CommunityId, TargetType: Target.Kind, TargetId: Target.Id, Data: { Name: About?.Name ?? "", Plan: Row.Plan, Reason: Text } }, Connection);
		if (About) await TellRunners(Connection, Target, new Date(), { Template: "The pilot of {name} has ended: {reason}. Nothing was deleted.", Params: { name: About.Name, reason: Text }, Href: About.Href });
	});
}

export async function RequestPilot(Actor: Viewer, Raw: BillingTarget, Note: string) {
	RequireGoodStanding(Actor);
	const { Target, About } = await RequirePayer(Actor, Raw);
	const Text = z.string().trim().min(10, "Say in a sentence or two what you would use it for.").max(1000, "Keep the note under 1,000 characters.").parse(Note);
	if (IsBillingOpen()) throw new AppError("Paid plans are open. Choose one below.", "conflict");
	if (await FindPilot(Target)) throw new AppError("A pilot is already running.", "conflict");
	await RateLimit(`pilot:${Actor.Id}`, 10, 86_400);
	const [Row] = await Db.insert(PlanRequests).values({ ...TargetValues(Target), RequestedBy: Actor.Id, Note: Text }).onConflictDoNothing().returning({ Id: PlanRequests.Id });
	if (!Row) return;
	await Audit(Actor.Id, "pilot.requested", { CommunityId: Target.Kind === "community" ? Target.Id : null, TargetType: Target.Kind, TargetId: Target.Id, Data: { Name: About.Name } });
	const Staff = await Db.select({ Id: Tables.Profiles.UserId }).from(Tables.Profiles).where(eq(Tables.Profiles.PlatformRole, "admin"));
	await Notify(Staff.map((Person) => Person.Id), { Kind: "moderation", Template: "{name} asks for a pilot plan.", Params: { name: About.Name }, Href: "/platform/pilots", GroupKey: `pilot:${Target.Id}` });
}

export async function DeclinePilot(Actor: Viewer, RequestId: string, Note: string) {
	RequirePlatform(Actor, "admin");
	const Text = Reason.parse(Note);
	await Db.transaction(async (Connection) => {
		const [Row] = await Connection.update(PlanRequests).set({ Status: "rejected", DecisionNote: Text, DecidedBy: Actor.Id, DecidedAt: new Date() }).where(and(eq(PlanRequests.Id, z.uuid().parse(RequestId)), eq(PlanRequests.Status, "pending"))).returning();
		if (!Row) throw new AppError("Someone already decided this.", "conflict");
		const Target = TargetOf(Row);
		const About = await DescribeTarget(Target, Connection);
		await Audit(Actor.Id, "pilot.declined", { CommunityId: Row.CommunityId, TargetType: Target.Kind, TargetId: Target.Id, Data: { Name: About?.Name ?? "", Reason: Text } }, Connection);
		if (About && Row.RequestedBy) await Notify([Row.RequestedBy], { Kind: Target.Kind === "business" ? "business" : "membership", Template: "Your request for a pilot plan for {name} was declined: {reason}", Params: { name: About.Name, reason: Text }, Href: About.Href }, Connection);
	});
}

export async function FindPilot(Target: BillingTarget) {
	const [Row] = await Db.select({ Plan: PlanGrants.Plan, EndsAt: PlanGrants.EndsAt }).from(PlanGrants).where(and(Match(PlanGrants, Target), isNull(PlanGrants.RevokedAt), gt(PlanGrants.EndsAt, sql`now()`)));
	return Row ?? null;
}

export async function GetPilotState(Target: BillingTarget) {
	const [Pilot, [Request], [Last]] = await Promise.all([
		FindPilot(Target),
		Db.select({ Status: PlanRequests.Status, DecisionNote: PlanRequests.DecisionNote, CreatedAt: PlanRequests.CreatedAt }).from(PlanRequests).where(Match(PlanRequests, Target)).orderBy(desc(PlanRequests.CreatedAt)).limit(1),
		Db.select({ Plan: PlanGrants.Plan, EndsAt: PlanGrants.EndsAt, RevokedAt: PlanGrants.RevokedAt }).from(PlanGrants).where(and(Match(PlanGrants, Target), or(isNotNull(PlanGrants.RevokedAt), lte(PlanGrants.EndsAt, sql`now()`)))).orderBy(desc(PlanGrants.CreatedAt)).limit(1),
	]);
	return { Pilot, Request: Request ?? null, Ended: !Pilot && Last ? { Plan: Last.Plan, EndedAt: Last.RevokedAt ?? Last.EndsAt } : null };
}

const Named = { Community: { Name: Tables.Communities.Name, Slug: Tables.Communities.Slug }, Business: { Name: Tables.Businesses.Name, Slug: Tables.Businesses.Slug }, Organization: { Name: Tables.Organizations.Name } };
type NamedRow = { Community: { Name: string; Slug: string } | null; Business: { Name: string; Slug: string } | null; Organization: { Name: string } | null };
const NameOf = (Row: NamedRow) => ({ Name: Row.Community?.Name ?? Row.Business?.Name ?? Row.Organization?.Name ?? "", Link: Row.Community ? `/c/${Row.Community.Slug}` : Row.Business ? `/directory/${Row.Business.Slug}` : null });

export async function ListPilotRequests(Actor: Viewer) {
	RequirePlatform(Actor, "admin");
	const Rows = await Db.select({ Request: PlanRequests, ...Named, Person: { Id: Tables.user.id, Name: Tables.user.name } }).from(PlanRequests)
		.leftJoin(Tables.Communities, eq(Tables.Communities.Id, PlanRequests.CommunityId)).leftJoin(Tables.Businesses, eq(Tables.Businesses.Id, PlanRequests.BusinessId)).leftJoin(Tables.Organizations, eq(Tables.Organizations.Id, PlanRequests.OrganizationId)).leftJoin(Tables.user, eq(Tables.user.id, PlanRequests.RequestedBy))
		.where(eq(PlanRequests.Status, "pending")).orderBy(asc(PlanRequests.CreatedAt)).limit(100);
	return Rows.map((Row) => ({ Id: Row.Request.Id, Target: TargetOf(Row.Request), Note: Row.Request.Note, CreatedAt: Row.Request.CreatedAt, Person: Row.Person, ...NameOf(Row) }));
}

export async function ListPilots(Actor: Viewer, Show: "running" | "ended", Page = 1) {
	RequirePlatform(Actor, "admin");
	const IsRunning = and(isNull(PlanGrants.RevokedAt), gt(PlanGrants.EndsAt, sql`now()`));
	const Rows = await Db.select({ Grant: PlanGrants, ...Named, By: Tables.user.name, IsPaid: sql<boolean>`exists (select 1 from subscriptions s where (s.community_id = ${PlanGrants.CommunityId} or s.business_id = ${PlanGrants.BusinessId} or s.organization_id = ${PlanGrants.OrganizationId}) and s.status in ('active', 'trialing'))` }).from(PlanGrants)
		.leftJoin(Tables.Communities, eq(Tables.Communities.Id, PlanGrants.CommunityId)).leftJoin(Tables.Businesses, eq(Tables.Businesses.Id, PlanGrants.BusinessId)).leftJoin(Tables.Organizations, eq(Tables.Organizations.Id, PlanGrants.OrganizationId)).leftJoin(Tables.user, eq(Tables.user.id, PlanGrants.GrantedBy))
		.where(Show === "running" ? IsRunning : or(isNotNull(PlanGrants.RevokedAt), lte(PlanGrants.EndsAt, sql`now()`))).orderBy(Show === "running" ? asc(PlanGrants.EndsAt) : desc(PlanGrants.EndsAt), asc(PlanGrants.Id)).limit(31).offset((Math.max(1, Math.min(200, Math.floor(Page) || 1)) - 1) * 30);
	return { HasMore: Rows.length > 30, Rows: Rows.slice(0, 30).map((Row) => ({ Id: Row.Grant.Id, Target: TargetOf(Row.Grant), PlanKey: Row.Grant.Plan, Plan: PlanDetails(Row.Grant.Plan)?.Name ?? Row.Grant.Plan, Reason: Row.Grant.Reason, EndsAt: Row.Grant.EndsAt, RevokedAt: Row.Grant.RevokedAt, RevokedReason: Row.Grant.RevokedReason === "replaced" ? "" : Row.Grant.RevokedReason, IsReplaced: Row.Grant.RevokedReason === "replaced", IsPaid: Row.IsPaid, By: Row.By, ...NameOf(Row) })) };
}
