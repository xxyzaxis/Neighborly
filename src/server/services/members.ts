import "server-only";

import { and, count, desc, eq, inArray, isNull, or, sql, type SQL } from "drizzle-orm";
import { z } from "zod";

import { Audit } from "../audit";
import { Db, Tables, type Transaction } from "../db";
import { AppError } from "../errors";
import { Notify } from "../notify";
import { HasRole, NotBlocked, RequireMember, RequireWriter, type Role } from "../permissions";
import { GetCommunityPlan } from "../plans";
import { RateLimit } from "../ratelimit";
import type { Viewer } from "../session";
import { RequireUnchanged, type Base } from "../versions";
import { EndSeat, ForgetFormer, HomeInput, RevokeInvitationsOf } from "./admission";
import { EndActivity } from "./departure";
import { FoldText } from "./places";

export type MemberView = "active" | "newest" | "requests" | "unconfirmed" | "staff" | "unverified" | "restricted" | "banned";
const Order = sql`array_position(array['owner','admin','moderator','member']::member_role[], ${Tables.Memberships.Role})`;

function MatchName(Query: string | undefined): SQL | undefined {
	const Text = FoldText((Query ?? "").slice(0, 60));
	return Text ? sql`' ' || regexp_replace(lower(unaccent(${Tables.user.name})), '[^a-z0-9]+', ' ', 'g') like ${`% ${Text}%`}` : undefined;
}

export async function ListCommunityMembers(Actor: Viewer, CommunityId: string, Options: { Query?: string; Page?: number } = {}) {
	await RequireMember(Actor, CommunityId);
	const Page = Math.min(200, Math.max(0, Math.trunc(Options.Page ?? 0) || 0));
	const Rows = await Db.select({ Id: Tables.user.id, Name: Tables.user.name, Image: Tables.user.image, Role: Tables.Memberships.Role, IsVerified: sql<boolean>`${Tables.Memberships.VerifiedAt} is not null` })
		.from(Tables.Memberships)
		.innerJoin(Tables.user, eq(Tables.user.id, Tables.Memberships.UserId))
		.where(and(eq(Tables.Memberships.CommunityId, CommunityId), eq(Tables.Memberships.Status, "active"), NotBlocked(Actor.Id, Tables.user.id), MatchName(Options.Query)))
		.orderBy(Order, Tables.user.name, Tables.user.id)
		.limit(41)
		.offset(Page * 40);
	return { Rows: Rows.slice(0, 40), HasMore: Rows.length > 40 };
}

