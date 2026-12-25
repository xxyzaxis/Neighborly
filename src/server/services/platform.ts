import "server-only";

import { constants } from "node:fs";
import { access, mkdir, statfs } from "node:fs/promises";

import { and, asc, count, desc, eq, gt, isNotNull, isNull, like, sql } from "drizzle-orm";
import { z } from "zod";

import { Audit } from "../audit";
import { Cached } from "../cached";
import { Db, Tables } from "../db";
import { QueueEmail } from "../email";
import { Env } from "../env";
import { AppError } from "../errors";
import { Jobs } from "../jobs";
import { ListMemberIds, Notify } from "../notify";
import { RequirePlatform } from "../permissions";
import type { Viewer } from "../session";
import { IsBillingOpen, MonthlyCents, PlanDetails, TargetOf } from "./billing";
import { CountMeaningful } from "./metrics";
import { ReasonText, SettleAppeals } from "./moderation";
import { ListPriorityUserIds } from "./support";
import { CountPlatformAppeals } from "./appeals";

const PageSize = 30;
const Escape = (Text: string) => Text.trim().slice(0, 80).replace(/[\\%_]/g, "\\$&");
const Offset = (Page?: number) => Math.max(0, Math.min(1000, Math.floor(Number(Page) || 1) - 1)) * PageSize;
const Rank = { user: 0, support: 1, moderator: 2, admin: 3 };

export async function CountQueues(Actor: Viewer) {
	RequirePlatform(Actor, "support");
	const Rows = await Db.execute<Record<"claims" | "sponsorships" | "escalations" | "appeals" | "tickets" | "pilots" | "ambassadors" | "failing" | "webhooks", number>>(sql`
		select (select count(*)::int from business_claims where status = 'pending') + (select count(*)::int from business_changes c join businesses b on b.id = c.business_id where c.status = 'pending' and b.removed_at is null) as claims,
			(select count(*)::int from sponsorships where status = 'pending' or (status = 'approved' and paused_at is not null and stopped_at is null)) as sponsorships,
			(select count(*)::int from reports where status = 'escalated' or (status = 'open' and (community_id is null or created_at < now() - interval '14 days'))) as escalations,
			${CountPlatformAppeals} as appeals,
			(select count(*)::int from support_tickets where status = 'open') as tickets,
			(select count(*)::int from plan_requests where status = 'pending') as pilots,
			(select count(*)::int from ambassador_applications where status = 'pending') as ambassadors,
			(select count(*)::int from subscriptions where status in ('past_due', 'unpaid')) as failing,
			(select count(*)::int from webhook_events where error is not null and created_at > now() - interval '7 days') as webhooks`);
	const Row = Rows.rows[0]!;
	return { Claims: Row.claims, Sponsorships: Row.sponsorships, Escalations: Row.escalations, Appeals: Row.appeals, Tickets: Row.tickets, Pilots: Row.pilots, Ambassadors: Row.ambassadors, Failing: Row.failing, Webhooks: Row.webhooks };
}

export async function GetPlatformOverview(Actor: Viewer) {
	RequirePlatform(Actor, "support");
	const [Queues, Numbers] = await Promise.all([CountQueues(Actor), Cached(`platform:${Actor.PlatformRole}`, MeasurePlatform)]);
	return { Queues, ...Numbers };
}

async function MeasurePlatform() {
	const [Weeks, Totals, Joined] = await Promise.all([
		CountMeaningful(12),
		Db.execute<{ people: number; joined: number; joined_before: number; active: number; communities: number; living: number }>(sql`
			select (select count(*)::int from "user") as people,
				(select count(*)::int from "user" where created_at > now() - interval '7 days') as joined,
				(select count(*)::int from "user" where created_at between now() - interval '14 days' and now() - interval '7 days') as joined_before,
				(select count(*)::int from profiles where last_seen_at > now() - interval '7 days') as active,
				(select count(*)::int from communities where deleted_at is null) as communities,
				(select count(distinct community_id)::int from posts where publish_at between now() - interval '7 days' and now() and deleted_at is null and removed_at is null) as living`),
		Db.execute<{ week: string; people: number }>(sql`
			select to_char(w.week, 'YYYY-MM-DD') as week, count(u.id)::int as people from generate_series(date_trunc('week', now()) - interval '11 weeks', date_trunc('week', now()), interval '1 week') as w(week)
			left join "user" u on date_trunc('week', u.created_at) = w.week group by w.week order by w.week`),
	]);
	const Row = Totals.rows[0]!;
	return { Weeks, Registrations: Joined.rows.map((Item) => ({ Week: Item.week, Total: Item.people })), People: Row.people, Joined: Row.joined, JoinedBefore: Row.joined_before, Active: Row.active, Communities: Row.communities, LivingCommunities: Row.living };
}

