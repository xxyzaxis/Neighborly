import "server-only";

import { and, count, desc, eq, gt, inArray, isNull, ne, or, sql } from "drizzle-orm";
import { z } from "zod";

import { Interests } from "@/lib/catalog";

import { Audit, Track } from "../audit";
import { Db, Tables, type Executor, type Transaction } from "../db";
import { AppError } from "../errors";
import { AttachMedia } from "../media";
import { ListMemberIds, Notify } from "../notify";
import { FindMembership, HasRole, InAudience, NotBlocked, ReachesEntrance, RequireGoodStanding, RequireMember, RequireWriter } from "../permissions";
import { GetCommunityPlan, RequireEntitlement } from "../plans";
import { RateLimit } from "../ratelimit";
import type { Viewer } from "../session";
import { RequireUnchanged, type Base } from "../versions";
import { AdmitConfirmed, Admit, FindFormer, HomeInput, TellOfJoin } from "./admission";
import { CountContributions, DeleteContributions, EndActivity } from "./departure";
import { FoldText, GetPlace } from "./places";
import { AnnouncePost } from "./posts";

type Community = typeof Tables.Communities.$inferSelect;

const Line = (Maximum: number, Message: string) => z.string().trim().max(Maximum, Message);
const Name = z.string().trim().min(3, "Give the community a name with at least 3 characters.").max(60, "Keep the name under 60 characters.");
const Description = Line(600, "Keep the description under 600 characters.");
const Rules = Line(4000, "Keep the rules under 4000 characters.");
const Welcome = Line(1200, "Keep the welcome message under 1200 characters.");
const Privacy = z.enum(["public", "private", "invite"], "Choose who can join.");
const Topic = z.union([z.literal(""), z.enum(Object.keys(Interests) as [keyof typeof Interests])]);
const LinkAddress = z.string().trim().max(400, "That link is too long.").refine((Value) => /^https?:\/\/[^\s]+\.[^\s]+$/i.test(Value) || /^\/(?!\/)[^\s\\]*$/.test(Value), "Links must start with https:// or be a page in Neighborly, such as /events.");

const CreateInput = z.object({
	Kind: z.enum(["neighborhood", "building", "group"], "Choose what kind of community this is."),
	Name,
	PlaceId: z.uuid("Choose a place from the list.").nullable(),
	Privacy,
	Topic: Topic.default(""),
	Description: Description.default(""),
	Rules: Rules.default(""),
	WelcomeMessage: Welcome.default(""),
	Starters: z.array(z.object({ Category: z.enum(["announcement", "question", "general"]), Title: Line(120, "Keep the title under 120 characters."), Body: z.string().trim().min(1, "A first post cannot be empty.").max(3000, "Keep the post under 3000 characters.") })).max(4).default([]),
});

const PublicFields = {
	Id: Tables.Communities.Id,
	Slug: Tables.Communities.Slug,
	Name: Tables.Communities.Name,
	Kind: Tables.Communities.Kind,
	Privacy: Tables.Communities.Privacy,
	Description: Tables.Communities.Description,
	PlaceName: sql<string | null>`regexp_replace(${Tables.Places.Name}, ' \\d+$', '')`,
	IsOfficial: sql<boolean>`${Tables.Communities.VerifiedAt} is not null`,
	Members: sql<number>`(select count(*)::int from memberships m where m.community_id = ${Tables.Communities.Id} and m.status = 'active')`,
};

export type CommunityCard = { Id: string; Slug: string; Name: string; Kind: Community["Kind"]; Privacy: Community["Privacy"]; Description: string; PlaceName: string | null; IsOfficial: boolean; Members: number };

export async function ListMine(Actor: Viewer) {
	return Db.select({
		...PublicFields,
		LogoId: Tables.Communities.LogoId,
		Role: Tables.Memberships.Role,
		Status: Tables.Memberships.Status,
		AwaitsEmail: Tables.Memberships.AwaitsEmail,
		IsMuted: Tables.Memberships.Muted,
		RecentPosts: sql<number>`case when ${Tables.Memberships.Status} = 'active' then (select count(*)::int from posts p where p.community_id = ${Tables.Communities.Id} and p.publish_at between now() - interval '7 days' and now() and p.removed_at is null and p.deleted_at is null) else 0 end`,
		Waiting: sql<number>`case when ${Tables.Memberships.Status} = 'active' and ${Tables.Memberships.Role} <> 'member' then (select count(*)::int from memberships w where w.community_id = ${Tables.Communities.Id} and w.status = 'pending' and not w.awaits_email) else 0 end`,
	})
		.from(Tables.Memberships)
		.innerJoin(Tables.Communities, eq(Tables.Communities.Id, Tables.Memberships.CommunityId))
		.leftJoin(Tables.Places, eq(Tables.Places.Id, Tables.Communities.PlaceId))
		.where(and(eq(Tables.Memberships.UserId, Actor.Id), ne(Tables.Memberships.Status, "banned"), isNull(Tables.Communities.DeletedAt)))
		.orderBy(sql`${Tables.Memberships.Status} = 'pending'`, sql`array_position(array['building','neighborhood','municipality','group']::community_kind[], ${Tables.Communities.Kind})`, Tables.Communities.Name)
		.limit(200);
}

export async function ListWaitingRequests(Actor: Viewer, CommunityIds: string[]) {
	if (CommunityIds.length === 0) return [];
	return Db.select({ Id: Tables.Communities.Id, Slug: Tables.Communities.Slug, Name: Tables.Communities.Name, Total: sql<number>`(select count(*)::int from memberships w where w.community_id = ${Tables.Communities.Id} and w.status = 'pending' and not w.awaits_email)` })
		.from(Tables.Memberships).innerJoin(Tables.Communities, eq(Tables.Communities.Id, Tables.Memberships.CommunityId))
		.where(and(eq(Tables.Memberships.UserId, Actor.Id), eq(Tables.Memberships.Status, "active"), ne(Tables.Memberships.Role, "member"), inArray(Tables.Communities.Id, CommunityIds), isNull(Tables.Communities.DeletedAt), sql`exists (select 1 from memberships w where w.community_id = ${Tables.Communities.Id} and w.status = 'pending' and not w.awaits_email)`))
		.orderBy(Tables.Communities.Name).limit(5);
}