export async function ListManagedMembers(Actor: Viewer, CommunityId: string, Options: { View?: MemberView; Query?: string; Page?: number; InvitationId?: string } = {}) {
	await RequireMember(Actor, CommunityId, "moderator");
	const View = Options.View ?? "active";
	const Page = Math.min(500, Math.max(0, Math.trunc(Options.Page ?? 0) || 0));
	const Active = eq(Tables.Memberships.Status, "active");
	const Views: Record<MemberView, SQL> = {
		active: Active,
		newest: Active,
		requests: and(eq(Tables.Memberships.Status, "pending"), eq(Tables.Memberships.AwaitsEmail, false))!,
		unconfirmed: and(eq(Tables.Memberships.Status, "pending"), eq(Tables.Memberships.AwaitsEmail, true))!,
		staff: and(Active, sql`${Tables.Memberships.Role} <> 'member'`)!,
		unverified: and(Active, isNull(Tables.Memberships.VerifiedAt))!,
		restricted: and(Active, sql`${Tables.Memberships.RestrictedUntil} > now()`)!,
		banned: eq(Tables.Memberships.Status, "banned"),
	};
	const Text = FoldText((Options.Query ?? "").slice(0, 60));
	const Matches = Text ? or(MatchName(Options.Query), sql`fold(${Tables.Memberships.Flat}) = ${Text}`, sql`fold(${Tables.Memberships.Entrance}) = ${Text}`) : undefined;
	const Code = z.uuid().safeParse(Options.InvitationId).data;
	const Inviter = sql<string | null>`(select i.name from "user" i where i.id = ${Tables.Memberships.InvitedBy})`;
	const [Rows, Totals] = await Promise.all([
		Db.select({ Id: Tables.user.id, Name: Tables.user.name, Image: Tables.user.image, Role: Tables.Memberships.Role, Status: Tables.Memberships.Status, VerifiedAt: Tables.Memberships.VerifiedAt, VerifiedMethod: Tables.Memberships.VerifiedMethod, RestrictedUntil: Tables.Memberships.RestrictedUntil, RequestNote: Tables.Memberships.RequestNote, JoinedAt: Tables.Memberships.CreatedAt, InvitedBy: Inviter, CameWith: sql<string | null>`(select nullif(i.label, '') from invitations i where i.id = ${Tables.Memberships.InvitationId} and i.email is null)`, Flat: Tables.Memberships.Flat, Entrance: Tables.Memberships.Entrance, Former: sql<"removed" | "moved_out" | "declined" | null>`(select f.kind from former_members f where f.community_id = ${Tables.Memberships.CommunityId} and f.user_id = ${Tables.Memberships.UserId})`, IsSuspended: sql<boolean>`coalesce(${Tables.Profiles.SuspendedUntil} > now(), false)` })
			.from(Tables.Memberships)
			.innerJoin(Tables.user, eq(Tables.user.id, Tables.Memberships.UserId))
			.innerJoin(Tables.Profiles, eq(Tables.Profiles.UserId, Tables.user.id))
			.where(and(eq(Tables.Memberships.CommunityId, CommunityId), Views[View], Code ? eq(Tables.Memberships.InvitationId, Code) : undefined, Matches))
			.orderBy(...(View === "requests" ? [Tables.Memberships.CreatedAt] : View === "newest" || Code ? [desc(Tables.Memberships.CreatedAt)] : [Order, Tables.user.name]), Tables.user.id)
			.limit(51)
			.offset(Page * 50),
		Db.select({ Active: sql<number>`(count(*) filter (where ${Views.active}))::int`, Requests: sql<number>`(count(*) filter (where ${Views.requests}))::int`, Unconfirmed: sql<number>`(count(*) filter (where ${Views.unconfirmed}))::int`, Staff: sql<number>`(count(*) filter (where ${Views.staff}))::int`, Unverified: sql<number>`(count(*) filter (where ${Views.unverified}))::int`, Restricted: sql<number>`(count(*) filter (where ${Views.restricted}))::int`, Banned: sql<number>`(count(*) filter (where ${Views.banned}))::int` }).from(Tables.Memberships).where(eq(Tables.Memberships.CommunityId, CommunityId)),
	]);
	return { Rows: Rows.slice(0, 50).map((Row) => ({ ...Row, RestrictedUntil: Row.RestrictedUntil && Row.RestrictedUntil > new Date() ? Row.RestrictedUntil : null })), HasMore: Rows.length > 50, Counts: Totals[0]! };
}

export type ManagedMember = Awaited<ReturnType<typeof ListManagedMembers>>["Rows"][number];

