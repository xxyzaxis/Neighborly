import "server-only";

import { hashPassword, verifyPassword } from "better-auth/crypto";
import { and, asc, desc, eq, gt, inArray, isNull, like, ne, or, sql } from "drizzle-orm";
import { z } from "zod";

import { Audit } from "../audit";
import { Db, Tables } from "../db";
import { QueueEmail } from "../email";
import { Env } from "../env";
import { AppError } from "../errors";
import { DeleteMediaFiles } from "../media";
import { Notify } from "../notify";
import { RateLimit } from "../ratelimit";
import type { Viewer } from "../session";
import { DescribeTarget, TargetOf } from "./billing";
import { CancelEvent } from "./events";
import { KeepReports } from "./evidence";
import { PersonName } from "./profiles";

export const TermsVersion = "2026-12-draft";
export const Password = z.string().min(10, "Use at least 10 characters.").max(128, "Use 128 characters or fewer.").refine((Value) => new Set(Value).size > 3, "Choose a password that is harder to guess.");
export const EmailAddress = z.string().trim().toLowerCase().pipe(z.email("Enter a valid email address.").max(254, "Enter a valid email address."));

const RegistrationInput = z.object({
	Name: PersonName,
	Email: EmailAddress,
	Password,
	IsAdult: z.literal(true, "You need to be 18 or older to use Neighborly."),
	HasAccepted: z.literal(true, "Accept the terms to create an account."),
}).refine((Value) => !Value.Password.toLowerCase().includes(Value.Email.split("@")[0]!) || Value.Email.split("@")[0]!.length < 4, { message: "Your password should not contain your email.", path: ["Password"] });

export function ParseRegistration(Input: unknown) {
	return RegistrationInput.parse(Input);
}

export function RequireRealAccounts() {
	if (Env.PUBLIC_DEMO) throw new AppError("This is a public demo, so it does not take real emails or passwords.", "forbidden");
}

export async function LimitRegistration(Address: string, Email: string) {
	RequireRealAccounts();
	await RateLimit(`register:${Address}`, Env.DEMO_MODE ? 500 : 8, 3600);
	await RateLimit(`register:${Email}`, 4, 3600);
}

export async function RecordTerms(UserId: string) {
	const Changed = await Db.update(Tables.Profiles).set({ TermsAcceptedAt: new Date() }).where(and(eq(Tables.Profiles.UserId, UserId), isNull(Tables.Profiles.TermsAcceptedAt))).returning({ UserId: Tables.Profiles.UserId });
	if (Changed.length > 0) await Audit(UserId, "account.terms", { TargetType: "user", TargetId: UserId, Data: { Version: TermsVersion, IsAdult: true } });
}

export async function AcceptTerms(Actor: Viewer, Input: { IsAdult: boolean; HasAccepted: boolean }) {
	if (!Input.IsAdult) throw new AppError("You need to be 18 or older to use Neighborly.", "invalid", "IsAdult");
	if (!Input.HasAccepted) throw new AppError("Accept the terms to create an account.", "invalid", "HasAccepted");
	await RecordTerms(Actor.Id);
}

export async function HasAcceptedTerms(Actor: Viewer) {
	const [Row] = await Db.select({ At: Tables.Profiles.TermsAcceptedAt }).from(Tables.Profiles).where(eq(Tables.Profiles.UserId, Actor.Id));
	return Boolean(Row?.At);
}

export async function FinishOnboarding(Actor: Viewer) {
	if (Actor.OnboardedAt) return;
	if (!(await HasAcceptedTerms(Actor))) throw new AppError("Accept the terms to create an account.", "invalid", "HasAccepted");
	await Db.update(Tables.Profiles).set({ OnboardedAt: new Date() }).where(eq(Tables.Profiles.UserId, Actor.Id));
}

export async function CheckPassword(Actor: Viewer, Typed: string) {
	await RateLimit(`password:${Actor.Id}`, 8, 900);
	const [Credential] = await Db.select({ Hash: Tables.account.password }).from(Tables.account).where(and(eq(Tables.account.userId, Actor.Id), eq(Tables.account.providerId, "credential")));
	if (!Credential?.Hash) return false;
	if (!(await verifyPassword({ hash: Credential.Hash, password: Typed.slice(0, 128) }))) throw new AppError("That is not your current password.", "invalid", "Password");
	return true;
}

export type Proof = { Password?: string; SessionId: string };