export async function ListUsers(Actor: Viewer, Filter: { Query?: string; Show?: string; Page?: number } = {}) {
	RequirePlatform(Actor, "support");
	const Text = Escape(Filter.Query ?? "");
	const Where = and(
		Text ? sql`(unaccent(${Tables.user.name}) ilike '%' || unaccent(${Text}) || '%' or ${Tables.user.email} ilike '%' || ${Text} || '%' or ${Tables.user.id} = ${Text})` : undefined,
		Filter.Show === "suspended" ? gt(Tables.Profiles.SuspendedUntil, sql`now()`) : undefined,
		Filter.Show === "staff" ? sql`${Tables.Profiles.PlatformRole} <> 'user'` : undefined,
		Filter.Show === "unconfirmed" ? eq(Tables.user.emailVerified, false) : undefined,
	);
	const Rows = await Db.select({
		Id: Tables.user.id,
		Name: Tables.user.name,
		Email: Tables.user.email,
		Image: Tables.user.image,
		EmailVerified: Tables.user.emailVerified,
		CreatedAt: Tables.user.createdAt,
		Role: Tables.Profiles.PlatformRole,
		SuspendedUntil: Tables.Profiles.SuspendedUntil,
		Communities: sql<number>`(select count(*)::int from memberships m where m.user_id = ${Tables.user.id} and m.status = 'active')`,
	})
		.from(Tables.user)
		.innerJoin(Tables.Profiles, eq(Tables.Profiles.UserId, Tables.user.id))
		.where(Where)
		.orderBy(desc(Tables.user.createdAt), asc(Tables.user.id))
		.limit(PageSize + 1)
		.offset(Offset(Filter.Page));
	const [Total] = await Db.select({ Total: count() }).from(Tables.user).innerJoin(Tables.Profiles, eq(Tables.Profiles.UserId, Tables.user.id)).where(Where);
	return { Rows: Rows.slice(0, PageSize), HasMore: Rows.length > PageSize, Total: Total!.Total };
}

export async function GetUser(Actor: Viewer, UserId: string) {
	RequirePlatform(Actor, "support");
	const [Person] = await Db.select().from(Tables.user).innerJoin(Tables.Profiles, eq(Tables.Profiles.UserId, Tables.user.id)).where(eq(Tables.user.id, UserId));
	if (!Person) throw new AppError("Not found.", "not_found");
	const [Seats, Counts, Actions, Providers] = await Promise.all([
		Db.select({ Id: Tables.Communities.Id, Name: Tables.Communities.Name, Slug: Tables.Communities.Slug, Role: Tables.Memberships.Role, Status: Tables.Memberships.Status, CreatedAt: Tables.Memberships.CreatedAt }).from(Tables.Memberships).innerJoin(Tables.Communities, eq(Tables.Communities.Id, Tables.Memberships.CommunityId)).where(eq(Tables.Memberships.UserId, UserId)).orderBy(asc(Tables.Communities.Name)).limit(100),
		Db.execute<{ posts: number; comments: number; listings: number; reported: number; reports: number; blocked: number; sessions: number }>(sql`
			select (select count(*)::int from posts where author_id = ${UserId}) as posts, (select count(*)::int from comments where author_id = ${UserId}) as comments,
				(select count(*)::int from listings where seller_id = ${UserId}) as listings, (select count(*)::int from reports where target_user_id = ${UserId}) as reported,
				(select count(*)::int from reports where reporter_id = ${UserId}) as reports, (select count(*)::int from blocks where blocked_id = ${UserId}) as blocked,
				(select count(*)::int from session where user_id = ${UserId} and expires_at > now()) as sessions`),
		Db.select({ Id: Tables.ModerationActions.Id, Kind: Tables.ModerationActions.Kind, Reason: Tables.ModerationActions.Reason, ExpiresAt: Tables.ModerationActions.ExpiresAt, ReversedAt: Tables.ModerationActions.ReversedAt, CreatedAt: Tables.ModerationActions.CreatedAt, Community: Tables.Communities.Name }).from(Tables.ModerationActions).leftJoin(Tables.Communities, eq(Tables.Communities.Id, Tables.ModerationActions.CommunityId)).where(eq(Tables.ModerationActions.TargetUserId, UserId)).orderBy(desc(Tables.ModerationActions.CreatedAt)).limit(30),
		Db.select({ Provider: Tables.account.providerId }).from(Tables.account).where(eq(Tables.account.userId, UserId)),
	]);
	await Audit(Actor.Id, "user.viewed", { TargetType: "user", TargetId: UserId });
	const Row = Counts.rows[0]!;
	const Target = Person.profiles.PlatformRole;
	const IsSelf = UserId === Actor.Id;
	return {
		Id: Person.user.id,
		Name: Person.user.name,
		Email: Person.user.email,
		EmailVerified: Person.user.emailVerified,
		Image: Person.user.image,
		CreatedAt: Person.user.createdAt,
		LastSeenAt: Person.profiles.LastSeenAt,
		OnboardedAt: Person.profiles.OnboardedAt,
		Language: Person.profiles.Language,
		Role: Target,
		SuspendedUntil: Person.profiles.SuspendedUntil && Person.profiles.SuspendedUntil > new Date() ? Person.profiles.SuspendedUntil : null,
		SuspendedReason: Person.profiles.SuspendedReason,
		Providers: Providers.map((Item) => Item.Provider),
		Counts: { Posts: Row.posts, Comments: Row.comments, Listings: Row.listings, Reported: Row.reported, Reports: Row.reports, Blocked: Row.blocked, Sessions: Row.sessions },
		Communities: Seats,
		Actions,
		CanSuspend: !IsSelf && Rank[Actor.PlatformRole] >= Rank.moderator && Rank[Target] < Rank[Actor.PlatformRole],
		CanChangeRole: !IsSelf && Actor.PlatformRole === "admin",
	};
}

async function RequireLowerPerson(Actor: Viewer, UserId: string) {
	if (UserId === Actor.Id) throw new AppError("You cannot do this to your own account.", "forbidden");
	const [Target] = await Db.select().from(Tables.Profiles).where(eq(Tables.Profiles.UserId, UserId));
	if (!Target) throw new AppError("Not found.", "not_found");
	if (Rank[Target.PlatformRole] >= Rank[Actor.PlatformRole]) throw new AppError("You cannot suspend someone with the same or a higher role.", "forbidden");
	return Target;
}