export async function GetMemberHistory(Actor: Viewer, CommunityId: string, UserId: string) {
	const { Membership } = await RequireMember(Actor, CommunityId, "moderator");
	const [Person] = await Db.select({ Id: Tables.user.id, Name: Tables.user.name, Image: Tables.user.image, Role: Tables.Memberships.Role, Status: Tables.Memberships.Status, Flat: Tables.Memberships.Flat, Entrance: Tables.Memberships.Entrance, JoinedAt: Tables.Memberships.CreatedAt, VerifiedAt: Tables.Memberships.VerifiedAt, VerifiedMethod: Tables.Memberships.VerifiedMethod }).from(Tables.Memberships).innerJoin(Tables.user, eq(Tables.user.id, Tables.Memberships.UserId)).where(and(eq(Tables.Memberships.CommunityId, CommunityId), eq(Tables.Memberships.UserId, UserId)));
	if (!Person) throw new AppError("Not found.", "not_found");
	if (Person.Role !== "member" && HasRole(Person.Role, Membership.Role) && Person.Id !== Actor.Id) return { Person, Posts: 0, Comments: 0, Entries: [], IsHidden: true };
	const [Actions, Logs, Totals] = await Promise.all([
		Db.select({ Id: Tables.ModerationActions.Id, Kind: Tables.ModerationActions.Kind, Reason: Tables.ModerationActions.Reason, CreatedAt: Tables.ModerationActions.CreatedAt, ExpiresAt: Tables.ModerationActions.ExpiresAt, ReversedAt: Tables.ModerationActions.ReversedAt, By: Tables.user.name }).from(Tables.ModerationActions).leftJoin(Tables.user, eq(Tables.user.id, Tables.ModerationActions.ModeratorId)).where(and(eq(Tables.ModerationActions.CommunityId, CommunityId), eq(Tables.ModerationActions.TargetUserId, UserId))).orderBy(desc(Tables.ModerationActions.CreatedAt)).limit(50),
		Db.select({ Id: Tables.AuditLogs.Id, Action: Tables.AuditLogs.Action, Data: Tables.AuditLogs.Data, CreatedAt: Tables.AuditLogs.CreatedAt, By: Tables.user.name }).from(Tables.AuditLogs).leftJoin(Tables.user, eq(Tables.user.id, Tables.AuditLogs.ActorId)).where(and(eq(Tables.AuditLogs.CommunityId, CommunityId), eq(Tables.AuditLogs.TargetType, "user"), eq(Tables.AuditLogs.TargetId, UserId))).orderBy(desc(Tables.AuditLogs.CreatedAt)).limit(50),
		Db.execute<{ posts: number; comments: number }>(sql`select (select count(*)::int from posts where community_id = ${CommunityId} and author_id = ${UserId} and deleted_at is null) as posts, (select count(*)::int from comments c join posts p on p.id = c.post_id where p.community_id = ${CommunityId} and c.author_id = ${UserId} and c.deleted_at is null) as comments`),
	]);
	const Entries = [
		...Actions.map((Row) => ({ Id: Row.Id, Action: `moderation.${Row.Kind}`, Reason: Row.Reason, By: Row.By, CreatedAt: Row.CreatedAt, ExpiresAt: Row.ExpiresAt, IsReversed: Row.ReversedAt !== null, From: "", To: "" })),
		...Logs.map((Row) => ({ Id: Row.Id, Action: Row.Action, Reason: typeof Row.Data.Reason === "string" ? Row.Data.Reason : "", By: Row.By, CreatedAt: Row.CreatedAt, ExpiresAt: null, IsReversed: false, From: typeof Row.Data.From === "string" ? Row.Data.From : "", To: typeof Row.Data.To === "string" ? Row.Data.To : "" })),
	].sort((First, Second) => Second.CreatedAt.getTime() - First.CreatedAt.getTime());
	return { Person, Posts: Totals.rows[0]!.posts, Comments: Totals.rows[0]!.comments, Entries, IsHidden: false };
}

async function LoadSeat(Connection: Transaction, CommunityId: string, UserId: string) {
	const [Seat] = await Connection.select().from(Tables.Memberships).where(and(eq(Tables.Memberships.CommunityId, CommunityId), eq(Tables.Memberships.UserId, UserId))).for("update");
	if (!Seat) throw new AppError("This person is not a member anymore.", "not_found");
	return Seat;
}

