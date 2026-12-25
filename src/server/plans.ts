import "server-only";

import { and, eq, gt, inArray, isNull, or, sql } from "drizzle-orm";
import { cache } from "react";

import { BusinessPlans, CommunityPlans, type CommunityEntitlements, type CommunityPlan } from "@/lib/plans";

import { Db, Tables } from "./db";
import { AppError } from "./errors";

const { Subscriptions, PlanGrants } = Tables;

export function IsLive(Row: typeof Subscriptions.$inferSelect) {
	if (Row.Status === "active" || Row.Status === "trialing") return !Row.CurrentPeriodEnd || Row.CurrentPeriodEnd.getTime() + 3 * 86_400_000 > Date.now();
	return Row.Status === "past_due" && Row.CurrentPeriodEnd !== null && Row.CurrentPeriodEnd.getTime() + 14 * 86_400_000 > Date.now();
}

export const IsGranted = and(isNull(PlanGrants.RevokedAt), gt(PlanGrants.EndsAt, sql`now()`))!;

function BestPlan(Sources: { Plan: string; PilotUntil: Date | null }[]) {
	const Order = Object.keys(CommunityPlans);
	const [Best] = Sources.filter((Source) => Source.Plan in CommunityPlans).sort((First, Second) => Order.indexOf(Second.Plan) - Order.indexOf(First.Plan) || Number(First.PilotUntil !== null) - Number(Second.PilotUntil !== null));
	const Plan = (Best?.Plan ?? "free") as CommunityPlan;
	return { Plan, Entitlements: CommunityPlans[Plan].Entitlements, PilotUntil: Best?.PilotUntil ?? null };
}

export const GetCommunityPlan = cache(async (CommunityId: string) => {
	const [Community] = await Db.select({ OrganizationId: Tables.Communities.OrganizationId }).from(Tables.Communities).where(eq(Tables.Communities.Id, CommunityId));
	const OrganizationId = Community?.OrganizationId ?? null;
	const [Rows, Grants] = await Promise.all([
		Db.select().from(Subscriptions).where(OrganizationId ? or(eq(Subscriptions.CommunityId, CommunityId), eq(Subscriptions.OrganizationId, OrganizationId)) : eq(Subscriptions.CommunityId, CommunityId)),
		Db.select().from(PlanGrants).where(and(IsGranted, OrganizationId ? or(eq(PlanGrants.CommunityId, CommunityId), eq(PlanGrants.OrganizationId, OrganizationId)) : eq(PlanGrants.CommunityId, CommunityId))),
	]);
	const Paid = Rows.filter(IsLive);
	const Free = Grants.filter((Grant) => !Paid.some((Row) => (Grant.CommunityId ? Row.CommunityId === Grant.CommunityId : Row.OrganizationId === Grant.OrganizationId)));
	return BestPlan([...Paid.map((Row) => ({ Plan: Row.Plan, PilotUntil: null })), ...Free.map((Grant) => ({ Plan: Grant.Plan, PilotUntil: Grant.EndsAt }))]);
});

export async function HasOrganizationPlan(OrganizationId: string) {
	const [Rows, Grants] = await Promise.all([Db.select().from(Subscriptions).where(eq(Subscriptions.OrganizationId, OrganizationId)), Db.select().from(PlanGrants).where(and(IsGranted, eq(PlanGrants.OrganizationId, OrganizationId)))]);
	return Rows.some((Row) => IsLive(Row) && ["organization", "municipal"].includes(Row.Plan)) || Grants.length > 0;
}

export async function RequireEntitlement(CommunityId: string, Key: { [Name in keyof CommunityEntitlements]: CommunityEntitlements[Name] extends boolean ? Name : never }[keyof CommunityEntitlements]) {
	const { Entitlements } = await GetCommunityPlan(CommunityId);
	if (!Entitlements[Key]) throw new AppError("This is part of Community Pro. An administrator can upgrade under Billing.", "upgrade_required");
}

export const MayHavePro = sql`(exists (select 1 from subscriptions s where s.business_id = businesses.id and s.plan = 'business_pro') or exists (select 1 from plan_grants g where g.business_id = businesses.id and g.revoked_at is null and g.ends_at > now()))`;

export async function GetBusinessPlans(BusinessIds: string[]) {
	if (BusinessIds.length === 0) return new Set<string>();
	const [Rows, Grants] = await Promise.all([
		Db.select().from(Subscriptions).where(and(inArray(Subscriptions.BusinessId, BusinessIds), eq(Subscriptions.Plan, "business_pro"))),
		Db.select({ BusinessId: PlanGrants.BusinessId }).from(PlanGrants).where(and(IsGranted, inArray(PlanGrants.BusinessId, BusinessIds))),
	]);
	return new Set([...Rows.filter(IsLive), ...Grants].map((Row) => Row.BusinessId!));
}

export async function GetBusinessPlan(BusinessId: string) {
	const [Rows, [Grant]] = await Promise.all([Db.select().from(Subscriptions).where(and(eq(Subscriptions.BusinessId, BusinessId), eq(Subscriptions.Plan, "business_pro"))), Db.select().from(PlanGrants).where(and(IsGranted, eq(PlanGrants.BusinessId, BusinessId)))]);
	const IsPaid = Rows.some(IsLive);
	const Plan = IsPaid || Grant ? ("business_pro" as const) : ("business_free" as const);
	return { Plan, Entitlements: BusinessPlans[Plan].Entitlements, PilotUntil: IsPaid ? null : (Grant?.EndsAt ?? null) };
}