export async function SuspendUser(Actor: Viewer, UserId: string, Input: { Reason: string; Until: Date }) {
	RequirePlatform(Actor, "moderator");
	const Reason = ReasonText.parse(Input.Reason);
	const Until = z.date("Choose an end date.").parse(Input.Until);
	if (Until.getTime() < Date.now() + 3_600_000) throw new AppError("Choose an end date in the future.", "invalid", "Until");
	if (Until.getTime() > Date.now() + 366 * 86_400_000) throw new AppError("The longest suspension is one year.", "invalid", "Until");
	const Target = await RequireLowerPerson(Actor, UserId);
	if (Target.SuspendedReason === Reason && Target.SuspendedUntil?.getTime() === Until.getTime()) return;
	await Db.transaction(async (Connection) => {
		await Connection.update(Tables.Profiles).set({ SuspendedUntil: Until, SuspendedReason: Reason }).where(eq(Tables.Profiles.UserId, UserId));
		const [Action] = await Connection.insert(Tables.ModerationActions).values({ ModeratorId: Actor.Id, TargetUserId: UserId, Kind: "suspend", Reason, ExpiresAt: Until }).returning();
		await Audit(Actor.Id, "user.suspended", { TargetType: "user", TargetId: UserId, Data: { Reason, Until: Until.toISOString(), ActionId: Action!.Id } }, Connection);
		await Notify([UserId], { Kind: "moderation", Template: "Your account is suspended. Reason: {reason}", Params: { reason: Reason }, Href: "/settings/appeals", Priority: "important" }, Connection);
	});
}

export async function UnsuspendUser(Actor: Viewer, UserId: string, Note: string) {
	RequirePlatform(Actor, "moderator");
	const Reason = ReasonText.parse(Note);
	const Target = await RequireLowerPerson(Actor, UserId);
	if (!Target.SuspendedUntil || Target.SuspendedUntil < new Date()) throw new AppError("This account is not suspended.", "conflict");
	await Db.transaction(async (Connection) => {
		await Connection.update(Tables.Profiles).set({ SuspendedUntil: null, SuspendedReason: null }).where(eq(Tables.Profiles.UserId, UserId));
		const Lifted = await Connection.update(Tables.ModerationActions).set({ ReversedAt: new Date() }).where(and(eq(Tables.ModerationActions.TargetUserId, UserId), eq(Tables.ModerationActions.Kind, "suspend"), isNull(Tables.ModerationActions.ReversedAt))).returning({ Id: Tables.ModerationActions.Id });
		await SettleAppeals(Connection, Lifted.map((Row) => Row.Id));
		await Connection.insert(Tables.ModerationActions).values({ ModeratorId: Actor.Id, TargetUserId: UserId, Kind: "unsuspend", Reason });
		await Audit(Actor.Id, "user.unsuspended", { TargetType: "user", TargetId: UserId, Data: { Reason } }, Connection);
		await Notify([UserId], { Kind: "moderation", Template: "Your account is active again. You can post and message.", Href: "/home" }, Connection);
	});
}

export async function SetPlatformRole(Actor: Viewer, UserId: string, Role: "user" | "support" | "moderator" | "admin") {
	RequirePlatform(Actor, "admin");
	const Wanted = z.enum(["user", "support", "moderator", "admin"]).parse(Role);
	if (UserId === Actor.Id) throw new AppError("You cannot change your own role.", "forbidden");
	await Db.transaction(async (Connection) => {
		const [Target] = await Connection.select().from(Tables.Profiles).where(eq(Tables.Profiles.UserId, UserId)).for("update");
		if (!Target) throw new AppError("Not found.", "not_found");
		if (Target.PlatformRole === Wanted) return;
		if (Wanted !== "user" && Target.SuspendedUntil && Target.SuspendedUntil > new Date()) throw new AppError("Lift the suspension first.", "conflict");
		await Connection.update(Tables.Profiles).set({ PlatformRole: Wanted }).where(eq(Tables.Profiles.UserId, UserId));
		await Audit(Actor.Id, "user.role_changed", { TargetType: "user", TargetId: UserId, Data: { From: Target.PlatformRole, To: Wanted } }, Connection);
	});
}