export async function DecideRequests(Actor: Viewer, CommunityId: string, UserIds: string[], IsApproved: boolean, IsVerified = false, Reason = "") {
	const { Community } = await RequireWriter(Actor, CommunityId, "moderator");
	const Ids = z.array(z.string().min(1).max(100)).min(1).max(100).parse(UserIds);
	const Text = z.string().trim().max(300, "Keep the reason under 300 characters.").parse(Reason);
	await RateLimit(`members:${Actor.Id}`, 300, 3600);
	await Db.transaction(async (Connection) => {
		const Where = and(eq(Tables.Memberships.CommunityId, CommunityId), inArray(Tables.Memberships.UserId, Ids), eq(Tables.Memberships.Status, "pending"));
		const Waiting = await Connection.select({ Id: Tables.Memberships.UserId, IsConfirmed: Tables.user.emailVerified, IsApproved: Tables.Memberships.AwaitsEmail }).from(Tables.Memberships).innerJoin(Tables.user, eq(Tables.user.id, Tables.Memberships.UserId)).where(Where).for("update", { of: Tables.Memberships });
		const Changed = IsApproved ? Waiting.filter((Row) => !Row.IsApproved) : Waiting;
		const Later = new Set(Changed.filter((Row) => IsApproved && !Row.IsConfirmed && Community.Privacy !== "public").map((Row) => Row.Id));
		for (const Row of Changed) {
			if (IsApproved) {
				const Values = Later.has(Row.Id) ? { AwaitsEmail: true, ...(IsVerified ? { VerifiedMethod: "manual" } : {}) } : { Status: "active" as const, CreatedAt: new Date(), ...(IsVerified ? { VerifiedAt: new Date(), VerifiedMethod: "manual" } : {}) };
				await Connection.update(Tables.Memberships).set({ RequestNote: "", ...Values }).where(and(eq(Tables.Memberships.CommunityId, CommunityId), eq(Tables.Memberships.UserId, Row.Id)));
				await ForgetFormer(Connection, CommunityId, Row.Id);
				await Connection.execute(sql`update invitations i set uses = i.uses + 1 from memberships m where m.community_id = ${CommunityId} and m.user_id = ${Row.Id} and i.id = m.invitation_id and i.email is not null and i.uses < i.max_uses`);
			} else await EndSeat(Connection, CommunityId, Row.Id, "declined", Text);
		}
		if (Changed.length === 0) throw new AppError("Someone else has already answered this request.", "conflict");
		for (const Row of Changed) await Audit(Actor.Id, IsApproved ? (IsVerified ? "member.approved_verified" : "member.approved") : "member.declined", { CommunityId, TargetType: "user", TargetId: Row.Id, Data: { UserId: Row.Id, IsVerified: IsApproved && IsVerified } }, Connection);
		const Told = Changed.map((Row) => Row.Id);
		if (IsApproved) {
			await Notify(Told.filter((Id) => !Later.has(Id)), { Kind: "membership", CommunityId, Template: "Welcome. You are now a member of {community}.", Params: { community: Community.Name }, Href: `/c/${Community.Slug}` }, Connection);
			await Notify([...Later], { Kind: "membership", CommunityId, Template: "You are approved for {community}. Confirm your email and you are in.", Params: { community: Community.Name }, Href: `/c/${Community.Slug}` }, Connection);
		} else await Notify(Told, { Kind: "membership", CommunityId, Params: { community: Community.Name, reason: Text }, Href: `/c/${Community.Slug}`, ...(Text ? { Template: "Your request to join {community} was declined. {reason}" } : { Template: "Your request to join {community} was declined. If you live there, write to the administrators and ask again." }) }, Connection);
	});
}

export async function SetHome(Actor: Viewer, CommunityId: string, UserId: string, Raw: HomeInput, Before?: Base) {
	const { Membership } = await RequireWriter(Actor, CommunityId, "moderator");
	const Home = HomeInput.parse(Raw);
	await RateLimit(`members:${Actor.Id}`, 300, 3600);
	await Db.transaction(async (Connection) => {
		const Seat = await LoadSeat(Connection, CommunityId, UserId);
		if (Seat.Status === "banned") throw new AppError("This person is not a member anymore.", "conflict");
		if (UserId !== Actor.Id && Seat.Role !== "member" && HasRole(Seat.Role, Membership.Role) && Membership.Role !== "owner") throw new AppError("You cannot act on someone with the same or a higher role.", "forbidden");
		RequireUnchanged(Before, { Flat: Seat.Flat, Entrance: Seat.Entrance });
		await Connection.update(Tables.Memberships).set(Home).where(and(eq(Tables.Memberships.CommunityId, CommunityId), eq(Tables.Memberships.UserId, UserId)));
		await Audit(Actor.Id, "member.home_changed", { CommunityId, TargetType: "user", TargetId: UserId, Data: { UserId } }, Connection);
	});
}

export async function ListEntrances(Actor: Viewer, CommunityId: string) {
	await RequireMember(Actor, CommunityId, "moderator");
	const Rows = await Db.execute<{ name: string; people: number }>(sql`select min(entrance) as name, count(*)::int as people from memberships where community_id = ${CommunityId} and status = 'active' and entrance <> '' group by fold(entrance) order by 1 limit 60`);
	return Rows.rows.map((Row) => ({ Name: Row.name, People: Row.people }));
}

export async function EndMembership(Actor: Viewer, CommunityId: string, UserId: string) {
	const { Community, Membership } = await RequireWriter(Actor, CommunityId, "admin");
	if (UserId === Actor.Id) throw new AppError("Use Leave community in the community menu to leave yourself.", "forbidden");
	await RateLimit(`members:${Actor.Id}`, 300, 3600);
	await Db.transaction(async (Connection) => {
		const Seat = await LoadSeat(Connection, CommunityId, UserId);
		if (Seat.Status !== "active") throw new AppError("This person is not a member anymore.", "conflict");
		if (Seat.Role !== "member" && HasRole(Seat.Role, Membership.Role)) throw new AppError("You cannot act on someone with the same or a higher role.", "forbidden");
		const [Person] = await Connection.select({ Id: Tables.user.id, Name: Tables.user.name }).from(Tables.user).where(eq(Tables.user.id, UserId));
		await EndActivity(Connection, CommunityId, Person!);
		await EndSeat(Connection, CommunityId, UserId, "moved_out");
		await RevokeInvitationsOf(Connection, CommunityId, UserId);
		await Audit(Actor.Id, "member.moved_out", { CommunityId, TargetType: "user", TargetId: UserId, Data: { UserId } }, Connection);
		await Notify([UserId], { Kind: "membership", CommunityId, Template: "Your membership in {community} ended because you moved out. Thank you for being a neighbor. You can still delete what you posted there.", Params: { community: Community.Name }, Href: `/c/${Community.Slug}` }, Connection);
	});
}

