import "server-only";

import { randomInt } from "node:crypto";

import { and, count, desc, eq, inArray, isNull, or, sql } from "drizzle-orm";
import { z } from "zod";

import { Audit, Track } from "../audit";
import { Db, Tables } from "../db";
import { QueueEmail } from "../email";
import { Env } from "../env";
import { AppError } from "../errors";
import { FindMembership, HasRole, RequireGoodStanding, RequireMember, RequireWriter } from "../permissions";
import { RequireEntitlement } from "../plans";
import { RateLimit } from "../ratelimit";
import type { Viewer } from "../session";
import { Admit, MatchesDomain, NotifyRequest } from "./communities";

type Invitation = typeof Tables.Invitations.$inferSelect;

const CreateInput = z.object({
	Label: z.string().trim().min(1, "Name the invitation so you can recognize it later.").max(60, "Keep the name under 60 characters."),
	GrantsVerified: z.boolean().default(false),
	MaxUses: z.coerce.number().int().min(1, "Allow at least one use.").max(10_000, "Allow at most 10,000 uses.").nullable().default(null),
	Days: z.coerce.number().int().min(1).max(365).nullable().default(null),
});
const Address = z.string().trim().toLowerCase().pipe(z.email("Enter a valid email address.").max(254));

function MakeCode() {
	return Array.from({ length: 8 }, () => "ABCDEFGHJKMNPQRSTUVWXYZ23456789"[randomInt(31)]).join("");
}

export function CleanCode(Value: string) {
	return Value.normalize("NFKC").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 24);
}

export function JoinUrl(Code: string) {
	return `${Env.APP_URL}/join/${Code}`;
}

function StateOf(Row: Pick<Invitation, "RevokedAt" | "ExpiresAt" | "MaxUses" | "Uses">) {
	if (Row.RevokedAt) return "revoked" as const;
	if (Row.ExpiresAt && Row.ExpiresAt <= new Date()) return "expired" as const;
	if (Row.MaxUses !== null && Row.Uses >= Row.MaxUses) return "used" as const;
	return "active" as const;
}

export async function CreateInvitation(Actor: Viewer, CommunityId: string, Raw: z.input<typeof CreateInput>) {
	await RequireWriter(Actor, CommunityId, "moderator");
	const { Days, ...Input } = CreateInput.parse(Raw);
	await RateLimit(`invite-create:${Actor.Id}`, 60, 86_400);
	const [Row] = await Db.insert(Tables.Invitations).values({ ...Input, CommunityId, CreatedBy: Actor.Id, Code: MakeCode(), ExpiresAt: Days ? new Date(Date.now() + Days * 86_400_000) : null }).returning();
	await Audit(Actor.Id, "invitation.created", { CommunityId, TargetType: "invitation", TargetId: Row!.Id, Data: { Label: Input.Label, GrantsVerified: Input.GrantsVerified } });
	return { Id: Row!.Id, Code: Row!.Code, Url: JoinUrl(Row!.Code) };
}

export async function GetPersonalInvitation(Actor: Viewer, CommunityId: string) {
	const { Community, Membership } = await RequireWriter(Actor, CommunityId);
	if (Community.Privacy === "invite" && !HasRole(Membership.Role, "moderator")) throw new AppError("Only administrators can invite people to this community.", "forbidden");
	const [Existing] = await Db.select().from(Tables.Invitations).where(and(eq(Tables.Invitations.CommunityId, CommunityId), eq(Tables.Invitations.CreatedBy, Actor.Id), eq(Tables.Invitations.Label, ""), isNull(Tables.Invitations.Email), isNull(Tables.Invitations.RevokedAt))).orderBy(desc(Tables.Invitations.CreatedAt)).limit(1);
	if (Existing && StateOf(Existing) === "active") return { Code: Existing.Code, Url: JoinUrl(Existing.Code), Uses: Existing.Uses, NeedsApproval: Community.Privacy !== "public" };
	await RateLimit(`invite-create:${Actor.Id}`, 60, 86_400);
	const [Row] = await Db.insert(Tables.Invitations).values({ CommunityId, CreatedBy: Actor.Id, Code: MakeCode(), MaxUses: 200 }).returning();
	return { Code: Row!.Code, Url: JoinUrl(Row!.Code), Uses: 0, NeedsApproval: Community.Privacy !== "public" };
}