export async function RequireProof(Actor: Viewer, Given: Proof) {
	if (await HasPassword(Actor)) {
		if (!Given.Password) throw new AppError("Enter your current password.", "invalid", "Password");
		await CheckPassword(Actor, Given.Password);
		return;
	}
	const [Current] = await Db.select({ CreatedAt: Tables.session.createdAt }).from(Tables.session).where(and(eq(Tables.session.id, Given.SessionId), eq(Tables.session.userId, Actor.Id)));
	if (!Current || Current.CreatedAt.getTime() < Date.now() - 15 * 60_000) throw new AppError("For safety, sign out and sign in again, then do this within 15 minutes.", "forbidden");
}

export async function HasPassword(Actor: Viewer) {
	const [Credential] = await Db.select({ Hash: Tables.account.password }).from(Tables.account).where(and(eq(Tables.account.userId, Actor.Id), eq(Tables.account.providerId, "credential")));
	return Boolean(Credential?.Hash);
}

export async function ChangePassword(Actor: Viewer, Given: Proof, NewPassword: string) {
	RequireRealAccounts();
	const Next = Password.safeParse(NewPassword);
	if (!Next.success) throw new AppError(Next.error.issues[0]!.message, "invalid", "NewPassword");
	await RequireProof(Actor, Given);
	const Hash = await hashPassword(Next.data);
	await Db.transaction(async (Connection) => {
		const Updated = await Connection.update(Tables.account).set({ password: Hash, updatedAt: new Date() }).where(and(eq(Tables.account.userId, Actor.Id), eq(Tables.account.providerId, "credential"))).returning({ id: Tables.account.id });
		if (Updated.length === 0) await Connection.insert(Tables.account).values({ id: crypto.randomUUID(), accountId: Actor.Id, providerId: "credential", userId: Actor.Id, password: Hash });
		await Connection.delete(Tables.session).where(and(eq(Tables.session.userId, Actor.Id), ne(Tables.session.id, Given.SessionId)));
	});
	await QueueEmail(Actor.Id, Actor.Email, { Urgency: "account", Subject: "Your Neighborly password was changed", Intro: "The password for your account was just changed and all other devices were signed out.", Action: "Review security settings", Url: `${Env.APP_URL}/settings/security`, Outro: "If this was not you, reset your password right away and write to our support." });
}

export async function PrepareEmailChange(Actor: Viewer, Given: Proof, NewEmail: string) {
	RequireRealAccounts();
	const Next = EmailAddress.safeParse(NewEmail);
	if (!Next.success) throw new AppError("Enter a valid email address.", "invalid", "Email");
	if (Next.data === Actor.Email.toLowerCase()) throw new AppError("That is already your email.", "invalid", "Email");
	await RateLimit(`email:${Actor.Id}`, 5, 3600);
	await RequireProof(Actor, Given);
	await QueueEmail(Actor.Id, Actor.Email, { Urgency: "account", Subject: "Someone asked to change your Neighborly email", Intro: "A request was made to move your account to a different email. It takes effect only after the new address is confirmed.", Action: "Review security settings", Url: `${Env.APP_URL}/settings/security`, Outro: "If this was not you, change your password right away." });
	return Next.data;
}

export async function ListSessions(Actor: Viewer, CurrentId: string) {
	const Rows = await Db.select({ Id: Tables.session.id, Agent: Tables.session.userAgent, CreatedAt: Tables.session.createdAt, UpdatedAt: Tables.session.updatedAt }).from(Tables.session).where(and(eq(Tables.session.userId, Actor.Id), gt(Tables.session.expiresAt, new Date()))).orderBy(desc(Tables.session.updatedAt)).limit(50);
	return Rows.map((Row) => ({ ...Row, ...ReadAgent(Row.Agent ?? ""), Agent: undefined, IsCurrent: Row.Id === CurrentId })).sort((First, Second) => Number(Second.IsCurrent) - Number(First.IsCurrent));
}