export async function SetVerified(Actor: Viewer, CommunityId: string, UserId: string, IsVerified: boolean) {
	const { Community } = await RequireWriter(Actor, CommunityId, "moderator");
	await RateLimit(`members:${Actor.Id}`, 300, 3600);
	await Db.transaction(async (Connection) => {
		const Seat = await LoadSeat(Connection, CommunityId, UserId);
		if (Seat.Status !== "active") throw new AppError("This person is not a member anymore.", "conflict");
		if (UserId === Actor.Id && Seat.Role !== "owner") throw new AppError("Someone else has to verify you.", "forbidden");
		await Connection.update(Tables.Memberships).set({ VerifiedAt: IsVerified ? new Date() : null, VerifiedMethod: IsVerified ? "manual" : null }).where(and(eq(Tables.Memberships.CommunityId, CommunityId), eq(Tables.Memberships.UserId, UserId)));
		await Audit(Actor.Id, IsVerified ? "member.verified" : "member.unverified", { CommunityId, TargetType: "user", TargetId: UserId, Data: { UserId } }, Connection);
		if (IsVerified) await Notify([UserId], { Kind: "membership", CommunityId, Template: "You are now a verified resident in {community}.", Params: { community: Community.Name }, Href: `/c/${Community.Slug}` }, Connection);
	});
}

async function RequireRoom(Connection: Transaction, CommunityId: string, Wanted: Role, UserId: string) {
	if (Wanted === "member") return;
	const { Entitlements } = await GetCommunityPlan(CommunityId);
	const Roles: Role[] = Wanted === "moderator" ? ["moderator"] : ["admin", "owner"];
	const [Used] = await Connection.select({ Total: count() }).from(Tables.Memberships).where(and(eq(Tables.Memberships.CommunityId, CommunityId), eq(Tables.Memberships.Status, "active"), inArray(Tables.Memberships.Role, Roles), sql`${Tables.Memberships.UserId} <> ${UserId}`));
	if (Wanted === "moderator" && Used!.Total >= Entitlements.Moderators) throw new AppError("Your plan includes {n} moderators. Upgrade under Billing to add more.", "upgrade_required", undefined, { n: Entitlements.Moderators });
	if (Wanted !== "moderator" && Used!.Total >= Entitlements.Admins) throw new AppError("Your plan includes {n} administrators, counting owners. Upgrade under Billing to add more.", "upgrade_required", undefined, { n: Entitlements.Admins });
}