export async function ListCommunitiesForPlatform(Actor: Viewer, Filter: { Query?: string; Show?: string; Page?: number } = {}) {
	RequirePlatform(Actor, "support");
	const Text = Escape(Filter.Query ?? "");
	const Where = and(
		Text ? sql`(unaccent(${Tables.Communities.Name}) ilike '%' || unaccent(${Text}) || '%' or ${Tables.Communities.Slug} ilike '%' || ${Text} || '%')` : undefined,
		Filter.Show === "closed" ? isNotNull(Tables.Communities.DeletedAt) : isNull(Tables.Communities.DeletedAt),
		Filter.Show === "verified" ? isNotNull(Tables.Communities.VerifiedAt) : undefined,
		Filter.Show === "unverified" ? isNull(Tables.Communities.VerifiedAt) : undefined,
	);
	const Rows = await Db.select({
		Id: Tables.Communities.Id,
		Name: Tables.Communities.Name,
		Slug: Tables.Communities.Slug,
		Kind: Tables.Communities.Kind,
		Privacy: Tables.Communities.Privacy,
		VerifiedAt: Tables.Communities.VerifiedAt,
		DeletedAt: Tables.Communities.DeletedAt,
		CreatedAt: Tables.Communities.CreatedAt,
		Organization: Tables.Organizations.Name,
		Owner: sql<string | null>`(select u.name from memberships m join "user" u on u.id = m.user_id where m.community_id = ${Tables.Communities.Id} and m.role = 'owner' limit 1)`,
		Members: sql<number>`(select count(*)::int from memberships m where m.community_id = ${Tables.Communities.Id} and m.status = 'active')`,
		Reports: sql<number>`(select count(*)::int from reports r where r.community_id = ${Tables.Communities.Id} and r.status in ('open', 'escalated'))`,
	})
		.from(Tables.Communities)
		.leftJoin(Tables.Organizations, eq(Tables.Organizations.Id, Tables.Communities.OrganizationId))
		.where(Where)
		.orderBy(desc(Tables.Communities.CreatedAt), asc(Tables.Communities.Id))
		.limit(PageSize + 1)
		.offset(Offset(Filter.Page));
	return { Rows: Rows.slice(0, PageSize), HasMore: Rows.length > PageSize };
}

export async function VerifyCommunity(Actor: Viewer, CommunityId: string, IsVerified: boolean) {
	RequirePlatform(Actor, "admin");
	const Where = and(eq(Tables.Communities.Id, z.uuid().parse(CommunityId)), isNull(Tables.Communities.DeletedAt));
	const [Row] = await Db.update(Tables.Communities).set({ VerifiedAt: IsVerified ? new Date() : null }).where(and(Where, IsVerified ? isNull(Tables.Communities.VerifiedAt) : isNotNull(Tables.Communities.VerifiedAt))).returning();
	if (!Row && (await Db.$count(Tables.Communities, Where)) > 0) return;
	if (!Row) throw new AppError("Not found.", "not_found");
	await Audit(Actor.Id, IsVerified ? "community.verified" : "community.unverified", { CommunityId, TargetType: "community", TargetId: CommunityId });
	await Notify(await ListMemberIds(CommunityId, "admin"), { Kind: "membership", Template: IsVerified ? "{community} is now a verified community" : "{community} is no longer a verified community", Params: { community: Row.Name }, Href: `/c/${Row.Slug}`, CommunityId });
}

export async function CloseCommunity(Actor: Viewer, CommunityId: string, Note: string) {
	RequirePlatform(Actor, "admin");
	const Reason = ReasonText.parse(Note);
	const Owners = await ListMemberIds(z.uuid().parse(CommunityId), "admin");
	await Db.transaction(async (Connection) => {
		const [Row] = await Connection.update(Tables.Communities).set({ DeletedAt: new Date() }).where(and(eq(Tables.Communities.Id, CommunityId), isNull(Tables.Communities.DeletedAt))).returning();
		if (!Row) throw new AppError("Not found.", "not_found");
		await Audit(Actor.Id, "community.closed", { CommunityId, TargetType: "community", TargetId: CommunityId, Data: { Reason } }, Connection);
		await Notify(Owners, { Kind: "moderation", Template: "{community} was closed by Neighborly. If you disagree, write to support. Reason: {reason}", Params: { community: Row.Name, reason: Reason }, Href: "/settings/support", Priority: "important" }, Connection);
	});
}

export async function RestoreCommunity(Actor: Viewer, CommunityId: string) {
	RequirePlatform(Actor, "admin");
	const [Row] = await Db.update(Tables.Communities).set({ DeletedAt: null }).where(and(eq(Tables.Communities.Id, z.uuid().parse(CommunityId)), isNotNull(Tables.Communities.DeletedAt))).returning();
	if (!Row) throw new AppError("Not found.", "not_found");
	await Audit(Actor.Id, "community.restored", { CommunityId, TargetType: "community", TargetId: CommunityId });
	await Notify(await ListMemberIds(CommunityId, "admin"), { Kind: "membership", Template: "{community} is open again", Params: { community: Row.Name }, Href: `/c/${Row.Slug}`, CommunityId });
}

export async function ListOrganizationsForPlatform(Actor: Viewer) {
	RequirePlatform(Actor, "support");
	return Db.select({
		Id: Tables.Organizations.Id,
		Name: Tables.Organizations.Name,
		Kind: Tables.Organizations.Kind,
		VerifiedAt: Tables.Organizations.VerifiedAt,
		CreatedAt: Tables.Organizations.CreatedAt,
		Communities: sql<number>`(select count(*)::int from communities c where c.organization_id = organizations.id and c.deleted_at is null)`,
		Owner: sql<string | null>`(select u.name from organization_members m join "user" u on u.id = m.user_id where m.organization_id = organizations.id and m.role = 'owner' limit 1)`,
	}).from(Tables.Organizations).orderBy(desc(Tables.Organizations.CreatedAt)).limit(200);
}

export async function VerifyOrganization(Actor: Viewer, OrganizationId: string, IsVerified: boolean) {
	RequirePlatform(Actor, "admin");
	const Where = eq(Tables.Organizations.Id, z.uuid().parse(OrganizationId));
	const [Row] = await Db.update(Tables.Organizations).set({ VerifiedAt: IsVerified ? new Date() : null }).where(and(Where, IsVerified ? isNull(Tables.Organizations.VerifiedAt) : isNotNull(Tables.Organizations.VerifiedAt))).returning();
	if (!Row && (await Db.$count(Tables.Organizations, Where)) > 0) return;
	if (!Row) throw new AppError("Not found.", "not_found");
	await Audit(Actor.Id, IsVerified ? "organization.verified" : "organization.unverified", { TargetType: "organization", TargetId: OrganizationId, Data: { Name: Row.Name } });
}

