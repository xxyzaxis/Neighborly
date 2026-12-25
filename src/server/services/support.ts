import "server-only";

import { and, desc, eq, inArray, isNotNull, or, sql } from "drizzle-orm";
import { z } from "zod";

import { SupportTopics } from "@/features/account/labels";
import { CommunityPlans, type CommunityPlan } from "@/lib/plans";

import { Db, Tables } from "../db";
import { QueueEmail } from "../email";
import { Env } from "../env";
import { IsGranted } from "../plans";
import { RateLimit } from "../ratelimit";
import type { Viewer } from "../session";
import { EmailAddress } from "./account";

const TicketInput = z.object({
	Email: EmailAddress,
	Topic: z.enum(Object.keys(SupportTopics) as [keyof typeof SupportTopics], "Choose a topic."),
	Body: z.string().trim().min(15, "Tell us a little more, at least a sentence.").max(5000, "Use 5,000 characters or fewer."),
});

export async function CreateTicket(Actor: Viewer | null, Input: { Email?: string; Topic: string; Body: string }, Address: string) {
	const Values = TicketInput.parse({ ...Input, Email: Actor?.Email ?? Input.Email });
	await RateLimit(`ticket:${Actor?.Id ?? Address}`, Actor || Env.DEMO_MODE ? 8 : 4, 86_400);
	const [Row] = await Db.insert(Tables.SupportTickets).values({ ...Values, UserId: Actor?.Id ?? null }).returning({ Id: Tables.SupportTickets.Id });
	if (Actor) await QueueEmail(Actor.Id, Actor.Email, { Subject: "We got your message", Intro: "Thank you for writing to Neighborly support. We read every message and reply by email. You can also see the reply under Settings, Help and support.", Action: "See your messages", Url: `${Env.APP_URL}/settings/support` });
	return { Id: Row!.Id };
}

export async function ListMyTickets(Actor: Viewer) {
	return Db.select({ Id: Tables.SupportTickets.Id, Topic: Tables.SupportTickets.Topic, Body: Tables.SupportTickets.Body, Status: Tables.SupportTickets.Status, Reply: Tables.SupportTickets.Reply, CreatedAt: Tables.SupportTickets.CreatedAt, ClosedAt: Tables.SupportTickets.ClosedAt }).from(Tables.SupportTickets).where(eq(Tables.SupportTickets.UserId, Actor.Id)).orderBy(desc(Tables.SupportTickets.CreatedAt)).limit(50);
}

export async function ListPriorityUserIds(UserIds: string[]) {
	const Plans = (Object.keys(CommunityPlans) as CommunityPlan[]).filter((Plan) => CommunityPlans[Plan].Entitlements.PrioritySupport);
	if (UserIds.length === 0) return new Set<string>();
	const Rows = await Db.selectDistinct({ UserId: Tables.Memberships.UserId })
		.from(Tables.Memberships)
		.innerJoin(Tables.Communities, eq(Tables.Communities.Id, Tables.Memberships.CommunityId))
		.innerJoin(Tables.Subscriptions, or(eq(Tables.Subscriptions.CommunityId, Tables.Communities.Id), and(isNotNull(Tables.Communities.OrganizationId), eq(Tables.Subscriptions.OrganizationId, Tables.Communities.OrganizationId))))
		.where(and(inArray(Tables.Memberships.UserId, UserIds), eq(Tables.Memberships.Status, "active"), inArray(Tables.Memberships.Role, ["admin", "owner"]), inArray(Tables.Subscriptions.Plan, Plans), inArray(Tables.Subscriptions.Status, ["active", "trialing"]), sql`(${Tables.Subscriptions.CurrentPeriodEnd} is null or ${Tables.Subscriptions.CurrentPeriodEnd} > now() - interval '3 days')`));
	const Pilots = await Db.selectDistinct({ UserId: Tables.Memberships.UserId })
		.from(Tables.Memberships)
		.innerJoin(Tables.Communities, eq(Tables.Communities.Id, Tables.Memberships.CommunityId))
		.innerJoin(Tables.PlanGrants, or(eq(Tables.PlanGrants.CommunityId, Tables.Communities.Id), eq(Tables.PlanGrants.OrganizationId, Tables.Communities.OrganizationId)))
		.where(and(inArray(Tables.Memberships.UserId, UserIds), eq(Tables.Memberships.Status, "active"), inArray(Tables.Memberships.Role, ["admin", "owner"]), inArray(Tables.PlanGrants.Plan, Plans), IsGranted));
	return new Set([...Rows, ...Pilots].map((Row) => Row.UserId));
}