export async function FindCommunities(Actor: Viewer, Input: { Query?: string; PlaceId?: string | null; Kind?: string; Page?: number }) {
	const Query = FoldText((Input.Query ?? "").slice(0, 80));
	const Kind = z.enum(["neighborhood", "building", "group", "municipality"]).optional().catch(undefined).parse(Input.Kind || undefined);
	const Place = await GetPlace(Input.PlaceId === undefined ? Actor.PlaceId : Input.PlaceId);
	const Page = Math.min(50, Math.max(0, Math.trunc(Input.Page ?? 0) || 0));
	const Range = Place ? sql<number>`sqrt(power((${Tables.Places.Lat} - ${Place.Lat}) * 111.2, 2) + power((${Tables.Places.Lng} - ${Place.Lng}) * 111.2 * cos(radians(${Place.Lat})), 2))` : null;
	const Folded = sql`regexp_replace(lower(unaccent(${Tables.Communities.Name})), '[^a-z0-9]+', ' ', 'g')`;
	const Matches = Query ? sql`(' ' || ${Folded} like ${`% ${Query}%`} or word_similarity(${Query}, ${Folded}) > 0.5 or lower(unaccent(${Tables.Places.Name})) like ${`${Query}%`})` : undefined;
	if (!Query && !Range) return { Place, Rows: [], HasMore: false };
	const Rows = await Db.select({ ...PublicFields, Status: Tables.Memberships.Status, Distance: Range ?? sql<number | null>`null` })
		.from(Tables.Communities)
		.leftJoin(Tables.Places, eq(Tables.Places.Id, Tables.Communities.PlaceId))
		.leftJoin(Tables.Memberships, and(eq(Tables.Memberships.CommunityId, Tables.Communities.Id), eq(Tables.Memberships.UserId, Actor.Id)))
		.where(and(isNull(Tables.Communities.DeletedAt), ne(Tables.Communities.Privacy, "invite"), Actor.EmailVerified ? undefined : or(eq(Tables.Communities.Privacy, "public"), sql`${Tables.Memberships.Status} is not null`), sql`${Tables.Memberships.Status} is distinct from 'banned'`, Kind ? eq(Tables.Communities.Kind, Kind) : undefined, Matches, !Query && Range ? sql`(${Tables.Memberships.Status} is null and ${Range} < 25)` : undefined))
		.orderBy(...(Query ? [desc(sql`(' ' || ${Folded} like ${`% ${Query}%`})::int`), desc(sql`word_similarity(${Query}, ${Folded})`)] : []), ...(Range ? [sql`round(coalesce(${Range}, 999)::numeric / 3)`] : []), desc(PublicFields.Members), Tables.Communities.Name)
		.limit(21)
		.offset(Page * 20);
	return { Place, Rows: Rows.slice(0, 20).map((Row) => ({ ...Row, Distance: Row.Distance === null ? null : Number(Row.Distance) })), HasMore: Rows.length > 20 };
}

export async function FindSimilarCommunities(Actor: Viewer, Input: { Name: string; PlaceId: string | null }) {
	const Query = FoldText(Input.Name.slice(0, 60));
	if (Query.length < 3 || !Input.PlaceId || !z.uuid().safeParse(Input.PlaceId).success) return [];
	await RateLimit(`similar:${Actor.Id}`, 200, 600);
	const { Rows } = await FindCommunities(Actor, { Query, PlaceId: Input.PlaceId });
	return Rows.filter((Row) => Row.Distance !== null && Row.Distance < 15).slice(0, 3).map(({ Slug, Name, Members, PlaceName }) => ({ Slug, Name, Members, PlaceName }));
}

export async function GetCommunityPage(Actor: Viewer, Slug: string) {
	const [Row] = await Db.select({ ...PublicFields, Community: Tables.Communities, Membership: Tables.Memberships })
		.from(Tables.Communities)
		.leftJoin(Tables.Places, eq(Tables.Places.Id, Tables.Communities.PlaceId))
		.leftJoin(Tables.Memberships, and(eq(Tables.Memberships.CommunityId, Tables.Communities.Id), eq(Tables.Memberships.UserId, Actor.Id)))
		.where(and(eq(Tables.Communities.Slug, Slug), isNull(Tables.Communities.DeletedAt)));
	if (!Row) throw new AppError("Not found.", "not_found");
	const { Community, Membership, ...Card } = Row;
	const Status = Membership?.Status ?? null;
	if (Status !== "active" || !Membership) {
		const [Past, Left] = Status ? [null, { Posts: 0, Comments: 0 }] : await Promise.all([FindFormer(Community.Id, Actor.Id), CountContributions(Actor.Id, Community.Id)]);
		if (Community.Privacy === "invite" && Status !== "pending" && Past?.Kind !== "moved_out" && Left.Posts + Left.Comments === 0) throw new AppError("Not found.", "not_found");
		return { Card, Status, Request: Membership?.Status === "pending" ? { AwaitsEmail: Membership.AwaitsEmail, Note: Membership.RequestNote, Flat: Membership.Flat, Entrance: Membership.Entrance, CreatedAt: Membership.CreatedAt } : null, Past, Left, Member: null };
	}
	const [Domain] = await Db.select().from(Tables.CommunityEmailDomains).where(and(eq(Tables.CommunityEmailDomains.CommunityId, Community.Id), eq(Tables.CommunityEmailDomains.Domain, Actor.Email.split("@")[1]!.toLowerCase())));
	return {
		Card,
		Status,
		Request: null,
		Past: null,
		Left: { Posts: 0, Comments: 0 },
		Member: {
			Role: Membership.Role,
			Flat: Membership.Flat,
			Entrance: Membership.Entrance,
			IsMuted: Membership.Muted,
			IsVerified: Membership.VerifiedAt !== null,
			JoinedAt: Membership.CreatedAt,
			RestrictedUntil: Membership.RestrictedUntil && Membership.RestrictedUntil > new Date() ? Membership.RestrictedUntil : null,
			CanVerifyByEmail: Boolean(Domain) && Membership.VerifiedAt === null && Actor.EmailVerified,
			RequiresVerification: Community.RequiresVerification,
			WelcomeMessage: Community.WelcomeMessage,
			Rules: Community.Rules,
			Shortcuts: Community.Shortcuts,
			Accent: Community.Accent,
			LogoId: Community.LogoId,
			CoverId: Community.CoverId,
			Topic: Community.Topic,
			CreatedAt: Community.CreatedAt,
		},
	};
}