function ReadAgent(Agent: string) {
	const System = /iPad/.test(Agent) ? "iPad" : /iPhone/.test(Agent) ? "iPhone" : /Android/.test(Agent) ? "Android" : /Windows/.test(Agent) ? "Windows" : /Mac OS X/.test(Agent) ? "Mac" : /CrOS/.test(Agent) ? "ChromeOS" : /Linux/.test(Agent) ? "Linux" : null;
	const Browser = /Edg\//.test(Agent) ? "Edge" : /OPR\//.test(Agent) ? "Opera" : /SamsungBrowser/.test(Agent) ? "Samsung Internet" : /Firefox|FxiOS/.test(Agent) ? "Firefox" : /Chrome|CriOS/.test(Agent) ? "Chrome" : /Safari/.test(Agent) ? "Safari" : null;
	return { System, Browser, IsPhone: /iPhone|Android.*Mobile/.test(Agent) };
}

export async function RevokeSession(Actor: Viewer, SessionId: string) {
	const Removed = await Db.delete(Tables.session).where(and(eq(Tables.session.id, SessionId), eq(Tables.session.userId, Actor.Id))).returning({ id: Tables.session.id });
	if (Removed.length === 0) throw new AppError("Not found.", "not_found");
}

export async function RevokeOtherSessions(Actor: Viewer, CurrentId: string) {
	const Removed = await Db.delete(Tables.session).where(and(eq(Tables.session.userId, Actor.Id), ne(Tables.session.id, CurrentId))).returning({ id: Tables.session.id });
	return Removed.length;
}

export async function ListConnections(Actor: Viewer) {
	return Db.select({ Id: Tables.account.id, Provider: Tables.account.providerId, CreatedAt: Tables.account.createdAt }).from(Tables.account).where(eq(Tables.account.userId, Actor.Id)).orderBy(asc(Tables.account.createdAt));
}

export async function RemoveConnection(Actor: Viewer, ConnectionId: string, Given: Proof) {
	await RequireProof(Actor, Given);
	await Db.transaction(async (Connection) => {
		const Rows = await Connection.select({ Id: Tables.account.id, Provider: Tables.account.providerId }).from(Tables.account).where(eq(Tables.account.userId, Actor.Id)).for("update");
		const Target = Rows.find((Row) => Row.Id === ConnectionId && Row.Provider !== "credential");
		if (!Target) throw new AppError("Not found.", "not_found");
		if (Rows.length === 1) throw new AppError("Set a password first, so you can still sign in.", "conflict");
		await Connection.delete(Tables.account).where(eq(Tables.account.id, ConnectionId));
	});
}

export async function ListSubscriptions(Actor: Viewer) {
	const Administered = Db.select({ Id: Tables.Memberships.CommunityId }).from(Tables.Memberships).where(and(eq(Tables.Memberships.UserId, Actor.Id), eq(Tables.Memberships.Status, "active"), inArray(Tables.Memberships.Role, ["admin", "owner"])));
	const Owned = Db.select({ Id: Tables.Businesses.Id }).from(Tables.Businesses).where(eq(Tables.Businesses.OwnerId, Actor.Id));
	const Managed = Db.select({ Id: Tables.OrganizationMembers.OrganizationId }).from(Tables.OrganizationMembers).where(and(eq(Tables.OrganizationMembers.UserId, Actor.Id), inArray(Tables.OrganizationMembers.Role, ["admin", "owner"])));
	const Rows = await Db.select().from(Tables.Subscriptions).where(and(ne(Tables.Subscriptions.Status, "incomplete"), or(inArray(Tables.Subscriptions.CommunityId, Administered), inArray(Tables.Subscriptions.BusinessId, Owned), inArray(Tables.Subscriptions.OrganizationId, Managed)))).orderBy(desc(Tables.Subscriptions.CreatedAt)).limit(100);
	const Described = await Promise.all(Rows.map(async (Row) => ({ Row, About: await DescribeTarget(TargetOf(Row)) })));
	return Described.flatMap(({ Row, About }) => (About ? [{ Id: Row.Id, Name: About.Name, Href: About.Href, Kind: TargetOf(Row).Kind, Plan: Row.Plan, Interval: Row.Interval, Status: Row.Status, CurrentPeriodEnd: Row.CurrentPeriodEnd, CancelAtPeriodEnd: Row.CancelAtPeriodEnd, IsPayer: Row.BilledBy === Actor.Id }] : []));
}