export async function ListTickets(Actor: Viewer, Status: "open" | "closed", Page?: number) {
	RequirePlatform(Actor, "support");
	const Rows = await Db.select({ Id: Tables.SupportTickets.Id, Email: Tables.SupportTickets.Email, Topic: Tables.SupportTickets.Topic, Body: Tables.SupportTickets.Body, Status: Tables.SupportTickets.Status, Reply: Tables.SupportTickets.Reply, CreatedAt: Tables.SupportTickets.CreatedAt, ClosedAt: Tables.SupportTickets.ClosedAt, UserId: Tables.SupportTickets.UserId, Name: Tables.user.name })
		.from(Tables.SupportTickets)
		.leftJoin(Tables.user, eq(Tables.user.id, Tables.SupportTickets.UserId))
		.where(eq(Tables.SupportTickets.Status, Status))
		.orderBy(Status === "open" ? asc(Tables.SupportTickets.CreatedAt) : desc(Tables.SupportTickets.CreatedAt))
		.limit(500);
	const Priority = Status === "open" ? await ListPriorityUserIds(Rows.flatMap((Row) => Row.UserId ?? [])) : new Set<string>();
	const Sorted = Rows.map((Row) => ({ ...Row, IsPriority: Row.UserId !== null && Priority.has(Row.UserId) })).sort((First, Second) => Number(Second.IsPriority) - Number(First.IsPriority));
	return { Rows: Sorted.slice(Offset(Page), Offset(Page) + PageSize), HasMore: Sorted.length > Offset(Page) + PageSize };
}

export async function AnswerTicket(Actor: Viewer, TicketId: string, Text: string) {
	RequirePlatform(Actor, "support");
	const Reply = z.string().trim().min(2, "Write an answer first.").max(5000, "Keep the answer under 5,000 characters.").parse(Text);
	const [Ticket] = await Db.update(Tables.SupportTickets).set({ Reply, Status: "closed", ClosedAt: new Date() }).where(and(eq(Tables.SupportTickets.Id, z.uuid().parse(TicketId)), eq(Tables.SupportTickets.Status, "open"))).returning();
	if (!Ticket) throw new AppError("This ticket is already closed.", "conflict");
	await QueueEmail(Ticket.UserId, Ticket.Email, { Subject: "An answer from Neighborly support", Intro: "{reply}", Outro: "You wrote to us: {question}", Values: { reply: Reply, question: Ticket.Body.length > 400 ? `${Ticket.Body.slice(0, 400)}…` : Ticket.Body } });
	await Audit(Actor.Id, "ticket.answered", { TargetType: "ticket", TargetId: TicketId });
}

export async function SetTicketStatus(Actor: Viewer, TicketId: string, Status: "open" | "closed") {
	RequirePlatform(Actor, "support");
	const Wanted = z.enum(["open", "closed"]).parse(Status);
	const Where = eq(Tables.SupportTickets.Id, z.uuid().parse(TicketId));
	const [Ticket] = await Db.update(Tables.SupportTickets).set({ Status: Wanted, ClosedAt: Wanted === "closed" ? new Date() : null }).where(and(Where, eq(Tables.SupportTickets.Status, Wanted === "closed" ? "open" : "closed"))).returning();
	if (!Ticket && (await Db.$count(Tables.SupportTickets, Where)) > 0) return;
	if (!Ticket) throw new AppError("Not found.", "not_found");
	if (Wanted === "closed" && Ticket.UserId) await Notify([Ticket.UserId], { Kind: "moderation", Template: "Your message to Neighborly support was closed without an answer. Write again if you still need help.", Href: "/settings/support" });
	else if (Wanted === "closed") await QueueEmail(null, Ticket.Email, { Subject: "Your message to Neighborly support was closed", Intro: "We closed your message without an answer. If you still need help, write to us again.", Outro: "You wrote to us: {question}", Values: { question: Ticket.Body.length > 400 ? `${Ticket.Body.slice(0, 400)}…` : Ticket.Body } });
	await Audit(Actor.Id, Wanted === "closed" ? "ticket.closed" : "ticket.reopened", { TargetType: "ticket", TargetId: TicketId });
}