export async function MatchesDomain(Actor: Viewer, CommunityId: string, Connection: Executor = Db) {
	const [Row] = await Connection.select().from(Tables.CommunityEmailDomains).where(and(eq(Tables.CommunityEmailDomains.CommunityId, CommunityId), eq(Tables.CommunityEmailDomains.Domain, Actor.Email.split("@")[1]!.toLowerCase())));
	return Boolean(Row);
}

export async function NotifyRequest(Actor: Viewer, Community: Pick<Community, "Id" | "Name" | "Slug">) {
	const Others = await Db.$count(Tables.Memberships, and(eq(Tables.Memberships.CommunityId, Community.Id), eq(Tables.Memberships.Status, "pending"), eq(Tables.Memberships.AwaitsEmail, false), ne(Tables.Memberships.UserId, Actor.Id)));
	await Notify(await ListMemberIds(Community.Id, "moderator"), { Kind: "membership", ActorId: Actor.Id, CommunityId: Community.Id, ...(Others > 0 ? { Template: "{actor} and others are waiting to join {community}. Requests to answer: {n}" } : { Template: "{actor} asked to join {community}." }), Params: { actor: Actor.Name, community: Community.Name, n: String(Others + 1) }, Href: `/c/${Community.Slug}/manage/members?view=requests`, GroupKey: `requests:${Community.Id}` });
}

const RequestNote = Line(300, "Keep the note under 300 characters.");

export async function JoinCommunity(Actor: Viewer, CommunityId: string, Note = "", RawHome: HomeInput = {}) {
	if (Actor.SuspendedUntil && Actor.SuspendedUntil > new Date()) RequireGoodStanding(Actor);
	const Text = RequestNote.parse(Note);
	const Home = HomeInput.parse(RawHome);
	await RateLimit(`join:${Actor.Id}`, 30, 86_400);
	const [Community] = await Db.select().from(Tables.Communities).where(and(eq(Tables.Communities.Id, z.uuid("Not found.").parse(CommunityId)), isNull(Tables.Communities.DeletedAt)));
	const Seat = Community && (await FindMembership(Actor.Id, Community.Id));
	if (!Community || (Community.Privacy === "invite" && !Seat)) throw new AppError("Not found.", "not_found");
	if (Seat?.Membership.Status === "active") return { Status: "active" as const, AwaitsEmail: false, Slug: Community.Slug };
	if (!Seat && (await FindFormer(Community.Id, Actor.Id))) await RateLimit(`rejoin:${Community.Id}:${Actor.Id}`, 3, 7 * 86_400);
	const IsKnown = await MatchesDomain(Actor, Community.Id);
	const Outcome = await Db.transaction((Connection) => Admit(Connection, Community, Actor, { IsDirect: Community.Privacy === "public" || IsKnown, Note: Text, Method: IsKnown && (Actor.EmailVerified || Community.Privacy !== "public") ? "email_domain" : null, ...Home }));
	if (Outcome.Status === "pending" && !Outcome.AwaitsEmail && Seat?.Membership.Status !== "pending") await NotifyRequest(Actor, Community);
	if (Outcome.Status === "active") {
		await TellOfJoin(Actor, Community);
		await Track("community_join", Actor, Community.Id);
	}
	return { Status: Outcome.Status, AwaitsEmail: Outcome.AwaitsEmail, Slug: Community.Slug };
}

export async function UpdateRequest(Actor: Viewer, CommunityId: string, Note: string, RawHome: HomeInput = {}) {
	const Text = RequestNote.parse(Note);
	const Home = HomeInput.parse(RawHome);
	const Seat = await FindMembership(Actor.Id, z.uuid("Not found.").parse(CommunityId));
	if (Seat?.Membership.Status !== "pending" || Seat.Membership.AwaitsEmail) throw new AppError("Your request was already answered. Refresh the page.", "conflict");
	await RateLimit(`join-note:${Actor.Id}`, 10, 86_400);
	await Db.update(Tables.Memberships).set({ RequestNote: Text, ...Home }).where(and(eq(Tables.Memberships.CommunityId, CommunityId), eq(Tables.Memberships.UserId, Actor.Id), eq(Tables.Memberships.Status, "pending")));
	await NotifyRequest(Actor, Seat.Community);
}

export async function VerifyByEmail(Actor: Viewer, CommunityId: string) {
	RequireGoodStanding(Actor);
	await RequireMember(Actor, CommunityId);
	if (!(await MatchesDomain(Actor, CommunityId))) throw new AppError("Your email address does not match this community.", "forbidden");
	await Db.update(Tables.Memberships).set({ VerifiedAt: new Date(), VerifiedMethod: "email_domain" }).where(and(eq(Tables.Memberships.CommunityId, CommunityId), eq(Tables.Memberships.UserId, Actor.Id), isNull(Tables.Memberships.VerifiedAt)));
}