export async function ListInvitations(Actor: Viewer, CommunityId: string, Page = 0) {
	await RequireMember(Actor, CommunityId, "moderator");
	const Rows = await Db.select({ Invitation: Tables.Invitations, Creator: Tables.user.name }).from(Tables.Invitations).leftJoin(Tables.user, eq(Tables.user.id, Tables.Invitations.CreatedBy)).where(eq(Tables.Invitations.CommunityId, CommunityId)).orderBy(sql`(${Tables.Invitations.RevokedAt} is not null or coalesce(${Tables.Invitations.ExpiresAt} <= now(), false) or coalesce(${Tables.Invitations.Uses} >= ${Tables.Invitations.MaxUses}, false))`, desc(Tables.Invitations.CreatedAt)).limit(31).offset(Math.max(0, Page) * 30);
	return { HasMore: Rows.length > 30, Rows: Rows.slice(0, 30).map(({ Invitation, Creator }) => ({ Id: Invitation.Id, Code: Invitation.Code, Url: JoinUrl(Invitation.Code), Label: Invitation.Label, Email: Invitation.Email, IsPersonal: Invitation.Label === "", GrantsVerified: Invitation.GrantsVerified, Uses: Invitation.Uses, MaxUses: Invitation.MaxUses, ExpiresAt: Invitation.ExpiresAt, State: StateOf(Invitation), Creator, CreatedAt: Invitation.CreatedAt })) };
}

export async function GetInvitation(Actor: Viewer, CommunityId: string, InvitationId: string) {
	const { Community } = await RequireMember(Actor, CommunityId, "moderator");
	const [Row] = await Db.select().from(Tables.Invitations).where(and(eq(Tables.Invitations.Id, z.uuid("Not found.").parse(InvitationId)), eq(Tables.Invitations.CommunityId, CommunityId)));
	if (!Row) throw new AppError("Not found.", "not_found");
	return { Id: Row.Id, Code: Row.Code, Url: JoinUrl(Row.Code), Label: Row.Label, State: StateOf(Row), Community: { Name: Community.Name, Description: Community.Description, Kind: Community.Kind } };
}

export async function RevokeInvitation(Actor: Viewer, InvitationId: string) {
	const [Row] = await Db.select().from(Tables.Invitations).where(eq(Tables.Invitations.Id, z.uuid("Not found.").parse(InvitationId)));
	const Seat = Row && (await FindMembership(Actor.Id, Row.CommunityId));
	if (!Row || Seat?.Membership.Status !== "active" || (Row.CreatedBy !== Actor.Id && !HasRole(Seat.Membership.Role, "moderator"))) throw new AppError("Not found.", "not_found");
	const Changed = await Db.update(Tables.Invitations).set({ RevokedAt: new Date() }).where(and(eq(Tables.Invitations.Id, Row.Id), isNull(Tables.Invitations.RevokedAt))).returning();
	if (Changed.length > 0) await Audit(Actor.Id, "invitation.revoked", { CommunityId: Row.CommunityId, TargetType: "invitation", TargetId: Row.Id, Data: { Label: Row.Label } });
}

async function SendInvitations(Actor: Viewer, CommunityId: string, Addresses: string[], Options: { Message: string; GrantsVerified: boolean }) {
	const { Community } = await RequireMember(Actor, CommunityId, "moderator");
	const Unique = [...new Set(Addresses)];
	const Recent = await Db.select({ Email: Tables.Invitations.Email }).from(Tables.Invitations).where(and(eq(Tables.Invitations.CommunityId, CommunityId), inArray(Tables.Invitations.Email, Unique), isNull(Tables.Invitations.RevokedAt), sql`${Tables.Invitations.CreatedAt} > now() - interval '14 days'`));
	const Known = new Set(Recent.map((Row) => Row.Email));
	const Fresh = Unique.filter((Email) => !Known.has(Email));
	if (Fresh.length > 0) {
		const Rows = await Db.insert(Tables.Invitations).values(Fresh.map((Email) => ({ CommunityId, CreatedBy: Actor.Id, Code: MakeCode(), Label: "Email", Email, GrantsVerified: Options.GrantsVerified, MaxUses: 1, ExpiresAt: new Date(Date.now() + 30 * 86_400_000) }))).returning();
		for (const Row of Rows) await QueueEmail(null, Row.Email!, { Subject: "{name} invited you to {community}", Intro: Options.Message ? "{name} invited you to {community} on Neighborly and wrote: {message}" : "{name} invited you to {community} on Neighborly, a private place for neighbors to share news, help each other, and organize things.", Action: "Open the invitation", Url: JoinUrl(Row.Code), Outro: "The invitation is for you only and works for 30 days. If you do not know this community, ignore this email. We will not write again.", Values: { name: Actor.Name, community: Community.Name, message: Options.Message } }, Actor.Language);
		await Audit(Actor.Id, "invitation.emailed", { CommunityId, TargetType: "invitation", Data: { Total: Fresh.length } });
	}
	return { Sent: Fresh.length, Skipped: Unique.length - Fresh.length };
}