export async function GetRevenue(Actor: Viewer) {
	RequirePlatform(Actor, "admin");
	const [Running, Months, Changes] = await Promise.all([
		Db.select({ Plan: Tables.Subscriptions.Plan, Interval: Tables.Subscriptions.Interval, Status: Tables.Subscriptions.Status, CancelAtPeriodEnd: Tables.Subscriptions.CancelAtPeriodEnd }).from(Tables.Subscriptions).where(sql`${Tables.Subscriptions.Status} in ('active', 'trialing', 'past_due')`),
		Db.execute<{ month: string; cents: number }>(sql`
			select to_char(m.month, 'YYYY-MM-DD') as month, coalesce(sum(p.amount_cents), 0)::int as cents from generate_series(date_trunc('month', now()) - interval '11 months', date_trunc('month', now()), interval '1 month') as m(month)
			left join payments p on p.status = 'paid' and date_trunc('month', p.created_at) = m.month group by m.month order by m.month`),
		Db.execute<{ started: number; ended: number; lost: number }>(sql`
			select count(*) filter (where action = 'subscription.activated')::int as started, count(*) filter (where action = 'subscription.canceled')::int as ended,
				coalesce(sum((data->>'PreviousMonthlyCents')::int) filter (where action = 'subscription.canceled'), 0)::int as lost
			from audit_logs where created_at > now() - interval '30 days' and action in ('subscription.activated', 'subscription.canceled') and actor_id is null`),
	]);
	const Healthy = Running.filter((Row) => Row.Status !== "trialing");
	const Monthly = (Rows: typeof Running) => Rows.reduce((Sum, Row) => Sum + MonthlyCents(Row.Plan, Row.Interval), 0);
	const Change = Changes.rows[0]!;
	const AtStart = Healthy.length - Change.started + Change.ended;
	const Plans = [...new Set(Healthy.map((Row) => Row.Plan))].map((Plan) => {
		const Rows = Healthy.filter((Row) => Row.Plan === Plan);
		return { Plan, Name: PlanDetails(Plan)?.Name ?? Plan, Count: Rows.length, MonthlyCents: Monthly(Rows) };
	}).sort((First, Second) => Second.MonthlyCents - First.MonthlyCents);
	return {
		IsOpen: IsBillingOpen(),
		MonthlyCents: Monthly(Healthy),
		AtRiskCents: Monthly(Healthy.filter((Row) => Row.Status === "past_due")),
		EndingCents: Monthly(Healthy.filter((Row) => Row.CancelAtPeriodEnd)),
		Paying: Healthy.length,
		Started: Change.started,
		Ended: Change.ended,
		LostCents: Change.lost,
		ChurnRate: AtStart > 0 ? Change.ended / AtStart : null,
		Months: Months.rows.map((Row) => ({ Month: Row.month, Cents: Row.cents })),
		Plans,
	};
}

export async function ListSubscriptions(Actor: Viewer, Filter: { Show?: string; Page?: number } = {}) {
	RequirePlatform(Actor, "admin");
	const Status = Filter.Show === "failing" ? sql`${Tables.Subscriptions.Status} in ('past_due', 'unpaid')` : Filter.Show === "ended" ? sql`${Tables.Subscriptions.Status} = 'canceled'` : sql`${Tables.Subscriptions.Status} in ('active', 'trialing', 'past_due', 'unpaid')`;
	const Rows = await Db.select({
		Subscription: Tables.Subscriptions,
		Name: sql<string>`coalesce(${Tables.Communities.Name}, ${Tables.Businesses.Name}, ${Tables.Organizations.Name})`,
		LastFailure: sql<string | null>`(select max(p.created_at) from payments p where p.subscription_id = ${Tables.Subscriptions.Id} and p.status = 'failed')`,
	})
		.from(Tables.Subscriptions)
		.leftJoin(Tables.Communities, eq(Tables.Communities.Id, Tables.Subscriptions.CommunityId))
		.leftJoin(Tables.Businesses, eq(Tables.Businesses.Id, Tables.Subscriptions.BusinessId))
		.leftJoin(Tables.Organizations, eq(Tables.Organizations.Id, Tables.Subscriptions.OrganizationId))
		.where(Status)
		.orderBy(desc(Tables.Subscriptions.UpdatedAt), asc(Tables.Subscriptions.Id))
		.limit(PageSize + 1)
		.offset(Offset(Filter.Page));
	return {
		Rows: Rows.slice(0, PageSize).map(({ Subscription, Name, LastFailure }) => ({ Id: Subscription.Id, Name, Kind: TargetOf(Subscription).Kind, Plan: PlanDetails(Subscription.Plan)?.Name ?? Subscription.Plan, Interval: Subscription.Interval, Status: Subscription.Status, MonthlyCents: MonthlyCents(Subscription.Plan, Subscription.Interval), CurrentPeriodEnd: Subscription.CurrentPeriodEnd, CancelAtPeriodEnd: Subscription.CancelAtPeriodEnd, StripeSubscriptionId: Subscription.StripeSubscriptionId, LastFailure: LastFailure ? new Date(LastFailure) : null })),
		HasMore: Rows.length > PageSize,
	};
}

export async function ListPaymentFailures(Actor: Viewer) {
	RequirePlatform(Actor, "admin");
	return Db.select({ Id: Tables.Payments.Id, AmountCents: Tables.Payments.AmountCents, Currency: Tables.Payments.Currency, CreatedAt: Tables.Payments.CreatedAt, InvoiceId: Tables.Payments.StripeInvoiceId, Plan: Tables.Subscriptions.Plan, Status: Tables.Subscriptions.Status, Name: sql<string>`coalesce(${Tables.Communities.Name}, ${Tables.Businesses.Name}, ${Tables.Organizations.Name}, '')` })
		.from(Tables.Payments)
		.leftJoin(Tables.Subscriptions, eq(Tables.Subscriptions.Id, Tables.Payments.SubscriptionId))
		.leftJoin(Tables.Communities, eq(Tables.Communities.Id, Tables.Subscriptions.CommunityId))
		.leftJoin(Tables.Businesses, eq(Tables.Businesses.Id, Tables.Subscriptions.BusinessId))
		.leftJoin(Tables.Organizations, eq(Tables.Organizations.Id, Tables.Subscriptions.OrganizationId))
		.where(eq(Tables.Payments.Status, "failed"))
		.orderBy(desc(Tables.Payments.CreatedAt))
		.limit(50);
}

