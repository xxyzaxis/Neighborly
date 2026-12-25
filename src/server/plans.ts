import "server-only";

import { and, eq, inArray, or } from "drizzle-orm";
import { cache } from "react";

import { BusinessPlans, CommunityPlans, type CommunityEntitlements, type CommunityPlan } from "@/lib/plans";

import { Db, Tables } from "./db";
import { AppError } from "./errors";

function IsLive(Row: typeof Tables.Subscriptions.$inferSelect) {
	if (Row.Status === "active" || Row.Status === "trialing") return !Row.CurrentPeriodEnd || Row.CurrentPeriodEnd.getTime() + 3 * 86_400_000 > Date.now();
	return Row.Status === "past_due" && Row.CurrentPeriodEnd !== null && Row.CurrentPeriodEnd.getTime() + 14 * 86_400_000 > Date.now();
}

export const GetCommunityPlan = cache(async (CommunityId: string) => {
	const [Community] = await Db.select({ OrganizationId: Tables.Communities.OrganizationId }).from(Tables.Communities).where(eq(Tables.Communities.Id, CommunityId));
	const Rows = await Db.select().from(Tables.Subscriptions).where(Community?.OrganizationId ? or(eq(Tables.Subscriptions.CommunityId, CommunityId), eq(Tables.Subscriptions.OrganizationId, Community.OrganizationId)) : eq(Tables.Subscriptions.CommunityId, CommunityId));
	const Live = Rows.filter(IsLive).map((Row) => Row.Plan).filter((Plan): Plan is CommunityPlan => Plan in CommunityPlans);
	const Order = Object.keys(CommunityPlans) as CommunityPlan[];
	const Plan = Live.sort((First, Second) => Order.indexOf(Second) - Order.indexOf(First))[0] ?? "free";
	return { Plan, Entitlements: CommunityPlans[Plan].Entitlements };
});

export async function RequireEntitlement(CommunityId: string, Key: { [Name in keyof CommunityEntitlements]: CommunityEntitlements[Name] extends boolean ? Name : never }[keyof CommunityEntitlements]) {
	const { Entitlements } = await GetCommunityPlan(CommunityId);
	if (!Entitlements[Key]) throw new AppError("This is part of Community Pro. An administrator can upgrade under Billing.", "upgrade_required");
}

export async function GetBusinessPlans(BusinessIds: string[]) {
	if (BusinessIds.length === 0) return new Set<string>();
	const Rows = await Db.select().from(Tables.Subscriptions).where(and(inArray(Tables.Subscriptions.BusinessId, BusinessIds), eq(Tables.Subscriptions.Plan, "business_pro")));
	return new Set(Rows.filter(IsLive).map((Row) => Row.BusinessId!));
}

export async function GetBusinessPlan(BusinessId: string) {
	const Plan = (await GetBusinessPlans([BusinessId])).has(BusinessId) ? ("business_pro" as const) : ("business_free" as const);
	return { Plan, Entitlements: BusinessPlans[Plan].Entitlements };
}
