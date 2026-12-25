import "server-only";

import { randomInt } from "node:crypto";

import { and, desc, eq, inArray, isNull, or, sql } from "drizzle-orm";
import { z } from "zod";

import { CleanCode } from "@/features/community/code";

import { Audit, Track } from "../audit";
import { Db, Tables } from "../db";
import { QueueEmail } from "../email";
import { Env } from "../env";
import { AppError } from "../errors";
import { FindMembership, HasRole, RequireGoodStanding, RequireMember, RequireWriter } from "../permissions";
import { RequireEntitlement } from "../plans";
import { RateLimit } from "../ratelimit";
import type { Viewer } from "../session";
import { RequireRealAccounts } from "./account";
import { Admit, FindFormer, HomeInput, TellOfJoin } from "./admission";
import { MatchesDomain, NotifyRequest } from "./communities";

type Invitation = typeof Tables.Invitations.$inferSelect;

const CreateInput = z.object({
	Label: z.string().trim().min(1, "Name the invitation so you can recognize it later.").max(60, "Keep the name under 60 characters."),
	GrantsVerified: z.boolean().default(false),
	SkipsApproval: z.boolean().default(false),
	MaxUses: z.coerce.number().int().min(1, "Allow at least one use.").max(10_000, "Allow at most 10,000 uses.").nullable().default(null),
	Days: z.coerce.number().int().min(1).max(365).nullable().default(null),
});
const Address = z.string().trim().toLowerCase().pipe(z.email("Enter a valid email address.").max(254));