export async function ListWebhooks(Actor: Viewer, IsOnlyProblems: boolean, Page?: number) {
	RequirePlatform(Actor, "admin");
	const Rows = await Db.select().from(Tables.WebhookEvents).where(IsOnlyProblems ? isNotNull(Tables.WebhookEvents.Error) : undefined).orderBy(desc(Tables.WebhookEvents.CreatedAt)).limit(PageSize + 1).offset(Offset(Page));
	return { Rows: Rows.slice(0, PageSize), HasMore: Rows.length > PageSize };
}

export async function CheckStorage() {
	await mkdir(Env.STORAGE_DIR, { recursive: true });
	await access(Env.STORAGE_DIR, constants.W_OK);
	const Space = await statfs(Env.STORAGE_DIR);
	return { FreeBytes: Space.bavail * Space.bsize, TotalBytes: Space.blocks * Space.bsize };
}

export async function GetHealth(Actor: Viewer) {
	RequirePlatform(Actor, "support");
	const Before = performance.now();
	await Db.execute(sql`select 1`);
	const DatabaseMs = Math.round((performance.now() - Before) * 10) / 10;
	const [Database, Errors, Runs, Mail, Files, Storage, Push] = await Promise.all([
		Db.execute<{ bytes: string; connections: number; ceiling: number }>(sql`select pg_database_size(current_database()) as bytes, (select count(*)::int from pg_stat_activity where datname = current_database()) as connections, current_setting('max_connections')::int as ceiling`),
		Db.execute<{ source: string; message: string; total: number; day: number; last: string; path: string }>(sql`select source, message, count(*)::int as total, count(*) filter (where created_at > now() - interval '1 day')::int as day, max(created_at) as last, (array_agg(path order by created_at desc))[1] as path from error_logs where created_at > now() - interval '7 days' group by source, message order by max(created_at) desc limit 20`),
		Db.execute<{ name: string; started_at: string; processed: number; error: string | null; failures: number }>(sql`select distinct on (name) name, started_at, processed, error, (select count(*)::int from job_runs f where f.name = r.name and f.error is not null and f.started_at > now() - interval '1 day') as failures from job_runs r order by name, started_at desc`),
		Db.execute<{ waiting: number; oldest: string | null; stuck: number; sent: number }>(sql`select count(*) filter (where sent_at is null)::int as waiting, min(created_at) filter (where sent_at is null) as oldest, count(*) filter (where sent_at is null and attempts > 0)::int as stuck, count(*) filter (where sent_at > now() - interval '1 day')::int as sent from email_outbox`),
		Db.execute<{ files: number; bytes: string }>(sql`select count(*)::int as files, coalesce(sum(bytes), 0) as bytes from media`),
		CheckStorage().catch(() => null),
		Db.execute<{ waiting: number; oldest: string | null }>(sql`select count(*)::int as waiting, min(created_at) as oldest from notifications where delivered_at is null and (wants_push or wants_email)`),
	]);
	const Base = Database.rows[0]!;
	const Outbox = Mail.rows[0]!;
	const Names = [...new Set([...Object.keys(Jobs), ...Runs.rows.map((Row) => Row.name)])].sort();
	return {
		Database: { Ms: DatabaseMs, Bytes: Number(Base.bytes), Connections: Base.connections, Ceiling: Base.ceiling },
		Storage: Storage && { ...Storage, Files: Files.rows[0]!.files, Bytes: Number(Files.rows[0]!.bytes) },
		Email: { Waiting: Outbox.waiting, Oldest: Outbox.oldest ? new Date(Outbox.oldest) : null, Stuck: Outbox.stuck, Sent: Outbox.sent },
		Delivery: { Waiting: Push.rows[0]!.waiting, Oldest: Push.rows[0]!.oldest ? new Date(Push.rows[0]!.oldest) : null },
		Errors: Errors.rows.map((Row) => ({ Source: Row.source, Message: Row.message, Total: Row.total, Day: Row.day, Last: new Date(Row.last), Path: Row.path })),
		Jobs: Names.map((Name) => {
			const Run = Runs.rows.find((Row) => Row.name === Name);
			return { Name, LastAt: Run ? new Date(Run.started_at) : null, Processed: Run?.processed ?? 0, Error: Run?.error ?? null, Failures: Run?.failures ?? 0 };
		}),
		Services: { Email: Boolean(Env.SMTP_URL), Payments: IsBillingOpen(), Push: Boolean(Env.VAPID_PUBLIC_KEY && Env.VAPID_PRIVATE_KEY), Google: Boolean(Env.GOOGLE_CLIENT_ID && Env.GOOGLE_CLIENT_SECRET), Apple: Boolean(Env.APPLE_CLIENT_ID && Env.APPLE_CLIENT_SECRET), Intelligence: Boolean(Env.ANTHROPIC_API_KEY) },
	};
}