export async function InviteByEmail(Actor: Viewer, CommunityId: string, Input: { Emails: string; Message?: string; GrantsVerified?: boolean }) {
	await RequireWriter(Actor, CommunityId, "moderator");
	const Message = z.string().trim().max(500, "Keep the message under 500 characters.").parse(Input.Message ?? "");
	const Pieces = Input.Emails.slice(0, 10_000).split(/[\s,;]+/).filter(Boolean);
	if (Pieces.length === 0) throw new AppError("Enter a valid email address.", "invalid", "Emails");
	if (Pieces.length > 25) throw new AppError("Send up to 25 invitations at once.", "invalid", "Emails");
	const Bad = Pieces.find((Piece) => !Address.safeParse(Piece).success);
	if (Bad) throw new AppError("{email} is not a valid email address.", "invalid", "Emails", { email: Bad.slice(0, 80) });
	for (let Index = 0; Index < Pieces.length; Index++) await RateLimit(`invite-email:${Actor.Id}`, 50, 86_400);
	return SendInvitations(Actor, CommunityId, Pieces.map((Piece) => Address.parse(Piece)), { Message, GrantsVerified: Input.GrantsVerified ?? false });
}

export function ReadAddresses(Text: string) {
	const Rows = Text.replace(/^\uFEFF/, "").split(/\r\n|\n|\r/).filter((Row) => Row.trim());
	const Found: string[] = [];
	const Bad: number[] = [];
	Rows.forEach((Row, Index) => {
		const Cells = Row.split(/[,;\t]/).map((Cell) => Cell.trim().replace(/^"|"$/g, "").trim());
		const Match = Cells.map((Cell) => Address.safeParse(Cell)).find((Outcome) => Outcome.success);
		if (Match?.success) Found.push(Match.data);
		else if (Index > 0 || !Cells.some((Cell) => /e-?mail/i.test(Cell))) Bad.push(Index + 1);
	});
	return { Addresses: [...new Set(Found)], Bad };
}

export async function ImportMembers(Actor: Viewer, CommunityId: string, Input: { Csv: string; HasPermission: boolean; GrantsVerified?: boolean; Message?: string }) {
	await RequireWriter(Actor, CommunityId, "admin");
	await RequireEntitlement(CommunityId, "MemberImport");
	if (!Input.HasPermission) throw new AppError("Confirm that these people agreed to be contacted.", "invalid", "HasPermission");
	const Message = z.string().trim().max(500, "Keep the message under 500 characters.").parse(Input.Message ?? "");
	if (Input.Csv.length > 400_000) throw new AppError("That file is too large. Import up to 500 people at once.", "invalid", "Csv");
	const { Addresses, Bad } = ReadAddresses(Input.Csv);
	if (Addresses.length === 0) throw new AppError("We did not find any email addresses in that file.", "invalid", "Csv");
	if (Addresses.length > 500) throw new AppError("That file is too large. Import up to 500 people at once.", "invalid", "Csv");
	await RateLimit(`invite-import:${CommunityId}`, 4, 86_400);
	return { ...(await SendInvitations(Actor, CommunityId, Addresses, { Message, GrantsVerified: Input.GrantsVerified ?? false })), Unreadable: Bad.length };
}

async function FindByCode(Raw: string) {
	const Code = CleanCode(Raw);
	if (Code.length < 4) return null;
	const [Row] = await Db.select({ Invitation: Tables.Invitations, Community: Tables.Communities, Place: Tables.Places.Name, Creator: { Name: Tables.user.name, Role: Tables.Memberships.Role, Status: Tables.Memberships.Status } })
		.from(Tables.Invitations)
		.innerJoin(Tables.Communities, eq(Tables.Communities.Id, Tables.Invitations.CommunityId))
		.leftJoin(Tables.Places, eq(Tables.Places.Id, Tables.Communities.PlaceId))
		.leftJoin(Tables.user, eq(Tables.user.id, Tables.Invitations.CreatedBy))
		.leftJoin(Tables.Memberships, and(eq(Tables.Memberships.UserId, Tables.Invitations.CreatedBy), eq(Tables.Memberships.CommunityId, Tables.Invitations.CommunityId)))
		.where(and(eq(Tables.Invitations.Code, Code), isNull(Tables.Communities.DeletedAt)));
	return Row ?? null;
}