export async function LeaveCommunity(Actor: Viewer, CommunityId: string, Options: { DeletePosts?: boolean } = {}) {
	await Db.transaction(async (Connection) => {
		await Connection.select({ Id: Tables.Communities.Id }).from(Tables.Communities).where(eq(Tables.Communities.Id, z.uuid("Not found.").parse(CommunityId))).for("update");
		const [Seat] = await Connection.select().from(Tables.Memberships).where(and(eq(Tables.Memberships.CommunityId, CommunityId), eq(Tables.Memberships.UserId, Actor.Id)));
		if (!Seat || Seat.Status === "banned") throw new AppError("Not found.", "not_found");
		if (Seat.Role === "owner" && Seat.Status === "active") {
			const [Others] = await Connection.select({ Total: count() }).from(Tables.Memberships).where(and(eq(Tables.Memberships.CommunityId, CommunityId), eq(Tables.Memberships.Role, "owner"), eq(Tables.Memberships.Status, "active"), ne(Tables.Memberships.UserId, Actor.Id)));
			if (Others!.Total === 0) throw new AppError("You are the only owner. Hand the community over to someone else first.", "conflict");
		}
		await Connection.delete(Tables.Memberships).where(and(eq(Tables.Memberships.CommunityId, CommunityId), eq(Tables.Memberships.UserId, Actor.Id)));
		if (Seat.Status === "active") await EndActivity(Connection, CommunityId, Actor);
		if (Options.DeletePosts) await DeleteContributions(Connection, CommunityId, Actor.Id);
		if (Seat.Role !== "member") await Audit(Actor.Id, "member.left", { CommunityId, TargetType: "user", TargetId: Actor.Id, Data: { UserId: Actor.Id, Role: Seat.Role } }, Connection);
	});
}

export async function SetMuted(Actor: Viewer, CommunityId: string, IsMuted: boolean) {
	await RequireMember(Actor, CommunityId);
	await Db.update(Tables.Memberships).set({ Muted: IsMuted }).where(and(eq(Tables.Memberships.CommunityId, CommunityId), eq(Tables.Memberships.UserId, Actor.Id)));
}

async function PickSlug(Connection: Transaction, Text: string) {
	const Base = FoldText(Text).replace(/ /g, "-").slice(0, 48).replace(/-$/, "") || "community";
	const [Taken] = await Connection.select({ Id: Tables.Communities.Id }).from(Tables.Communities).where(eq(Tables.Communities.Slug, Base));
	return Taken ? `${Base}-${crypto.randomUUID().slice(0, 5)}` : Base;
}

export async function CreateCommunity(Actor: Viewer, Raw: z.input<typeof CreateInput>) {
	RequireGoodStanding(Actor);
	const Input = CreateInput.parse(Raw);
	const Place = await GetPlace(Input.PlaceId);
	if (!Place && Input.Kind !== "group") throw new AppError("Choose a place from the list.", "invalid", "PlaceId");
	await RateLimit(`community:${Actor.Id}`, 5, 86_400);
	const Created = await Db.transaction(async (Connection) => {
		await Connection.execute(sql`select pg_advisory_xact_lock(hashtext(${`found:${Actor.Id}`}))`);
		const [Repeat] = await Connection.select().from(Tables.Communities).where(and(eq(Tables.Communities.CreatedBy, Actor.Id), eq(Tables.Communities.Name, Input.Name), eq(Tables.Communities.Kind, Input.Kind), eq(Tables.Communities.Description, Input.Description), eq(Tables.Communities.Rules, Input.Rules), isNull(Tables.Communities.DeletedAt), sql`${Tables.Communities.CreatedAt} > now() - interval '2 minutes'`)).limit(1);
		if (Repeat) return Repeat;
		const { Starters, ...Fields } = Input;
		const Position = Place ? { Lat: Math.round(Place.Lat * 1000) / 1000, Lng: Math.round(Place.Lng * 1000) / 1000 } : {};
		const [Row] = await Connection.insert(Tables.Communities).values({ ...Fields, PlaceId: Place?.Id ?? null, ...Position, Slug: await PickSlug(Connection, Input.Name), CreatedBy: Actor.Id }).returning();
		await Connection.insert(Tables.Memberships).values({ CommunityId: Row!.Id, UserId: Actor.Id, Role: "owner", VerifiedAt: new Date(), VerifiedMethod: "founder" });
		if (Starters.length > 0) {
			const Posts = await Connection.insert(Tables.Posts).values(Starters.map((Item, Index) => ({ CommunityId: Row!.Id, AuthorId: Actor.Id, Language: Actor.Language, ...Item, IsOfficial: Item.Category === "announcement", PinnedAt: Item.Category === "announcement" && Index === 0 ? new Date() : null, PublishAt: new Date(Date.now() - (Starters.length - Index) * 1000), NotifiedAt: new Date() }))).returning({ Id: Tables.Posts.Id });
			await Connection.insert(Tables.PostFollows).values(Posts.map((Post) => ({ PostId: Post.Id, UserId: Actor.Id })));
		}
		await Audit(Actor.Id, "community.created", { CommunityId: Row!.Id, TargetType: "community", TargetId: Row!.Id, Data: { Name: Input.Name } }, Connection);
		return Row!;
	});
	await Track("community_create", Actor, Created.Id);
	return { Id: Created.Id, Slug: Created.Slug };
}

const UpdateInput = z.object({
	Name,
	Description,
	WelcomeMessage: Welcome,
	Rules,
	Topic,
	PlaceId: z.uuid("Choose a place from the list.").nullable(),
	Privacy,
	RequiresVerification: z.boolean(),
	LogoId: z.uuid().nullable(),
	CoverId: z.uuid().nullable(),
	Accent: z.enum(["green", "clay", "sky", "plum"]),
	Shortcuts: z.array(z.object({ Label: z.string().trim().min(1, "Give every shortcut a name.").max(40, "Keep shortcut names under 40 characters."), Url: LinkAddress })).max(8, "Use up to 8 shortcuts."),
	Domains: z.array(z.string().trim().toLowerCase().transform((Value) => Value.replace(/^@/, "")).pipe(z.string().regex(/^(?!-)[a-z0-9-]+(\.[a-z0-9-]+)+$/, "Enter a domain such as school.sk."))).max(10, "Use up to 10 domains."),
}).partial();

