import "server-only";

import { and, desc, eq, gt, isNull, sql } from "drizzle-orm";
import { z } from "zod";

import { Track } from "../audit";
import { Db, Tables, type Transaction } from "../db";
import { AppError } from "../errors";
import { ListMemberIds, Notify } from "../notify";
import type { Viewer } from "../session";

type Community = typeof Tables.Communities.$inferSelect;
type FormerKind = "removed" | "moved_out" | "declined";

const Short = (Message: string) => z.string().trim().max(20, Message).transform((Value) => Value.replace(/\s+/g, " "));

export const EntranceName = Short("Keep the entrance under 20 characters.").transform((Value) => Value.replace(/^(entrance|vchod)\s+(?=\S)/i, ""));
export const HomeInput = z.object({
	Flat: Short("Keep the flat under 20 characters.").default(""),
	Entrance: EntranceName.default(""),
});
export type HomeInput = z.input<typeof HomeInput>;

export async function FindFormer(CommunityId: string, UserId: string) {
	const [Row] = await Db.select({ Kind: Tables.FormerMembers.Kind, Reason: Tables.FormerMembers.Reason, EndedAt: Tables.FormerMembers.EndedAt }).from(Tables.FormerMembers).where(and(eq(Tables.FormerMembers.CommunityId, CommunityId), eq(Tables.FormerMembers.UserId, UserId)));
	return Row ?? null;
}

export async function Admit(Connection: Transaction, Community: Pick<Community, "Id" | "Privacy">, Person: Pick<Viewer, "Id" | "EmailVerified">, Values: { IsDirect: boolean; IsReturnApproved?: boolean; Note?: string; Method?: string | null; InvitedBy?: string | null; InvitationId?: string | null; Flat?: string; Entrance?: string }) {
	const Where = and(eq(Tables.Memberships.CommunityId, Community.Id), eq(Tables.Memberships.UserId, Person.Id));
	const [Standing] = await Connection.select({ ExpiresAt: Tables.ModerationActions.ExpiresAt }).from(Tables.ModerationActions).where(and(eq(Tables.ModerationActions.CommunityId, Community.Id), eq(Tables.ModerationActions.TargetUserId, Person.Id), eq(Tables.ModerationActions.Kind, "restrict"), isNull(Tables.ModerationActions.ReversedAt), gt(Tables.ModerationActions.ExpiresAt, new Date()))).orderBy(desc(Tables.ModerationActions.ExpiresAt)).limit(1);
	const [Former] = await Connection.select().from(Tables.FormerMembers).where(and(eq(Tables.FormerMembers.CommunityId, Community.Id), eq(Tables.FormerMembers.UserId, Person.Id)));
	const [Existing] = await Connection.select().from(Tables.Memberships).where(Where).for("update");
	if (Existing?.Status === "banned") throw new AppError("You cannot join this community. If you think this is a mistake, you can appeal in Settings.", "forbidden");
	const NeedsDecision = Boolean(Former) && !Values.IsReturnApproved;
	const IsDirect = (Values.IsDirect && !NeedsDecision) || Boolean(Existing?.AwaitsEmail);
	const NeedsEmail = !Person.EmailVerified && Community.Privacy !== "public";
	const Status = Existing?.Status === "active" || (IsDirect && !NeedsEmail) ? ("active" as const) : ("pending" as const);
	const AwaitsEmail = Status === "pending" && IsDirect;
	const Method = IsDirect && !NeedsDecision ? (Values.Method ?? null) : null;
	const Verification = Existing?.VerifiedAt || !Method ? {} : { VerifiedMethod: Method, VerifiedAt: Status === "active" ? new Date() : null };
	const RequestNote = Status === "active" || AwaitsEmail ? "" : Values.Note || Existing?.RequestNote || "";
	const Origin = { InvitedBy: Existing?.InvitedBy ?? Values.InvitedBy ?? null, InvitationId: Existing?.InvitationId ?? Values.InvitationId ?? null };
	if (Existing) await Connection.update(Tables.Memberships).set({ Status, AwaitsEmail, RequestNote, ...Verification, ...Origin, Flat: (Existing.Status === "pending" && Values.Flat) || Existing.Flat || Values.Flat || "", Entrance: (Existing.Status === "pending" && Values.Entrance) || Existing.Entrance || Values.Entrance || "" }).where(Where);
	else await Connection.insert(Tables.Memberships).values({ CommunityId: Community.Id, UserId: Person.Id, Status, AwaitsEmail, RequestNote, ...Origin, RestrictedUntil: Standing?.ExpiresAt ?? null, Flat: Values.Flat ?? "", Entrance: Values.Entrance ?? "", ...Verification });
	if (Former && Values.IsReturnApproved && IsDirect) await ForgetFormer(Connection, Community.Id, Person.Id);
	return { Status, AwaitsEmail, WasActive: Existing?.Status === "active" };
}