export async function ListManageable(Actor: Viewer) {
	const [Communities, Businesses] = await Promise.all([
		Db.select({ Name: Tables.Communities.Name, Slug: Tables.Communities.Slug }).from(Tables.Memberships).innerJoin(Tables.Communities, eq(Tables.Communities.Id, Tables.Memberships.CommunityId)).where(and(eq(Tables.Memberships.UserId, Actor.Id), eq(Tables.Memberships.Status, "active"), inArray(Tables.Memberships.Role, ["admin", "owner"]), isNull(Tables.Communities.DeletedAt))).orderBy(Tables.Communities.Name).limit(50),
		Db.select({ Name: Tables.Businesses.Name, Slug: Tables.Businesses.Slug }).from(Tables.Businesses).where(and(eq(Tables.Businesses.OwnerId, Actor.Id), isNull(Tables.Businesses.RemovedAt))).orderBy(Tables.Businesses.Name).limit(50),
	]);
	return [...Communities.map((Row) => ({ Name: Row.Name, Kind: "community" as const, Href: `/c/${Row.Slug}/manage/billing` })), ...Businesses.map((Row) => ({ Name: Row.Name, Kind: "business" as const, Href: `/directory/${Row.Slug}/manage/billing` }))];
}

export async function PlanDeletion(Actor: Viewer) {
	const Owned = await Db.execute<{ id: string; name: string; slug: string; others: number }>(sql`
		select c.id, c.name, c.slug, (select count(*)::int from memberships o where o.community_id = c.id and o.user_id <> ${Actor.Id} and o.status = 'active') as others
		from memberships m join communities c on c.id = m.community_id
		where m.user_id = ${Actor.Id} and m.status = 'active' and m.role = 'owner' and c.deleted_at is null
			and not exists (select 1 from memberships o where o.community_id = c.id and o.user_id <> ${Actor.Id} and o.status = 'active' and o.role = 'owner')
		order by c.name`);
	const Organizations = await Db.execute<{ id: string; name: string; slug: string; others: number }>(sql`
		select g.id, g.name, g.slug, (select count(*)::int from organization_members o where o.organization_id = g.id and o.user_id <> ${Actor.Id}) + (select count(*)::int from communities c where c.organization_id = g.id and c.deleted_at is null) as others
		from organization_members m join organizations g on g.id = m.organization_id
		where m.user_id = ${Actor.Id} and m.role = 'owner'
			and not exists (select 1 from organization_members o where o.organization_id = g.id and o.user_id <> ${Actor.Id} and o.role = 'owner')
		order by g.name`);
	const Businesses = await Db.select({ Id: Tables.Businesses.Id, Name: Tables.Businesses.Name, Slug: Tables.Businesses.Slug }).from(Tables.Businesses).where(and(eq(Tables.Businesses.OwnerId, Actor.Id), isNull(Tables.Businesses.RemovedAt)));
	const Solo = Owned.rows.filter((Row) => Row.others === 0);
	const Running = await Db.select().from(Tables.Subscriptions).where(and(
		inArray(Tables.Subscriptions.Status, ["active", "trialing", "past_due", "unpaid"]),
		sql`${Tables.Subscriptions.StripeSubscriptionId} is not null`,
		eq(Tables.Subscriptions.CancelAtPeriodEnd, false),
		or(eq(Tables.Subscriptions.BilledBy, Actor.Id), Businesses.length > 0 ? inArray(Tables.Subscriptions.BusinessId, Businesses.map((Row) => Row.Id)) : undefined, Solo.length > 0 ? inArray(Tables.Subscriptions.CommunityId, Solo.map((Row) => Row.id)) : undefined),
	));
	const Paid = await Promise.all(Running.map(async (Row) => DescribeTarget(TargetOf(Row))));
	const [Events, Loans, Content] = await Promise.all([
		Db.select({ Id: Tables.Events.Id, Title: Tables.Events.Title, StartsAt: Tables.Events.StartsAt, SeriesId: Tables.Events.SeriesId }).from(Tables.Events).where(and(eq(Tables.Events.OrganizerId, Actor.Id), eq(Tables.Events.IsOfficial, false), gt(Tables.Events.EndsAt, new Date()), isNull(Tables.Events.CancelledAt), isNull(Tables.Events.RemovedAt))).orderBy(asc(Tables.Events.StartsAt)).limit(200),
		Db.select({ Id: Tables.Loans.Id, Title: Tables.Listings.Title, BorrowerId: Tables.Loans.BorrowerId, SellerId: Tables.Listings.SellerId, CommunityId: Tables.Listings.CommunityId }).from(Tables.Loans).innerJoin(Tables.Listings, eq(Tables.Listings.Id, Tables.Loans.ListingId)).where(and(eq(Tables.Loans.Status, "lent"), or(eq(Tables.Loans.BorrowerId, Actor.Id), eq(Tables.Listings.SellerId, Actor.Id)))),
		Promise.all([
			Db.$count(Tables.Posts, and(eq(Tables.Posts.AuthorId, Actor.Id), isNull(Tables.Posts.DeletedAt))),
			Db.$count(Tables.Comments, and(eq(Tables.Comments.AuthorId, Actor.Id), isNull(Tables.Comments.DeletedAt))),
			Db.$count(Tables.Listings, and(eq(Tables.Listings.SellerId, Actor.Id), isNull(Tables.Listings.DeletedAt))),
		]),
	]);
	return {
		Blockers: [
			...Owned.rows.filter((Row) => Row.others > 0).map((Row) => ({ Kind: "community" as const, Name: Row.name, Href: `/c/${Row.slug}/manage/members` })),
			...Organizations.rows.filter((Row) => Row.others > 0).map((Row) => ({ Kind: "organization" as const, Name: Row.name, Href: `/organizations/${Row.slug}` })),
			...Paid.flatMap((About) => (About ? [{ Kind: "subscription" as const, Name: About.Name, Href: About.Href }] : [])),
		],
		ClosingCommunities: Solo.map((Row) => ({ Id: Row.id, Name: Row.name })),
		ClosingOrganizations: Organizations.rows.filter((Row) => Row.others === 0).map((Row) => ({ Id: Row.id, Name: Row.name })),
		Businesses: Businesses.map((Row) => ({ Id: Row.Id, Name: Row.Name })),
		Events,
		Loans,
		Counts: { Posts: Content[0], Comments: Content[1], Listings: Content[2] },
	};
}