export async function GetSettings(Actor: Viewer, CommunityId: string) {
	const { Community, Membership } = await RequireMember(Actor, CommunityId, "admin");
	const Domains = await Db.select({ Domain: Tables.CommunityEmailDomains.Domain }).from(Tables.CommunityEmailDomains).where(eq(Tables.CommunityEmailDomains.CommunityId, CommunityId)).orderBy(Tables.CommunityEmailDomains.Domain);
	const Place = await GetPlace(Community.PlaceId);
	const { Entitlements } = await GetCommunityPlan(CommunityId);
	const [Organization] = Community.OrganizationId ? await Db.select({ Name: Tables.Organizations.Name }).from(Tables.Organizations).where(eq(Tables.Organizations.Id, Community.OrganizationId)) : [];
	return {
		Id: Community.Id,
		Slug: Community.Slug,
		Kind: Community.Kind,
		Name: Community.Name,
		Description: Community.Description,
		WelcomeMessage: Community.WelcomeMessage,
		Rules: Community.Rules,
		Topic: Community.Topic,
		Privacy: Community.Privacy,
		RequiresVerification: Community.RequiresVerification,
		LogoId: Community.LogoId,
		CoverId: Community.CoverId,
		Accent: Community.Accent,
		Shortcuts: Community.Shortcuts,
		IsOfficial: Community.VerifiedAt !== null,
		Place: Place ? { Id: Place.Id, Name: Place.Name, Region: Place.Region, PostalCode: Place.PostalCode } : null,
		Domains: Domains.map((Row) => Row.Domain),
		IsOwner: Membership.Role === "owner",
		Organization: Organization?.Name ?? null,
		HasBranding: Entitlements.Branding,
	};
}

export async function UpdateCommunity(Actor: Viewer, CommunityId: string, Raw: z.input<typeof UpdateInput>, Before?: Base) {
	const { Community, Membership } = await RequireWriter(Actor, CommunityId, "admin");
	const { Domains, ...Input } = UpdateInput.parse(Raw);
	await RateLimit(`community-edit:${Actor.Id}`, 60, 3600);
	const Changed = Object.fromEntries(Object.entries(Input).filter(([Key, Value]) => Value !== undefined && JSON.stringify(Value) !== JSON.stringify(Community[Key as keyof Community]))) as Partial<typeof Input>;
	if (["Accent", "CoverId", "Shortcuts"].some((Key) => Key in Changed)) await RequireEntitlement(CommunityId, "Branding");
	if (Changed.Privacy && Membership.Role !== "owner") throw new AppError("Only an owner can change who can join.", "forbidden");
	if (Changed.Name && Community.VerifiedAt) throw new AppError("This community is marked as official. Contact support to change its name.", "forbidden", "Name");
	if (Domains?.some((Domain) => ["gmail.com", "googlemail.com", "outlook.com", "hotmail.com", "live.com", "yahoo.com", "icloud.com", "me.com", "proton.me", "protonmail.com", "seznam.cz", "email.cz", "azet.sk", "zoznam.sk", "centrum.sk", "centrum.cz", "post.sk", "pobox.sk", "atlas.sk", "gmx.com", "gmx.net", "aol.com"].includes(Domain))) throw new AppError("That is a public email service, so anyone could use it. Enter a domain that belongs to your organization.", "invalid", "Domains");
	const Place = Changed.PlaceId ? await GetPlace(Changed.PlaceId) : null;
	if (Changed.PlaceId && !Place) throw new AppError("Choose a place from the list.", "invalid", "PlaceId");
	const Sent = Object.keys({ ...Input, ...(Domains ? { Domains } : {}) });
	const ReadState = async (Connection: Executor) => {
		const [Row] = await Connection.select().from(Tables.Communities).where(eq(Tables.Communities.Id, CommunityId)).for("update");
		const Rows = await Connection.select({ Domain: Tables.CommunityEmailDomains.Domain }).from(Tables.CommunityEmailDomains).where(eq(Tables.CommunityEmailDomains.CommunityId, CommunityId)).orderBy(Tables.CommunityEmailDomains.Domain);
		return Object.fromEntries(Object.entries({ ...Row!, Domains: Rows.map((Item) => Item.Domain) }).filter(([Key]) => Sent.includes(Key)));
	};
	const Saved = await Db.transaction(async (Connection) => {
		RequireUnchanged(Before, await ReadState(Connection));
		const NewMedia = [Changed.LogoId, Changed.CoverId].filter((Id): Id is string => Boolean(Id));
		await AttachMedia(Actor, NewMedia, "public", null, Connection);
		const Position = Changed.PlaceId === undefined ? {} : { Lat: Place ? Math.round(Place.Lat * 1000) / 1000 : null, Lng: Place ? Math.round(Place.Lng * 1000) / 1000 : null };
		if (Changed.Privacy && Changed.Privacy !== "public" && Community.Privacy === "public") await Connection.execute(sql`update memberships m set status = 'pending', awaits_email = true from "user" u where u.id = m.user_id and m.community_id = ${CommunityId} and m.status = 'active' and m.role = 'member' and not u.email_verified`);
		if (Object.keys(Changed).length > 0) await Connection.update(Tables.Communities).set({ ...Changed, ...Position }).where(eq(Tables.Communities.Id, CommunityId));
		if (Domains) {
			await Connection.delete(Tables.CommunityEmailDomains).where(eq(Tables.CommunityEmailDomains.CommunityId, CommunityId));
			if (Domains.length > 0) await Connection.insert(Tables.CommunityEmailDomains).values([...new Set(Domains)].map((Domain) => ({ CommunityId, Domain })));
		}
		const Fields = [...Object.keys(Changed), ...(Domains ? ["Domains"] : [])];
		if (Fields.length > 0) await Audit(Actor.Id, "community.updated", { CommunityId, TargetType: "community", TargetId: CommunityId, Data: { Fields, ...(Changed.Privacy ? { From: Community.Privacy, To: Changed.Privacy } : {}) } }, Connection);
		return ReadState(Connection);
	});
	if (Changed.Privacy === "public") await AdmitConfirmed();
	return Saved;
}

export async function LeaveOrganization(Actor: Viewer, CommunityId: string) {
	const { Community } = await RequireWriter(Actor, CommunityId, "owner");
	const [Organization] = Community.OrganizationId ? await Db.select().from(Tables.Organizations).where(eq(Tables.Organizations.Id, Community.OrganizationId)) : [];
	if (!Organization) throw new AppError("This community is not linked to an organization.", "conflict");
	await Db.transaction(async (Connection) => {
		await Connection.update(Tables.Communities).set({ OrganizationId: null }).where(eq(Tables.Communities.Id, CommunityId));
		await Audit(Actor.Id, "organization.community_unlinked", { CommunityId, TargetType: "organization", TargetId: Organization.Id, Data: { Name: Organization.Name } }, Connection);
	});
}