export async function ListAbuseSignals(Actor: Viewer) {
	RequirePlatform(Actor, "moderator");
	const Rows = await Db.execute<{ kind: "reports" | "posting" | "contacts" | "blocks"; user_id: string; name: string; image: string | null; amount: number; created_at: string; suspended: boolean }>(sql`
		with found as (
			select 'reports' as kind, target_user_id as user_id, count(distinct reporter_id)::int as amount from reports where created_at > now() - interval '14 days' and status <> 'dismissed' and target_user_id is not null group by target_user_id having count(distinct reporter_id) >= 3
			union all select 'posting', author_id, count(*)::int from (select author_id from posts where created_at > now() - interval '1 hour' and author_id is not null union all select author_id from comments where created_at > now() - interval '1 hour' and author_id is not null) x group by author_id having count(*) >= 20
			union all select 'contacts', first.sender_id, count(*)::int from (select distinct on (conversation_id) conversation_id, sender_id, created_at from messages order by conversation_id, created_at) first where first.created_at > now() - interval '1 day' and first.sender_id is not null group by first.sender_id having count(*) >= 10
			union all select 'blocks', blocked_id, count(*)::int from blocks where created_at > now() - interval '14 days' group by blocked_id having count(*) >= 3
		)
		select f.kind, f.user_id, u.name, u.image, f.amount, u.created_at, coalesce(p.suspended_until > now(), false) as suspended
		from found f join "user" u on u.id = f.user_id join profiles p on p.user_id = u.id order by f.amount desc limit 100`);
	return Rows.rows.map((Row) => ({ Kind: Row.kind, UserId: Row.user_id, Name: Row.name, Image: Row.image, Amount: Row.amount, MemberSince: new Date(Row.created_at), IsSuspended: Row.suspended }));
}

async function NameTargets(Rows: { TargetType: string; TargetId: string; Data: Record<string, unknown> }[]) {
	const IdsOf = (Kind: string) => sql.param([...new Set(Rows.flatMap((Row) => [...(Row.TargetType === Kind ? [Row.TargetId] : []), ...(Kind === "user" && typeof Row.Data.UserId === "string" ? [Row.Data.UserId] : [])]))]);
	const Found = await Db.execute<{ kind: string; id: string; name: string; href: string | null }>(sql`
		select 'user' as kind, id, name, '/platform/users/' || id as href from "user" where id = any(${IdsOf("user")}::text[])
		union all select 'business', id::text, name, case when removed_at is null then '/directory/' || slug end from businesses where id::text = any(${IdsOf("business")}::text[])
		union all select 'sponsorship', s.id::text, s.title || ', ' || b.name, '/platform/sponsorships?show=' || s.status from sponsorships s join businesses b on b.id = s.business_id where s.id::text = any(${IdsOf("sponsorship")}::text[])
		union all select 'review', r.id::text, b.name, '/directory/' || b.slug from business_reviews r join businesses b on b.id = r.business_id where r.id::text = any(${IdsOf("review")}::text[])
		union all select 'community', id::text, name, null from communities where id::text = any(${IdsOf("community")}::text[])
		union all select 'organization', id::text, name, null from organizations where id::text = any(${IdsOf("organization")}::text[])
		union all select 'event', id::text, title, null from events where id::text = any(${IdsOf("event")}::text[])
		union all select 'flag', key, key, '/platform/flags' from feature_flags where key = any(${IdsOf("flag")}::text[])`);
	return new Map(Found.rows.map((Row) => [`${Row.kind}:${Row.id}`, { Name: Row.name, Href: Row.href }]));
}

export type AuditEntry = Awaited<ReturnType<typeof ListAudit>>["Rows"][number];

export async function ListAudit(Actor: Viewer, Filter: { Area?: string; Query?: string; Page?: number } = {}) {
	RequirePlatform(Actor, "admin");
	const Text = Escape(Filter.Query ?? "");
	const Rows = await Db.select({ Id: Tables.AuditLogs.Id, Action: Tables.AuditLogs.Action, TargetType: Tables.AuditLogs.TargetType, TargetId: Tables.AuditLogs.TargetId, Data: Tables.AuditLogs.Data, CreatedAt: Tables.AuditLogs.CreatedAt, ActorId: Tables.AuditLogs.ActorId, ActorName: Tables.user.name, Community: Tables.Communities.Name })
		.from(Tables.AuditLogs)
		.leftJoin(Tables.user, eq(Tables.user.id, Tables.AuditLogs.ActorId))
		.leftJoin(Tables.Communities, eq(Tables.Communities.Id, Tables.AuditLogs.CommunityId))
		.where(and(Filter.Area ? like(Tables.AuditLogs.Action, `${Escape(Filter.Area)}.%`) : undefined, Text ? sql`(${Tables.user.name} ilike '%' || ${Text} || '%' or ${Tables.AuditLogs.TargetId} = ${Text} or ${Tables.AuditLogs.Action} ilike '%' || ${Text} || '%')` : undefined))
		.orderBy(desc(Tables.AuditLogs.CreatedAt), asc(Tables.AuditLogs.Id))
		.limit(PageSize + 1)
		.offset(Offset(Filter.Page));
	const Areas = await Db.execute<{ area: string }>(sql`select distinct split_part(action, '.', 1) as area from audit_logs order by 1`);
	const Shown = Rows.slice(0, PageSize);
	const Subjects = await NameTargets(Shown);
	const PersonOf = (Row: (typeof Shown)[number]) => (typeof Row.Data.UserId === "string" ? Row.Data.UserId : Row.TargetType === "user" ? Row.TargetId : "");
	return { Rows: Shown.map((Row) => ({ ...Row, Person: Subjects.get(`user:${PersonOf(Row)}`)?.Name ?? null, Subject: Row.TargetType === "user" ? null : (Subjects.get(`${Row.TargetType}:${Row.TargetId}`)?.Name ?? null), Href: Subjects.get(`${Row.TargetType}:${Row.TargetId}`)?.Href ?? null })), HasMore: Rows.length > PageSize, Areas: Areas.rows.map((Row) => Row.area) };
}