export async function DeleteAccount(Actor: Viewer, Given: Proof) {
	await RequireProof(Actor, Given);
	const Plan = await PlanDeletion(Actor);
	if (Plan.Blockers.length > 0) throw new AppError("Your account cannot be deleted yet. Finish the steps listed on this page first.", "conflict");
	for (const Event of Plan.Events) await CancelEvent(Actor, Event.Id).catch(() => Db.update(Tables.Events).set({ CancelledAt: new Date() }).where(eq(Tables.Events.Id, Event.Id)));
	for (const Loan of Plan.Loans) await Notify([Loan.SellerId === Actor.Id ? Loan.BorrowerId : Loan.SellerId], { Kind: "listing", Template: "{name} deleted their account while “{title}” was on loan. Arrange the return in person.", Params: { name: Actor.Name, title: Loan.Title }, Href: "/market", CommunityId: Loan.CommunityId });
	const Mine = Actor.Id;
	const Files = await Db.transaction(async (Connection) => {
		const Run = (Statement: ReturnType<typeof sql>) => Connection.execute(Statement);
		await Run(sql`select id from "user" where id = ${Mine} for update`);
		await KeepReports(Connection, Mine);
		await Run(sql`update posts p set reaction_count = greatest(0, reaction_count - 1) from reactions r where r.post_id = p.id and r.user_id = ${Mine}`);
		await Run(sql`update comments c set helpful_count = greatest(0, helpful_count - 1) from comment_helpfuls h where h.comment_id = c.id and h.user_id = ${Mine}`);
		await Run(sql`update businesses b set rating_sum = greatest(0, rating_sum - r.rating), rating_count = greatest(0, rating_count - 1) from business_reviews r where r.business_id = b.id and r.author_id = ${Mine} and r.removed_at is null`);
		await Run(sql`update posts p set comment_count = greatest(0, comment_count - x.total) from (select post_id, count(*)::int as total from comments where author_id = ${Mine} and deleted_at is null and removed_at is null group by post_id) x where x.post_id = p.id`);
		await Run(sql`update comments set body = '', deleted_at = coalesce(deleted_at, now()) where author_id = ${Mine}`);
		await Run(sql`delete from post_media where post_id in (select id from posts where author_id = ${Mine} and not is_official and event_id is null and issue_id is null)`);
		await Run(sql`update posts set title = '', body = '', area = '', deleted_at = coalesce(deleted_at, now()) where author_id = ${Mine} and not is_official and event_id is null and issue_id is null`);
		await Run(sql`update businesses set removed_at = coalesce(removed_at, now()), logo_id = null, cover_id = null, phone = '', email = '', address = '', website = '', description = '', owner_id = null where owner_id = ${Mine}`);
		await Run(sql`update messages set media_id = null where sender_id = ${Mine}`);
		if (Plan.ClosingCommunities.length > 0) await Connection.update(Tables.Communities).set({ DeletedAt: new Date() }).where(inArray(Tables.Communities.Id, Plan.ClosingCommunities.map((Row) => Row.Id)));
		if (Plan.ClosingCommunities.length > 0) await Connection.update(Tables.Reports).set({ Status: "escalated" }).where(and(eq(Tables.Reports.Status, "open"), inArray(Tables.Reports.CommunityId, Plan.ClosingCommunities.map((Row) => Row.Id))));
		if (Plan.ClosingOrganizations.length > 0) await Connection.delete(Tables.Organizations).where(inArray(Tables.Organizations.Id, Plan.ClosingOrganizations.map((Row) => Row.Id)));
		await Run(sql`delete from listings where seller_id = ${Mine}`);
		await Run(sql`delete from help_requests where author_id = ${Mine}`);
		await Run(sql`delete from lost_items where author_id = ${Mine}`);
		await Run(sql`delete from business_reviews where author_id = ${Mine}`);
		await Run(sql`delete from support_tickets where user_id = ${Mine} or lower(email) = ${Actor.Email.toLowerCase()}`);
		await Run(sql`delete from email_outbox where lower(to_address) = ${Actor.Email.toLowerCase()}`);
		await Run(sql`delete from invitations where lower(email) = ${Actor.Email.toLowerCase()}`);
		await Run(sql`delete from verification where value = ${Mine}`);
		await Run(sql`update media m set scope = 'private', scope_id = null where m.owner_id = ${Mine} and exists (select 1 from reports r where r.snapshot -> 'MediaIds' ? m.id::text)
			and not exists (select 1 from post_media p where p.media_id = m.id) and not exists (select 1 from events e where e.cover_id = m.id and e.is_official) and not exists (select 1 from communities c where c.logo_id = m.id or c.cover_id = m.id)`);
		const Removed = await Connection.execute<{ key: string }>(sql`
			delete from media m where m.owner_id = ${Mine}
				and not exists (select 1 from reports r where r.snapshot -> 'MediaIds' ? m.id::text)
				and not exists (select 1 from communities c where c.deleted_at is null and (c.logo_id = m.id or c.cover_id = m.id))
				and not exists (select 1 from organizations g where g.logo_id = m.id)
				and not exists (select 1 from businesses b where b.logo_id = m.id or b.cover_id = m.id)
				and not exists (select 1 from business_media b join businesses o on o.id = b.business_id where b.media_id = m.id and o.removed_at is null)
				and not exists (select 1 from events e where e.cover_id = m.id and e.is_official)
				and not exists (select 1 from post_media p join posts q on q.id = p.post_id where p.media_id = m.id and q.is_official)
				and not exists (select 1 from post_documents p join posts q on q.id = p.post_id where p.media_id = m.id and q.is_official)
			returning m.key`);
		await Run(sql`update notifications set actor_id = null where actor_id = ${Mine} and kind = 'event' and created_at > now() - interval '15 minutes'`);
		await Connection.delete(Tables.user).where(eq(Tables.user.id, Mine));
		await Audit(null, "account.deleted", { TargetType: "user" }, Connection);
		return Removed.rows.map((Row) => Row.key);
	});
	await DeleteMediaFiles(Files);
	await QueueEmail(null, Actor.Email, { Subject: "Your Neighborly account was deleted", Intro: "Your account and profile are gone, and your posts, comments, listings, and photos were erased. Thank you for being part of your neighborhood." }, Actor.Language);
}

export async function FindDemoLink(UserId: string) {
	if (!Env.DEMO_MODE || Env.SMTP_URL) return null;
	const [Mail] = await Db.select({ Text: Tables.EmailOutbox.Text })
		.from(Tables.EmailOutbox)
		.innerJoin(Tables.user, eq(Tables.user.email, Tables.EmailOutbox.ToAddress))
		.where(and(eq(Tables.user.id, UserId), like(Tables.EmailOutbox.Text, "%/verify-email?token=%")))
		.orderBy(desc(Tables.EmailOutbox.CreatedAt))
		.limit(1);
	return /https?:\/\/\S+\/verify-email\S+/.exec(Mail?.Text ?? "")?.[0] ?? null;
}