export async function CloseCommunity(Actor: Viewer, CommunityId: string, TypedName: string) {
	const { Community } = await RequireWriter(Actor, CommunityId, "owner");
	if (TypedName.trim() !== Community.Name) throw new AppError("Type the name exactly as it is shown.", "invalid", "Name");
	const [Running] = await Db.select({ Id: Tables.Subscriptions.Id }).from(Tables.Subscriptions).where(and(eq(Tables.Subscriptions.CommunityId, CommunityId), inArray(Tables.Subscriptions.Status, ["active", "trialing", "past_due", "unpaid"]), eq(Tables.Subscriptions.CancelAtPeriodEnd, false)));
	if (Running) throw new AppError("Cancel the subscription under Billing first, so nobody pays for a closed community.", "conflict");
	const Members = await ListMemberIds(CommunityId);
	await Db.transaction(async (Connection) => {
		await Connection.update(Tables.Communities).set({ DeletedAt: new Date() }).where(eq(Tables.Communities.Id, CommunityId));
		await Connection.update(Tables.Invitations).set({ RevokedAt: new Date() }).where(and(eq(Tables.Invitations.CommunityId, CommunityId), isNull(Tables.Invitations.RevokedAt)));
		await Audit(Actor.Id, "community.closed", { CommunityId, TargetType: "community", TargetId: CommunityId, Data: { Name: Community.Name } }, Connection);
		await Notify(Members.filter((Id) => Id !== Actor.Id), { Kind: "membership", Template: "{community} was closed by its owner.", Params: { community: Community.Name }, Href: "/communities" }, Connection);
	});
}

export async function ListNotices(Actor: Viewer, CommunityId: string, Options: { Query?: string; Page?: number; IsArchive?: boolean } = {}) {
	await RequireMember(Actor, CommunityId);
	const Query = FoldText((Options.Query ?? "").slice(0, 80));
	const Page = Math.min(100, Math.max(0, Math.trunc(Options.Page ?? 0) || 0));
	const Rows = await Db.select({ Id: Tables.Posts.Id, Title: Tables.Posts.Title, Body: Tables.Posts.Body, Priority: Tables.Posts.Priority, PublishAt: Tables.Posts.PublishAt, ExpiresAt: Tables.Posts.ExpiresAt, AboutOn: Tables.Posts.AboutOn, EditedAt: Tables.Posts.EditedAt, IsPinned: sql<boolean>`${Tables.Posts.PinnedAt} is not null`, Author: Tables.user.name, IsNew: sql<boolean>`${Tables.AnnouncementReads.ReadAt} is null and ${Tables.Posts.AuthorId} is distinct from ${Actor.Id}` })
		.from(Tables.Posts)
		.leftJoin(Tables.user, eq(Tables.user.id, Tables.Posts.AuthorId))
		.leftJoin(Tables.AnnouncementReads, and(eq(Tables.AnnouncementReads.PostId, Tables.Posts.Id), eq(Tables.AnnouncementReads.UserId, Actor.Id)))
		.where(and(
			eq(Tables.Posts.CommunityId, CommunityId), eq(Tables.Posts.IsOfficial, true), isNull(Tables.Posts.RemovedAt), isNull(Tables.Posts.DeletedAt), isNull(Tables.Posts.EventId), sql`${Tables.Posts.PublishAt} <= now()`, ReachesEntrance(Actor.Id),
			Query ? sql`regexp_replace(lower(unaccent(${Tables.Posts.Title} || ' ' || ${Tables.Posts.Body})), '[^a-z0-9]+', ' ', 'g') like ${`%${Query}%`}` : Options.IsArchive ? sql`${Tables.Posts.ExpiresAt} <= now()` : or(isNull(Tables.Posts.ExpiresAt), gt(Tables.Posts.ExpiresAt, new Date())),
		))
		.orderBy(...(Query ? [] : [desc(sql`${Tables.Posts.PinnedAt} is not null`)]), desc(Tables.Posts.PublishAt))
		.limit(21)
		.offset(Page * 20);
	return { Rows: Rows.slice(0, 20).map((Row) => ({ ...Row, Body: Row.Body.slice(0, 400), IsExpired: Row.ExpiresAt !== null && Row.ExpiresAt <= new Date() })), HasMore: Rows.length > 20 };
}

export async function ListDocuments(Actor: Viewer, CommunityId: string, Page = 0) {
	await RequireMember(Actor, CommunityId);
	const { Posts, PostDocuments, Media } = Tables;
	const Rows = await Db.select({ Id: Media.Id, Name: Media.Name, Bytes: Media.Bytes, PostId: Posts.Id, Title: Posts.Title, PublishAt: Posts.PublishAt })
		.from(PostDocuments).innerJoin(Posts, eq(Posts.Id, PostDocuments.PostId)).innerJoin(Media, eq(Media.Id, PostDocuments.MediaId))
		.where(and(eq(Posts.CommunityId, CommunityId), isNull(Posts.RemovedAt), isNull(Posts.DeletedAt), sql`${Posts.PublishAt} <= now()`, or(eq(Posts.IsOfficial, true), NotBlocked(Actor.Id, Posts.AuthorId)), ReachesEntrance(Actor.Id)))
		.orderBy(desc(Posts.PublishAt), Posts.Id, PostDocuments.Position).limit(31).offset(Math.min(100, Math.max(0, Page)) * 30);
	return { Rows: Rows.slice(0, 30), HasMore: Rows.length > 30 };
}