export async function SetRole(Actor: Viewer, CommunityId: string, UserId: string, NewRole: Role) {
	const Wanted = z.enum(["member", "moderator", "admin", "owner"]).parse(NewRole);
	const { Community } = await RequireWriter(Actor, CommunityId, "moderator");
	await Db.transaction(async (Connection) => {
		await Connection.select({ Id: Tables.Communities.Id }).from(Tables.Communities).where(eq(Tables.Communities.Id, CommunityId)).for("update");
		const Mine = await LoadSeat(Connection, CommunityId, Actor.Id);
		const Seat = UserId === Actor.Id ? Mine : await LoadSeat(Connection, CommunityId, UserId);
		if (Mine.Status !== "active" || Seat.Status !== "active") throw new AppError("This person is not a member anymore.", "conflict");
		if (Seat.Role === Wanted) return;
		if (UserId === Actor.Id) {
			if (HasRole(Wanted, Mine.Role)) throw new AppError("You cannot give yourself a higher role.", "forbidden");
			if (Mine.Role === "owner") {
				const [Owners] = await Connection.select({ Total: count() }).from(Tables.Memberships).where(and(eq(Tables.Memberships.CommunityId, CommunityId), eq(Tables.Memberships.Role, "owner"), eq(Tables.Memberships.Status, "active")));
				if (Owners!.Total < 2) throw new AppError("You are the only owner. Hand the community over to someone else first.", "conflict");
			}
		} else {
			if (!HasRole(Mine.Role, "admin")) throw new AppError("You do not have permission to do that.", "forbidden");
			if (HasRole(Seat.Role, Mine.Role)) throw new AppError("You cannot act on someone with the same or a higher role.", "forbidden");
			if (Mine.Role !== "owner" && HasRole(Wanted, Mine.Role)) throw new AppError("Only an owner can appoint administrators.", "forbidden");
			if (HasRole(Wanted, Seat.Role)) await RequireRoom(Connection, CommunityId, Wanted, UserId);
		}
		await Connection.update(Tables.Memberships).set({ Role: Wanted }).where(and(eq(Tables.Memberships.CommunityId, CommunityId), eq(Tables.Memberships.UserId, UserId)));
		await Audit(Actor.Id, "member.role_changed", { CommunityId, TargetType: "user", TargetId: UserId, Data: { UserId, From: Seat.Role, To: Wanted } }, Connection);
		if (UserId !== Actor.Id) {
			const Templates = { member: { Template: "Your role in {community} changed. You are now a regular member." }, moderator: { Template: "You are now a moderator of {community}." }, admin: { Template: "You are now an administrator of {community}." }, owner: { Template: "You are now an owner of {community}." } };
			await Notify([UserId], { Kind: "membership", CommunityId, ...Templates[Wanted], Params: { community: Community.Name }, Href: Wanted === "member" ? `/c/${Community.Slug}` : `/c/${Community.Slug}/manage`, Priority: "important" }, Connection);
		}
	});
}

export async function HandOver(Actor: Viewer, CommunityId: string, UserId: string) {
	const { Community } = await RequireWriter(Actor, CommunityId, "owner");
	if (UserId === Actor.Id) throw new AppError("Choose another member.", "invalid", "UserId");
	await Db.transaction(async (Connection) => {
		await Connection.select({ Id: Tables.Communities.Id }).from(Tables.Communities).where(eq(Tables.Communities.Id, CommunityId)).for("update");
		const Mine = await LoadSeat(Connection, CommunityId, Actor.Id);
		const Seat = await LoadSeat(Connection, CommunityId, UserId);
		if (Mine.Role !== "owner" || Seat.Status !== "active") throw new AppError("This person is not a member anymore.", "conflict");
		if (Seat.Role === "owner") throw new AppError("This person is already an owner.", "conflict");
		const Where = (Id: string) => and(eq(Tables.Memberships.CommunityId, CommunityId), eq(Tables.Memberships.UserId, Id));
		await Connection.update(Tables.Memberships).set({ Role: "owner" }).where(Where(UserId));
		await Connection.update(Tables.Memberships).set({ Role: Seat.Role === "admin" ? "admin" : "member" }).where(Where(Actor.Id));
		if (Seat.Role !== "admin") {
			await RequireRoom(Connection, CommunityId, "admin", Actor.Id).then(() => Connection.update(Tables.Memberships).set({ Role: "admin" }).where(Where(Actor.Id)), (Caught) => {
				if (!(Caught instanceof AppError)) throw Caught;
			});
		}
		await Audit(Actor.Id, "community.handed_over", { CommunityId, TargetType: "user", TargetId: UserId, Data: { UserId } }, Connection);
		await Notify([UserId], { Kind: "membership", CommunityId, Template: "{actor} handed {community} over to you. You are now its owner.", Params: { actor: Actor.Name, community: Community.Name }, Href: `/c/${Community.Slug}/manage`, Priority: "important" }, Connection);
	});
}

export async function FindMembers(Actor: Viewer, CommunityId: string, Query: string) {
	await RequireMember(Actor, CommunityId, "moderator");
	const Match = MatchName(Query);
	return Db.select({ Id: Tables.user.id, Name: Tables.user.name, Image: Tables.user.image, Role: Tables.Memberships.Role }).from(Tables.Memberships).innerJoin(Tables.user, eq(Tables.user.id, Tables.Memberships.UserId)).where(and(eq(Tables.Memberships.CommunityId, CommunityId), eq(Tables.Memberships.Status, "active"), sql`${Tables.user.id} <> ${Actor.Id}`, or(Match ?? sql`true`))).orderBy(Order, Tables.user.name).limit(8);
}