function MakeCode() {
	return Array.from({ length: 8 }, () => "ABCDEFGHJKMNPQRSTUVWXYZ23456789"[randomInt(31)]).join("");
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
	const [Row] = await Db.insert(Tables.Invitations).values({ ...Input, SkipsApproval: Input.SkipsApproval || Input.GrantsVerified, CommunityId, CreatedBy: Actor.Id, Code: MakeCode(), ExpiresAt: Days ? new Date(Date.now() + Days * 86_400_000) : null }).returning();
	await Audit(Actor.Id, "invitation.created", { CommunityId, TargetType: "invitation", TargetId: Row!.Id, Data: { Label: Input.Label, GrantsVerified: Input.GrantsVerified, SkipsApproval: Input.SkipsApproval } });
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

export async function ListInvitations(Actor: Viewer, CommunityId: string, Page = 0, Query = "") {
	await RequireMember(Actor, CommunityId, "moderator");
	const Wanted = Query.trim().slice(0, 60).replace(/[\\%_]/g, "\\$&");
	const Rows = await Db.select({ Invitation: Tables.Invitations, Creator: Tables.user.name }).from(Tables.Invitations).leftJoin(Tables.user, eq(Tables.user.id, Tables.Invitations.CreatedBy)).where(and(eq(Tables.Invitations.CommunityId, CommunityId), Wanted ? sql`fold(${Tables.Invitations.Label} || ' ' || coalesce(${Tables.Invitations.Email}, '') || ' ' || ${Tables.Invitations.Code} || ' ' || ${Tables.Invitations.Flat}) like '%' || fold(${Wanted}) || '%'` : undefined)).orderBy(sql`(${Tables.Invitations.RevokedAt} is not null or coalesce(${Tables.Invitations.ExpiresAt} <= now(), false) or coalesce(${Tables.Invitations.Uses} >= ${Tables.Invitations.MaxUses}, false))`, desc(Tables.Invitations.CreatedAt)).limit(31).offset(Math.max(0, Page) * 30);
	return { HasMore: Rows.length > 30, Rows: Rows.slice(0, 30).map(({ Invitation, Creator }) => ({ Id: Invitation.Id, Code: Invitation.Code, Url: JoinUrl(Invitation.Code), Label: Invitation.Label, Email: Invitation.Email, IsPersonal: Invitation.Label === "", GrantsVerified: Invitation.GrantsVerified, SkipsApproval: Invitation.SkipsApproval, Flat: Invitation.Flat, Entrance: Invitation.Entrance, Uses: Invitation.Uses, MaxUses: Invitation.MaxUses, ExpiresAt: Invitation.ExpiresAt, State: StateOf(Invitation), Creator, CreatedAt: Invitation.CreatedAt })) };
}

export async function GetInvitation(Actor: Viewer, CommunityId: string, InvitationId: string) {
	const { Community } = await RequireMember(Actor, CommunityId, "moderator");
	const [Row] = await Db.select().from(Tables.Invitations).where(and(eq(Tables.Invitations.Id, z.uuid("Not found.").parse(InvitationId)), eq(Tables.Invitations.CommunityId, CommunityId)));
	if (!Row) throw new AppError("Not found.", "not_found");
	return { Id: Row.Id, Code: Row.Code, Url: JoinUrl(Row.Code), Label: Row.Label, State: StateOf(Row), Community: { Name: Community.Name, Description: Community.Description, Kind: Community.Kind } };
}

export async function SetInvitationAccess(Actor: Viewer, InvitationId: string, SkipsApproval: boolean) {
	const [Row] = await Db.select().from(Tables.Invitations).where(eq(Tables.Invitations.Id, z.uuid("Not found.").parse(InvitationId)));
	const Seat = Row && (await FindMembership(Actor.Id, Row.CommunityId));
	if (!Row || Row.Label === "" || Row.RevokedAt || Seat?.Membership.Status !== "active" || !HasRole(Seat.Membership.Role, "moderator")) throw new AppError("Not found.", "not_found");
	await RequireWriter(Actor, Row.CommunityId, "moderator");
	await Db.update(Tables.Invitations).set({ SkipsApproval, ...(SkipsApproval ? {} : { GrantsVerified: false }) }).where(eq(Tables.Invitations.Id, Row.Id));
	await Audit(Actor.Id, SkipsApproval ? "invitation.opened" : "invitation.guarded", { CommunityId: Row.CommunityId, TargetType: "invitation", TargetId: Row.Id, Data: { Label: Row.Label } });
}

export async function RevokeInvitation(Actor: Viewer, InvitationId: string) {
	const [Row] = await Db.select().from(Tables.Invitations).where(eq(Tables.Invitations.Id, z.uuid("Not found.").parse(InvitationId)));
	const Seat = Row && (await FindMembership(Actor.Id, Row.CommunityId));
	if (!Row || Seat?.Membership.Status !== "active" || (Row.CreatedBy !== Actor.Id && !HasRole(Seat.Membership.Role, "moderator"))) throw new AppError("Not found.", "not_found");
	const Changed = await Db.update(Tables.Invitations).set({ RevokedAt: new Date() }).where(and(eq(Tables.Invitations.Id, Row.Id), isNull(Tables.Invitations.RevokedAt))).returning();
	if (Changed.length > 0) await Audit(Actor.Id, "invitation.revoked", { CommunityId: Row.CommunityId, TargetType: "invitation", TargetId: Row.Id, Data: { Label: Row.Label } });
}

async function ListInvited(CommunityId: string, Emails: string[]) {
	const HasMovedOut = sql`(${Tables.Invitations.Uses} >= ${Tables.Invitations.MaxUses} and exists (select 1 from "user" u join former_members f on f.user_id = u.id where f.community_id = ${CommunityId} and lower(u.email) = invitations.email))`;
	const Rows = Emails.length === 0 ? [] : await Db.select({ Email: Tables.Invitations.Email }).from(Tables.Invitations).where(and(eq(Tables.Invitations.CommunityId, CommunityId), inArray(Tables.Invitations.Email, Emails), isNull(Tables.Invitations.RevokedAt), sql`${Tables.Invitations.CreatedAt} > now() - interval '14 days'`, sql`not coalesce(${HasMovedOut}, false)`));
	return new Set(Rows.map((Row) => Row.Email));
}

async function SendInvitations(Actor: Viewer, CommunityId: string, People: Pick<ImportRow, "Email" | "Flat" | "Entrance">[], Options: { Message: string; GrantsVerified: boolean }) {
	RequireRealAccounts();
	const { Community } = await RequireMember(Actor, CommunityId, "moderator");
	const Known = await ListInvited(CommunityId, People.map((Person) => Person.Email));
	const Fresh = People.filter((Person) => !Known.has(Person.Email));
	if (Fresh.length > 0) {
		const Rows = await Db.insert(Tables.Invitations).values(Fresh.map(({ Email, Flat, Entrance }) => ({ CommunityId, CreatedBy: Actor.Id, Code: MakeCode(), Label: "Email", Email, Flat, Entrance, GrantsVerified: Options.GrantsVerified, SkipsApproval: true, MaxUses: 1, ExpiresAt: new Date(Date.now() + 30 * 86_400_000) }))).returning();
		for (const Row of Rows) await QueueEmail(null, Row.Email!, { Subject: "{name} invited you to {community}", Intro: Options.Message ? "{name} invited you to {community} on Neighborly and wrote: {message}" : "{name} invited you to {community} on Neighborly, a private place for neighbors to share news, help each other, and organize things.", Action: "Open the invitation", Url: JoinUrl(Row.Code), Outro: "The invitation is for you only and works for 30 days. If you do not know this community, ignore this email. We will not write again.", Values: { name: Actor.Name, community: Community.Name, message: Options.Message } }, Actor.Language);
		await Audit(Actor.Id, "invitation.emailed", { CommunityId, TargetType: "invitation", Data: { Total: Fresh.length } });
	}
	return { Sent: Fresh.length, Skipped: People.length - Fresh.length };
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
	return SendInvitations(Actor, CommunityId, [...new Set(Pieces.map((Piece) => Address.parse(Piece)))].map((Email) => ({ Email, Flat: "", Entrance: "" })), { Message, GrantsVerified: Input.GrantsVerified ?? false });
}

export type ImportRow = { Line: number; Email: string; Flat: string; Entrance: string };

export function ReadImport(Text: string) {
	const Lines = Text.replace(/^\uFEFF/, "").split(/\r\n|\n|\r/);
	const Split = (Line: string) => Line.split(/[,;\t]/).map((Cell) => Cell.trim().replace(/^"|"$/g, "").trim());
	const Fold = (Cell: string) => Cell.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase();
	const First = Lines.findIndex((Line) => Line.trim());
	const Titles = First < 0 || Split(Lines[First]!).some((Cell) => Address.safeParse(Cell).success) ? null : Split(Lines[First]!).map(Fold);
	const Column = (Pattern: RegExp) => Titles?.findIndex((Title) => Pattern.test(Title)) ?? -1;
	const FlatColumn = Column(/^(flat|apartment|byt|cislo bytu|c\. bytu|unit)\b/);
	const EntranceColumn = Column(/^(entrance|vchod|staircase)\b/);
	const Rows: ImportRow[] = [];
	const Skipped: { Line: number; Text: string; Reason: "no_email" | "duplicate" | "too_long" }[] = [];
	Lines.forEach((Line, Index) => {
		if (!Line.trim() || (Titles && Index === First)) return;
		const Cells = Split(Line);
		const Match = Cells.map((Cell) => Address.safeParse(Cell)).find((Outcome) => Outcome.success);
		const Home = HomeInput.safeParse({ Flat: Cells[FlatColumn] ?? "", Entrance: Cells[EntranceColumn] ?? "" });
		const Skip = (Reason: (typeof Skipped)[number]["Reason"]) => Skipped.push({ Line: Index + 1, Text: Line.trim().slice(0, 200), Reason });
		if (!Match?.success) Skip("no_email");
		else if (Rows.some((Row) => Row.Email === Match.data)) Skip("duplicate");
		else if (!Home.success) Skip("too_long");
		else Rows.push({ Line: Index + 1, Email: Match.data, ...Home.data });
	});
	return { Rows, Skipped, HasHomes: FlatColumn >= 0 || EntranceColumn >= 0 };
}

async function CheckImport(Actor: Viewer, CommunityId: string, Csv: string) {
	await RequireWriter(Actor, CommunityId, "admin");
	await RequireEntitlement(CommunityId, "MemberImport");
	if (Csv.length > 400_000) throw new AppError("That file is too large. Import up to 500 people at once.", "invalid", "Csv");
	const Found = ReadImport(Csv);
	if (Found.Rows.length === 0) throw new AppError("We did not find any email addresses in that file.", "invalid", "Csv");
	if (Found.Rows.length > 500) throw new AppError("That file is too large. Import up to 500 people at once.", "invalid", "Csv");
	return Found;
}

export async function PreviewImport(Actor: Viewer, CommunityId: string, Csv: string) {
	const { Rows, Skipped, HasHomes } = await CheckImport(Actor, CommunityId, Csv);
	const Known = await ListInvited(CommunityId, Rows.map((Row) => Row.Email));
	return { Total: Rows.filter((Row) => !Known.has(Row.Email)).length, Invited: Known.size, HasHomes, Skipped, Sample: Rows.slice(0, 5) };
}

export async function ImportMembers(Actor: Viewer, CommunityId: string, Input: { Csv: string; HasPermission: boolean; GrantsVerified?: boolean; Message?: string }) {
	const { Rows, Skipped } = await CheckImport(Actor, CommunityId, Input.Csv);
	if (!Input.HasPermission) throw new AppError("Confirm that these people agreed to be contacted.", "invalid", "HasPermission");
	const Message = z.string().trim().max(500, "Keep the message under 500 characters.").parse(Input.Message ?? "");
	await RateLimit(`invite-import:${CommunityId}`, 4, 86_400);
	return { ...(await SendInvitations(Actor, CommunityId, Rows, { Message, GrantsVerified: Input.GrantsVerified ?? false })), Unreadable: Skipped.length };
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

function LetsIn(Found: NonNullable<Awaited<ReturnType<typeof FindByCode>>>) {
	const { Invitation, Community, Creator } = Found;
	if (Community.Privacy === "public") return true;
	if (Invitation.Label === "") return Community.Privacy === "invite" && Creator?.Status === "active" && HasRole(Creator.Role ?? "member", "moderator");
	return Community.Privacy === "invite" || Invitation.SkipsApproval;
}

function BringsBack(Reader: Viewer, Found: NonNullable<Awaited<ReturnType<typeof FindByCode>>>, Former: Awaited<ReturnType<typeof FindFormer>>) {
	const { Invitation, Community } = Found;
	return Former !== null && Former.Kind !== "removed" && Invitation.Email !== null && Invitation.Email === Reader.Email.toLowerCase() && Invitation.CreatedAt > Former.EndedAt && (Reader.EmailVerified || Community.Privacy !== "public");
}

export async function PreviewInvitation(Reader: Viewer | null, Raw: string, Client: string) {
	await RateLimit(`join-view:${Reader?.Id ?? Client}`, Reader ? 60 : 40, 600);
	const Found = await FindByCode(Raw);
	if (!Found) return null;
	const { Invitation, Community } = Found;
	const State = StateOf(Invitation);
	const Seat = Reader ? await FindMembership(Reader.Id, Community.Id) : null;
	const Status = Seat?.Membership.Status ?? null;
	const AwaitsEmail = Boolean(Seat?.Membership.AwaitsEmail);
	const Members = await Db.$count(Tables.Memberships, and(eq(Tables.Memberships.CommunityId, Community.Id), eq(Tables.Memberships.Status, "active")));
	if (State !== "active" && Community.Privacy === "invite" && Status !== "active" && Status !== "pending") return { State, Code: Invitation.Code, Community: null, Status, AwaitsEmail, Inviter: null, NeedsApproval: false, AsksHome: false };
	const Former = Reader !== null && Status !== "active" ? await FindFormer(Community.Id, Reader.Id) : null;
	const IsBarred = Former !== null && !BringsBack(Reader!, Found, Former);
	return {
		State,
		Code: Invitation.Code,
		Community: { Id: Community.Id, Slug: Community.Slug, Name: Community.Name, Kind: Community.Kind, Description: Community.Description, Place: Found.Place?.replace(/ \d+$/, "") ?? null, Members, IsOfficial: Community.VerifiedAt !== null },
		Status,
		AwaitsEmail,
		Inviter: Invitation.Label === "" ? (Found.Creator?.Name?.split(" ")[0] ?? null) : null,
		NeedsApproval: Status !== "active" && !AwaitsEmail && (IsBarred || State !== "active" || !LetsIn(Found)),
		AsksHome: Community.Kind === "building" && !Invitation.Flat && !Invitation.Entrance,
	};
}

export async function AcceptInvitation(Actor: Viewer, Raw: string, Note = "", RawHome: HomeInput = {}) {
	if (Actor.SuspendedUntil && Actor.SuspendedUntil > new Date()) RequireGoodStanding(Actor);
	await RateLimit(`join-code:${Actor.Id}`, 20, 600);
	const Text = z.string().trim().max(300, "Keep the note under 300 characters.").parse(Note);
	const Home = HomeInput.parse(RawHome);
	const Found = await FindByCode(Raw);
	if (!Found) throw new AppError("We do not know this code. Check it and try again.", "not_found", "Code");
	const { Invitation, Community } = Found;
	const Seat = await FindMembership(Actor.Id, Community.Id);
	const IsPersonal = Invitation.Label === "";
	if (Seat?.Membership.Status === "active" && (Seat.Membership.VerifiedAt || !Invitation.GrantsVerified)) return { Status: "active" as const, AwaitsEmail: false, Slug: Community.Slug };
	const State = StateOf(Invitation);
	const IsDirect = LetsIn(Found);
	if (State !== "active" || (IsPersonal && Community.Privacy === "invite" && !IsDirect)) throw new AppError("This invitation no longer works. Ask for a new one.", "conflict", "Code");
	const Former = await FindFormer(Community.Id, Actor.Id);
	const IsReturnApproved = BringsBack(Actor, Found, Former);
	if (!Seat && Former && !IsReturnApproved) await RateLimit(`rejoin:${Community.Id}:${Actor.Id}`, 3, 7 * 86_400);
	const IsKnown = await MatchesDomain(Actor, Community.Id);
	const Method = Invitation.GrantsVerified && !IsPersonal ? "invitation" : IsKnown && (Actor.EmailVerified || Community.Privacy !== "public") ? "email_domain" : null;
	const Outcome = await Db.transaction(async (Connection) => {
		const [Used] = await Connection.update(Tables.Invitations).set({ Uses: sql`${Tables.Invitations.Uses} + 1` }).where(and(eq(Tables.Invitations.Id, Invitation.Id), isNull(Tables.Invitations.RevokedAt), or(isNull(Tables.Invitations.MaxUses), sql`${Tables.Invitations.Uses} < ${Tables.Invitations.MaxUses}`), or(isNull(Tables.Invitations.ExpiresAt), sql`${Tables.Invitations.ExpiresAt} > now()`))).returning();
		if (!Used) throw new AppError("This invitation no longer works. Ask for a new one.", "conflict", "Code");
		const Result = await Admit(Connection, Community, Actor, { IsReturnApproved, IsDirect: IsDirect || IsKnown, Note: Text, Method, InvitedBy: Invitation.CreatedBy === Actor.Id ? null : Invitation.CreatedBy, InvitationId: Invitation.Id, Flat: Home.Flat || Invitation.Flat, Entrance: Home.Entrance || Invitation.Entrance });
		const IsOnlyAsked = Result.Status === "pending" && !Result.AwaitsEmail;
		if (IsOnlyAsked && (Invitation.Email !== null || Seat?.Membership.Status === "pending")) await Connection.update(Tables.Invitations).set({ Uses: sql`${Tables.Invitations.Uses} - 1` }).where(eq(Tables.Invitations.Id, Invitation.Id));
		return Result;
	});
	if (Outcome.Status === "pending" && !Outcome.AwaitsEmail && !Seat) await NotifyRequest(Actor, Community);
	if (Outcome.Status === "active" && !Outcome.WasActive) {
		await TellOfJoin(Actor, Community);
		await Track("community_join", Actor, Community.Id);
	}
	return { Status: Outcome.Status, AwaitsEmail: Outcome.AwaitsEmail, Slug: Community.Slug };
}