export async function ListUpcoming(Actor: Viewer, CommunityId: string, Limit = 20) {
	await RequireMember(Actor, CommunityId);
	return Db.select({ Id: Tables.Events.Id, Title: Tables.Events.Title, StartsAt: Tables.Events.StartsAt, EndsAt: Tables.Events.EndsAt, Venue: Tables.Events.Venue, IsOfficial: Tables.Events.IsOfficial, IsCancelled: sql<boolean>`${Tables.Events.CancelledAt} is not null`, Going: sql<number>`(select count(*)::int from event_attendees a where a.event_id = ${Tables.Events.Id} and a.status = 'going')`, Mine: sql<string | null>`(select a.status from event_attendees a where a.event_id = ${Tables.Events.Id} and a.user_id = ${Actor.Id})` })
		.from(Tables.Events)
		.where(and(eq(Tables.Events.CommunityId, CommunityId), isNull(Tables.Events.RemovedAt), gt(Tables.Events.EndsAt, new Date()), NotBlocked(Actor.Id, Tables.Events.OrganizerId)))
		.orderBy(Tables.Events.StartsAt)
		.limit(Math.min(50, Limit));
}

export async function ListAnnouncements(Actor: Viewer, CommunityId: string, View: "live" | "scheduled" | "expired" | "deleted" = "live", Page = 0) {
	await RequireMember(Actor, CommunityId, "moderator");
	const When = View === "deleted" ? sql`${Tables.Posts.DeletedAt} > now() - interval '30 days'` : View === "scheduled" ? sql`${Tables.Posts.PublishAt} > now()` : View === "expired" ? sql`${Tables.Posts.PublishAt} <= now() and ${Tables.Posts.ExpiresAt} <= now()` : sql`${Tables.Posts.PublishAt} <= now() and (${Tables.Posts.ExpiresAt} is null or ${Tables.Posts.ExpiresAt} > now())`;
	const Rows = await Db.select({ Id: Tables.Posts.Id, Title: Tables.Posts.Title, Body: Tables.Posts.Body, Category: Tables.Posts.Category, Priority: Tables.Posts.Priority, PublishAt: Tables.Posts.PublishAt, ExpiresAt: Tables.Posts.ExpiresAt, DeletedAt: Tables.Posts.DeletedAt, IsPinned: sql<boolean>`${Tables.Posts.PinnedAt} is not null`, Author: Tables.user.name, AboutOn: Tables.Posts.AboutOn, Entrance: Tables.Posts.Entrance, RemindedAt: Tables.Posts.RemindedAt, Audience: sql<number>`(select count(*)::int from memberships m where ${InAudience(sql`m`, sql`posts`)})`, Reads: sql<number>`(select count(*)::int from announcement_reads r join memberships m on m.user_id = r.user_id where r.post_id = ${Tables.Posts.Id} and ${InAudience(sql`m`, sql`posts`)})`, Confirmed: sql<number>`(select count(*)::int from announcement_reads r join memberships m on m.user_id = r.user_id where r.post_id = ${Tables.Posts.Id} and r.acknowledged_at is not null and ${InAudience(sql`m`, sql`posts`)})` })
		.from(Tables.Posts)
		.leftJoin(Tables.user, eq(Tables.user.id, Tables.Posts.AuthorId))
		.where(and(eq(Tables.Posts.CommunityId, CommunityId), eq(Tables.Posts.IsOfficial, true), isNull(Tables.Posts.EventId), isNull(Tables.Posts.RemovedAt), View === "deleted" ? undefined : isNull(Tables.Posts.DeletedAt), When))
		.orderBy(View === "scheduled" ? Tables.Posts.PublishAt : View === "deleted" ? desc(Tables.Posts.DeletedAt) : desc(Tables.Posts.PublishAt))
		.limit(21)
		.offset(Math.max(0, Page) * 20);
	const Totals = await Db.execute<{ live: number; scheduled: number; expired: number; deleted: number }>(sql`
		select (count(*) filter (where deleted_at is null and publish_at <= now() and (expires_at is null or expires_at > now())))::int as live, (count(*) filter (where deleted_at is null and publish_at > now()))::int as scheduled, (count(*) filter (where deleted_at is null and publish_at <= now() and expires_at <= now()))::int as expired, (count(*) filter (where deleted_at > now() - interval '30 days'))::int as deleted
		from posts where community_id = ${CommunityId} and is_official and event_id is null and removed_at is null`);
	const Total = Totals.rows[0]!;
	return { Rows: Rows.slice(0, 20).map((Row) => ({ ...Row, Body: Row.Body.slice(0, 200) })), HasMore: Rows.length > 20, Counts: { Live: Total.live, Scheduled: Total.scheduled, Expired: Total.expired, Deleted: Total.deleted } };
}

export async function ChangeAnnouncement(Actor: Viewer, PostId: string, Change: "end" | "delete" | "publish") {
	const [Post] = await Db.select().from(Tables.Posts).where(and(eq(Tables.Posts.Id, z.uuid("Not found.").parse(PostId)), eq(Tables.Posts.IsOfficial, true), isNull(Tables.Posts.DeletedAt), isNull(Tables.Posts.RemovedAt)));
	if (!Post || (await FindMembership(Actor.Id, Post.CommunityId))?.Membership.Status !== "active") throw new AppError("Not found.", "not_found");
	await RequireWriter(Actor, Post.CommunityId, "moderator");
	const IsScheduled = Post.PublishAt > new Date();
	if ((Change === "delete" || Change === "publish") && !IsScheduled) throw new AppError("This announcement is already published. You can end it instead.", "conflict");
	if (Change === "end" && Post.ExpiresAt && Post.ExpiresAt <= new Date()) return;
	if (Change === "end" && IsScheduled) throw new AppError("This announcement is not published yet.", "conflict");
	const Changes = { end: { ExpiresAt: new Date(), PinnedAt: null }, delete: { DeletedAt: new Date() }, publish: { PublishAt: new Date() } }[Change];
	await Db.update(Tables.Posts).set(Changes).where(eq(Tables.Posts.Id, Post.Id));
	if (Change === "publish") await AnnouncePost(Post.Id);
	await Audit(Actor.Id, `announcement.${Change}`, { CommunityId: Post.CommunityId, TargetType: "post", TargetId: Post.Id, Data: { Title: Post.Title } });
}