export async function PreviewInvitation(Reader: Viewer | null, Raw: string, Client: string) {
	await RateLimit(`join-view:${Reader?.Id ?? Client}`, Reader ? 60 : 40, 600);
	const Found = await FindByCode(Raw);
	if (!Found) return null;
	const State = StateOf(Found.Invitation);
	const Seat = Reader ? await FindMembership(Reader.Id, Found.Community.Id) : null;
	const Status = Seat?.Membership.Status ?? null;
	const IsPersonal = Found.Invitation.Label === "";
	const Members = await Db.select({ Total: count() }).from(Tables.Memberships).where(and(eq(Tables.Memberships.CommunityId, Found.Community.Id), eq(Tables.Memberships.Status, "active")));
	if (State !== "active" && Found.Community.Privacy === "invite" && Status !== "active") return { State, Code: Found.Invitation.Code, Community: null, Status, Inviter: null, NeedsApproval: false };
	return {
		State,
		Code: Found.Invitation.Code,
		Community: { Id: Found.Community.Id, Slug: Found.Community.Slug, Name: Found.Community.Name, Kind: Found.Community.Kind, Description: Found.Community.Description, Place: Found.Place?.replace(/ \d+$/, "") ?? null, Members: Members[0]!.Total, IsOfficial: Found.Community.VerifiedAt !== null },
		Status,
		Inviter: IsPersonal ? (Found.Creator?.Name?.split(" ")[0] ?? null) : null,
		NeedsApproval: IsPersonal && Found.Community.Privacy !== "public" && Status !== "active",
	};
}

export async function AcceptInvitation(Actor: Viewer, Raw: string, Note = "") {
	if (Actor.SuspendedUntil && Actor.SuspendedUntil > new Date()) RequireGoodStanding(Actor);
	await RateLimit(`join-code:${Actor.Id}`, 20, 600);
	const Text = z.string().trim().max(300, "Keep the note under 300 characters.").parse(Note);
	const Found = await FindByCode(Raw);
	if (!Found) throw new AppError("We do not know this code. Check it and try again.", "not_found", "Code");
	const { Invitation, Community, Creator } = Found;
	const Seat = await FindMembership(Actor.Id, Community.Id);
	const IsPersonal = Invitation.Label === "";
	const IsVouched = Creator?.Status === "active" && HasRole(Creator.Role ?? "member", "moderator");
	if (Seat?.Membership.Status === "active" && (Seat.Membership.VerifiedAt || !Invitation.GrantsVerified)) return { Status: "active" as const, Slug: Community.Slug };
	const State = StateOf(Invitation);
	if (State !== "active") throw new AppError("This invitation no longer works. Ask for a new one.", "conflict", "Code");
	if (IsPersonal && Community.Privacy === "invite" && !IsVouched) throw new AppError("This invitation no longer works. Ask for a new one.", "conflict", "Code");
	const IsKnown = await MatchesDomain(Actor, Community.Id);
	const Method = Invitation.GrantsVerified && !IsPersonal ? "invitation" : IsKnown ? "email_domain" : null;
	const Outcome = await Db.transaction(async (Connection) => {
		const [Used] = await Connection.update(Tables.Invitations).set({ Uses: sql`${Tables.Invitations.Uses} + 1` }).where(and(eq(Tables.Invitations.Id, Invitation.Id), isNull(Tables.Invitations.RevokedAt), or(isNull(Tables.Invitations.MaxUses), sql`${Tables.Invitations.Uses} < ${Tables.Invitations.MaxUses}`), or(isNull(Tables.Invitations.ExpiresAt), sql`${Tables.Invitations.ExpiresAt} > now()`))).returning();
		if (!Used) throw new AppError("This invitation no longer works. Ask for a new one.", "conflict", "Code");
		return Admit(Connection, Community.Id, Actor.Id, { Status: !IsPersonal || IsVouched || IsKnown || Community.Privacy === "public" ? "active" : "pending", Note: Text, Method, InvitedBy: Invitation.CreatedBy === Actor.Id ? null : Invitation.CreatedBy });
	});
	if (Outcome.Status === "pending" && !Seat) await NotifyRequest(Actor, Community);
	if (Outcome.Status === "active" && !Outcome.WasActive) await Track("community_join", Actor, Community.Id);
	return { Status: Outcome.Status, Slug: Community.Slug };
}