export async function Reinstate(Connection: Transaction, CommunityId: string, UserId: string, From: "banned" | "pending") {
	const [Found] = await Connection.select({ IsConfirmed: Tables.user.emailVerified, Privacy: Tables.Communities.Privacy }).from(Tables.user).innerJoin(Tables.Communities, eq(Tables.Communities.Id, CommunityId)).where(eq(Tables.user.id, UserId));
	if (!Found) return;
	const AwaitsEmail = !Found.IsConfirmed && Found.Privacy !== "public";
	const Values = { Status: AwaitsEmail ? ("pending" as const) : ("active" as const), AwaitsEmail };
	await ForgetFormer(Connection, CommunityId, UserId);
	await Connection.insert(Tables.Memberships).values({ CommunityId, UserId, ...Values }).onConflictDoUpdate({ target: [Tables.Memberships.CommunityId, Tables.Memberships.UserId], set: Values, setWhere: eq(Tables.Memberships.Status, From) });
}

export async function ForgetFormer(Connection: Transaction, CommunityId: string, UserId: string) {
	await Connection.delete(Tables.FormerMembers).where(and(eq(Tables.FormerMembers.CommunityId, CommunityId), eq(Tables.FormerMembers.UserId, UserId)));
}

export async function EndSeat(Connection: Transaction, CommunityId: string, UserId: string, Kind: FormerKind, Reason = "") {
	await Connection.delete(Tables.Memberships).where(and(eq(Tables.Memberships.CommunityId, CommunityId), eq(Tables.Memberships.UserId, UserId)));
	await Connection.insert(Tables.FormerMembers).values({ CommunityId, UserId, Kind, Reason }).onConflictDoUpdate({ target: [Tables.FormerMembers.CommunityId, Tables.FormerMembers.UserId], set: { Kind, Reason, EndedAt: new Date() } });
}

export async function RevokeInvitationsOf(Connection: Transaction, CommunityId: string, UserId: string) {
	await Connection.update(Tables.Invitations).set({ RevokedAt: new Date() }).where(and(eq(Tables.Invitations.CommunityId, CommunityId), eq(Tables.Invitations.CreatedBy, UserId), isNull(Tables.Invitations.RevokedAt)));
}

export async function TellOfJoin(Person: Pick<Viewer, "Id" | "Name">, Community: Pick<Community, "Id" | "Name" | "Slug">) {
	const Staff = (await ListMemberIds(Community.Id, "admin")).filter((Id) => Id !== Person.Id);
	if (Staff.length === 0) return;
	const Counted = await Db.execute<{ members: number; today: number; day: string }>(sql`
		select count(*)::int as members, (count(*) filter (where role <> 'owner' and (created_at at time zone 'Europe/Bratislava')::date = (now() at time zone 'Europe/Bratislava')::date))::int as today, to_char(now() at time zone 'Europe/Bratislava', 'YYYY-MM-DD') as day
		from memberships where community_id = ${Community.Id} and status = 'active'`);
	const { members: Members, today: Today, day: Day } = Counted.rows[0]!;
	if (Members <= 11) await Notify(Staff, { Kind: "membership", ActorId: Person.Id, CommunityId: Community.Id, Template: "{name} joined {community}. Say hello.", Params: { name: Person.Name, community: Community.Name }, Href: `/u/${Person.Id}`, GroupKey: `join:${Community.Id}:${Person.Id}` });
	else await Notify(Staff, { Kind: "membership", CommunityId: Community.Id, ...(Today > 1 ? { Template: "New members in {community} today: {n}" } : { Template: "{name} joined {community}." }), Params: { name: Person.Name, community: Community.Name, n: String(Today) }, Href: `/c/${Community.Slug}/manage/members?view=newest`, GroupKey: `joins:${Community.Id}:${Day}` });
}

export async function AdmitConfirmed(UserId?: string) {
	const Ready = await Db.execute<{ user_id: string; name: string; consent: boolean; community_id: string; community: string; slug: string }>(sql`
		update memberships m set status = 'active', awaits_email = false, request_note = '', created_at = now(), verified_at = case when m.verified_method is null then null else now() end
		from "user" u, profiles p, communities c
		where u.id = m.user_id and p.user_id = u.id and c.id = m.community_id and m.status = 'pending' and m.awaits_email and c.deleted_at is null and (u.email_verified or c.privacy = 'public') ${UserId ? sql`and m.user_id = ${UserId}` : sql``}
		returning m.user_id, u.name, p.analytics_consent as consent, m.community_id, c.name as community, c.slug`);
	for (const Row of Ready.rows) {
		await Notify([Row.user_id], { Kind: "membership", CommunityId: Row.community_id, Template: "Welcome. You are now a member of {community}.", Params: { community: Row.community }, Href: `/c/${Row.slug}` });
		await TellOfJoin({ Id: Row.user_id, Name: Row.name }, { Id: Row.community_id, Name: Row.community, Slug: Row.slug });
		await Track("community_join", { Id: Row.user_id, AnalyticsConsent: Row.consent }, Row.community_id);
	}
	return Ready.rows.length;
}