const ManyInput = z.object({
	CommunityIds: z.array(z.uuid()).min(1, "Choose at least one community.").max(200),
	Title: z.string().trim().min(3, "Give the announcement a title.").max(140, "Keep the title under 140 characters."),
	Body: z.string().trim().max(8000, "Keep the text under 8,000 characters.").default(""),
	Category: z.enum(["announcement", "safety"]).default("announcement"),
	CommentsEnabled: z.boolean().default(true),
	Priority: z.enum(["normal", "important", "urgent"]).default("normal"),
	PublishAt: z.coerce.date().nullable().default(null),
	ExpiresAt: z.coerce.date().nullable().default(null),
	AboutOn: z.iso.date("Enter a valid date.").nullable().default(null),
	MediaIds: z.array(z.uuid()).max(8, "Add up to 8 photos.").default([]).transform((Ids) => [...new Set(Ids)]),
	DocumentIds: z.array(z.uuid()).max(5, "Add up to 5 documents.").default([]).transform((Ids) => [...new Set(Ids)]),
});

export async function ListPublishable(Actor: Viewer) {
	const Rows = await Db.select({ Id: Tables.Communities.Id, Name: Tables.Communities.Name, Kind: Tables.Communities.Kind, Members: PublicFields.Members }).from(Tables.Memberships).innerJoin(Tables.Communities, eq(Tables.Communities.Id, Tables.Memberships.CommunityId)).where(and(eq(Tables.Memberships.UserId, Actor.Id), eq(Tables.Memberships.Status, "active"), inArray(Tables.Memberships.Role, ["admin", "owner"]), isNull(Tables.Communities.DeletedAt))).orderBy(Tables.Communities.Name).limit(200);
	return Promise.all(Rows.map(async (Row) => ({ ...Row, IsLinked: (await GetCommunityPlan(Row.Id)).Entitlements.LinkedCommunities })));
}

export async function PublishToMany(Actor: Viewer, Raw: z.input<typeof ManyInput>) {
	const { CommunityIds, ...Input } = ManyInput.parse(Raw);
	const Ids = [...new Set(CommunityIds)];
	if (Input.PublishAt && Input.PublishAt < new Date(Date.now() - 60_000)) throw new AppError("Choose a time in the future.", "invalid", "PublishAt");
	if (Input.ExpiresAt && Input.ExpiresAt <= (Input.PublishAt ?? new Date())) throw new AppError("The announcement has to end after it starts.", "invalid", "ExpiresAt");
	for (const Id of Ids) {
		await RequireWriter(Actor, Id, "admin");
		const { Entitlements } = await GetCommunityPlan(Id);
		if (!Entitlements.LinkedCommunities) throw new AppError("Announcements to several communities are part of the Organization plan.", "upgrade_required");
	}
	await RateLimit(`announce-many:${Actor.Id}`, 20, 86_400);
	const Created = await Db.transaction(async (Connection) => {
		await Connection.execute(sql`select pg_advisory_xact_lock(hashtext(${`announce:${Actor.Id}`}))`);
		const [Repeat] = await Connection.select({ Id: Tables.Posts.Id }).from(Tables.Posts).where(and(eq(Tables.Posts.AuthorId, Actor.Id), inArray(Tables.Posts.CommunityId, Ids), eq(Tables.Posts.Title, Input.Title), eq(Tables.Posts.Body, Input.Body), isNull(Tables.Posts.DeletedAt), sql`${Tables.Posts.CreatedAt} > now() - interval '10 minutes'`)).limit(1);
		if (Repeat) return [];
		const BatchId = Ids.length > 1 ? crypto.randomUUID() : null;
		await AttachMedia(Actor, Input.MediaIds, "community", Ids[0]!, Connection);
		await AttachMedia(Actor, Input.DocumentIds, "community", Ids[0]!, Connection, true);
		const Posts = await Connection.insert(Tables.Posts).values(Ids.map((CommunityId) => ({ CommunityId, AuthorId: Actor.Id, BatchId, Category: Input.Category, CommentsEnabled: Input.CommentsEnabled, IsOfficial: true, Language: Actor.Language, Title: Input.Title, Body: Input.Body, Priority: Input.Priority, PublishAt: Input.PublishAt ?? new Date(), ExpiresAt: Input.ExpiresAt, AboutOn: Input.AboutOn }))).returning({ Id: Tables.Posts.Id, CommunityId: Tables.Posts.CommunityId });
		if (Input.MediaIds.length > 0) await Connection.insert(Tables.PostMedia).values(Posts.flatMap((Post) => Input.MediaIds.map((MediaId, Position) => ({ PostId: Post.Id, MediaId, Position }))));
		if (Input.DocumentIds.length > 0) await Connection.insert(Tables.PostDocuments).values(Posts.flatMap((Post) => Input.DocumentIds.map((MediaId, Position) => ({ PostId: Post.Id, MediaId, Position }))));
		for (const Post of Posts) await Audit(Actor.Id, "announcement.published", { CommunityId: Post.CommunityId, TargetType: "post", TargetId: Post.Id, Data: { Title: Input.Title, Communities: Ids.length } }, Connection);
		return Posts;
	});
	if (!Input.PublishAt) for (const Post of Created) await AnnouncePost(Post.Id);
	return { Total: Ids.length };
}

export async function GetManagedCommunity(Actor: Viewer, Slug: string) {
	const [Row] = await Db.select({ Id: Tables.Communities.Id }).from(Tables.Communities).where(and(eq(Tables.Communities.Slug, Slug), isNull(Tables.Communities.DeletedAt)));
	const Found = Row && (await FindMembership(Actor.Id, Row.Id));
	if (Found?.Membership.Status !== "active" || !HasRole(Found.Membership.Role, "moderator")) throw new AppError("Not found.", "not_found");
	const { Plan, Entitlements } = await GetCommunityPlan(Row!.Id);
	return { Id: Found.Community.Id, Slug: Found.Community.Slug, Name: Found.Community.Name, Kind: Found.Community.Kind, Privacy: Found.Community.Privacy, Accent: Found.Community.Accent, Role: Found.Membership.Role as "moderator" | "admin" | "owner", IsAdmin: HasRole(Found.Membership.Role, "admin"), Plan, Entitlements };
}
