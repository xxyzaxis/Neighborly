import "server-only";

import { and, asc, eq, inArray, isNull, sql } from "drizzle-orm";
import { z } from "zod";

import { OrganizationKinds, type OrganizationKind } from "@/lib/catalog";

import { Audit } from "../audit";
import { Db, Tables } from "../db";
import { AppError } from "../errors";
import { Notify } from "../notify";
import { HasRole, RequireGoodStanding, RequireMember, type Role } from "../permissions";
import { HasOrganizationPlan } from "../plans";
import { RateLimit } from "../ratelimit";
import type { Viewer } from "../session";
import { RequireUnchanged, type Base } from "../versions";
import { TargetKey } from "./evidence";

const DetailsSchema = z.object({
	Name: z.string().trim().min(2, "Give the organization a name.").max(80, "Keep the name under 80 characters."),
	Kind: z.enum(Object.keys(OrganizationKinds) as [OrganizationKind], "Choose what kind of organization this is."),
	Description: z.string().trim().max(500, "Keep the description under 500 characters.").default(""),
});

export async function ListMyOrganizations(Actor: Viewer) {
	return Db.select({
		Id: Tables.Organizations.Id,
		Name: Tables.Organizations.Name,
		Slug: Tables.Organizations.Slug,
		Kind: Tables.Organizations.Kind,
		IsVerified: sql<boolean>`${Tables.Organizations.VerifiedAt} is not null`,
		Role: Tables.OrganizationMembers.Role,
		CommunityCount: sql<number>`(select count(*)::int from communities c where c.organization_id = ${Tables.Organizations.Id} and c.deleted_at is null)`,
	})
		.from(Tables.OrganizationMembers)
		.innerJoin(Tables.Organizations, eq(Tables.Organizations.Id, Tables.OrganizationMembers.OrganizationId))
		.where(eq(Tables.OrganizationMembers.UserId, Actor.Id))
		.orderBy(asc(Tables.Organizations.Name));
}

export async function RequireOrganization(Actor: Viewer, Slug: string, Needed: Role = "member") {
	const [Found] = await Db.select({ Organization: Tables.Organizations, Role: Tables.OrganizationMembers.Role })
		.from(Tables.Organizations)
		.innerJoin(Tables.OrganizationMembers, and(eq(Tables.OrganizationMembers.OrganizationId, Tables.Organizations.Id), eq(Tables.OrganizationMembers.UserId, Actor.Id)))
		.where(eq(Tables.Organizations.Slug, Slug));
	if (!Found) throw new AppError("Not found.", "not_found");
	if (!HasRole(Found.Role, Needed)) throw new AppError("You do not have permission to do that.", "forbidden");
	return Found;
}

function MakeSlug(Name: string) {
	return Name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 50) || "organization";
}

export async function CreateOrganization(Actor: Viewer, Input: z.input<typeof DetailsSchema>) {
	RequireGoodStanding(Actor);
	const Values = DetailsSchema.parse(Input);
	await RateLimit(`organization:${Actor.Id}`, 5, 86_400);
	return Db.transaction(async (Connection) => {
		await Connection.execute(sql`select pg_advisory_xact_lock(hashtext(${`organization:${Actor.Id}`}))`);
		const [Repeat] = await Connection.select({ Slug: Tables.Organizations.Slug }).from(Tables.Organizations).innerJoin(Tables.OrganizationMembers, and(eq(Tables.OrganizationMembers.OrganizationId, Tables.Organizations.Id), eq(Tables.OrganizationMembers.UserId, Actor.Id), eq(Tables.OrganizationMembers.Role, "owner"))).where(and(eq(Tables.Organizations.Name, Values.Name), eq(Tables.Organizations.Kind, Values.Kind), eq(Tables.Organizations.Description, Values.Description), sql`${Tables.Organizations.CreatedAt} > now() - interval '2 minutes'`)).limit(1);
		if (Repeat) return Repeat;
		const Address = MakeSlug(Values.Name);
		const [Taken] = await Connection.select({ Id: Tables.Organizations.Id }).from(Tables.Organizations).where(eq(Tables.Organizations.Slug, Address));
		const [Row] = await Connection.insert(Tables.Organizations).values({ ...Values, Slug: Taken ? `${Address}-${crypto.randomUUID().slice(0, 6)}` : Address }).returning();
		await Connection.insert(Tables.OrganizationMembers).values({ OrganizationId: Row!.Id, UserId: Actor.Id, Role: "owner" });
		await Audit(Actor.Id, "organization.created", { TargetType: "organization", TargetId: Row!.Id, Data: { Name: Values.Name } }, Connection);
		return { Slug: Row!.Slug };
	});
}

export async function UpdateOrganization(Actor: Viewer, Slug: string, Input: z.input<typeof DetailsSchema>, Before?: Base) {
	const { Organization } = await RequireOrganization(Actor, Slug, "admin");
	RequireGoodStanding(Actor);
	const Values = DetailsSchema.parse(Input);
	await Db.transaction(async (Connection) => {
		const [Current] = await Connection.select().from(Tables.Organizations).where(eq(Tables.Organizations.Id, Organization.Id)).for("update");
		if (!Current) throw new AppError("Not found.", "not_found");
		RequireUnchanged(Before, { Name: Current.Name, Kind: Current.Kind, Description: Current.Description });
		const IsRenamed = Values.Name !== Current.Name || Values.Kind !== Current.Kind;
		await Connection.update(Tables.Organizations).set({ ...Values, VerifiedAt: IsRenamed ? null : Current.VerifiedAt }).where(eq(Tables.Organizations.Id, Organization.Id));
		await Audit(Actor.Id, "organization.updated", { TargetType: "organization", TargetId: Organization.Id, Data: { Name: Values.Name, LostVerification: IsRenamed && Current.VerifiedAt !== null } }, Connection);
	});
}

export async function GetPortal(Actor: Viewer, Slug: string) {
	const { Organization, Role } = await RequireOrganization(Actor, Slug);
	const [HasPlan, Members, Linked, Mine] = await Promise.all([
		HasOrganizationPlan(Organization.Id),
		Db.select({ Id: Tables.user.id, Name: Tables.user.name, Image: Tables.user.image, Role: Tables.OrganizationMembers.Role }).from(Tables.OrganizationMembers).innerJoin(Tables.user, eq(Tables.user.id, Tables.OrganizationMembers.UserId)).where(eq(Tables.OrganizationMembers.OrganizationId, Organization.Id)).orderBy(sql`array_position(array['owner','admin','moderator','member']::member_role[], ${Tables.OrganizationMembers.Role})`, asc(Tables.user.name)).limit(200),
		Db.select({ Id: Tables.Communities.Id, Name: Tables.Communities.Name, Slug: Tables.Communities.Slug, Kind: Tables.Communities.Kind, LogoId: Tables.Communities.LogoId, MyRole: Tables.Memberships.Role })
			.from(Tables.Communities)
			.leftJoin(Tables.Memberships, and(eq(Tables.Memberships.CommunityId, Tables.Communities.Id), eq(Tables.Memberships.UserId, Actor.Id), eq(Tables.Memberships.Status, "active")))
			.where(and(eq(Tables.Communities.OrganizationId, Organization.Id), isNull(Tables.Communities.DeletedAt)))
			.orderBy(asc(Tables.Communities.Name)).limit(500),
		Db.select({ Id: Tables.Communities.Id, Name: Tables.Communities.Name }).from(Tables.Memberships).innerJoin(Tables.Communities, eq(Tables.Communities.Id, Tables.Memberships.CommunityId)).where(and(eq(Tables.Memberships.UserId, Actor.Id), eq(Tables.Memberships.Role, "owner"), eq(Tables.Memberships.Status, "active"), isNull(Tables.Communities.DeletedAt), isNull(Tables.Communities.OrganizationId))).orderBy(asc(Tables.Communities.Name)),
	]);
	const Numbers = HasPlan ? await CountForPortal(Organization.Id) : null;
	const CanManage = HasRole(Role, "admin");
	return {
		Organization: { Id: Organization.Id, Name: Organization.Name, Slug: Organization.Slug, Kind: Organization.Kind as OrganizationKind, Description: Organization.Description, IsVerified: Organization.VerifiedAt !== null },
		Role,
		CanManage,
		HasPlan,
		Members,
		Communities: Linked.map((Row) => ({ ...Row, CanOpenManage: Row.MyRole !== null && Row.MyRole !== "member", CanUnlink: CanManage || Row.MyRole === "owner", Numbers: Numbers?.get(Row.Id) ?? null })),
		Linkable: CanManage ? Mine : [],
		AnnounceSlug: Numbers ? (Linked.find((Row) => Row.MyRole === "admin" || Row.MyRole === "owner")?.Slug ?? null) : null,
	};
}

async function CountForPortal(OrganizationId: string) {
	const Rows = await Db.execute<{ id: string; members: number; joined: number; pending: number; reports: number; issues: number; posts: number; events: number }>(sql`
		select c.id,
			(select count(*)::int from memberships m where m.community_id = c.id and m.status = 'active') as members,
			(select count(*)::int from memberships m where m.community_id = c.id and m.status = 'active' and m.created_at > now() - interval '30 days') as joined,
			(select count(*)::int from memberships m where m.community_id = c.id and m.status = 'pending' and not m.awaits_email) as pending,
			(select count(distinct ${TargetKey})::int from reports where reports.community_id = c.id and reports.status = 'open') as reports,
			(select count(*)::int from issues i where i.community_id = c.id and i.status in ('submitted', 'reviewed', 'forwarded') and i.removed_at is null) as issues,
			(select count(*)::int from posts p where p.community_id = c.id and p.publish_at between now() - interval '7 days' and now() and p.deleted_at is null and p.removed_at is null) as posts,
			(select count(*)::int from events e where e.community_id = c.id and e.starts_at between now() and now() + interval '30 days' and e.cancelled_at is null and e.removed_at is null) as events
		from communities c where c.organization_id = ${OrganizationId} and c.deleted_at is null`);
	return new Map(Rows.rows.map((Row) => [Row.id, { Members: Row.members, Joined: Row.joined, Pending: Row.pending, Reports: Row.reports, Issues: Row.issues, Posts: Row.posts, Events: Row.events }]));
}

export async function LinkCommunity(Actor: Viewer, Slug: string, CommunityId: string) {
	const { Organization } = await RequireOrganization(Actor, Slug, "admin");
	RequireGoodStanding(Actor);
	const { Community } = await RequireMember(Actor, z.uuid().parse(CommunityId), "owner");
	await Db.transaction(async (Connection) => {
		const Changed = await Connection.update(Tables.Communities).set({ OrganizationId: Organization.Id }).where(and(eq(Tables.Communities.Id, Community.Id), isNull(Tables.Communities.OrganizationId))).returning({ Id: Tables.Communities.Id });
		if (Changed.length === 0) throw new AppError("This community is already linked to an organization.", "conflict");
		await Audit(Actor.Id, "organization.community_linked", { CommunityId: Community.Id, TargetType: "organization", TargetId: Organization.Id, Data: { Name: Organization.Name } }, Connection);
	});
}

export async function UnlinkCommunity(Actor: Viewer, Slug: string, CommunityId: string) {
	const { Organization, Role } = await RequireOrganization(Actor, Slug);
	if (!HasRole(Role, "admin")) await RequireMember(Actor, z.uuid().parse(CommunityId), "owner");
	await Db.transaction(async (Connection) => {
		const Changed = await Connection.update(Tables.Communities).set({ OrganizationId: null }).where(and(eq(Tables.Communities.Id, z.uuid().parse(CommunityId)), eq(Tables.Communities.OrganizationId, Organization.Id))).returning({ Id: Tables.Communities.Id });
		if (Changed.length === 0) throw new AppError("Not found.", "not_found");
		await Audit(Actor.Id, "organization.community_unlinked", { CommunityId, TargetType: "organization", TargetId: Organization.Id, Data: { Name: Organization.Name } }, Connection);
	});
}

export async function SearchColleagues(Actor: Viewer, Slug: string, Query: string) {
	const { Organization } = await RequireOrganization(Actor, Slug, "admin");
	const Text = Query.trim().slice(0, 60);
	if (Text.length < 2) return [];
	await RateLimit(`colleagues:${Actor.Id}`, 120, 600);
	const Rows = await Db.execute<{ id: string; name: string; image: string | null }>(sql`
		select u.id, u.name, u.image from "user" u
		where unaccent(u.name) ilike '%' || unaccent(${Text.replace(/[\\%_]/g, "\\$&")}) || '%'
			and u.id <> ${Actor.Id}
			and exists (select 1 from memberships them join memberships me on me.community_id = them.community_id and me.user_id = ${Actor.Id} and me.status = 'active' and me.role in ('admin', 'owner') where them.user_id = u.id and them.status = 'active')
			and not exists (select 1 from organization_members o where o.organization_id = ${Organization.Id} and o.user_id = u.id)
			and not exists (select 1 from blocks b where (b.blocker_id = u.id and b.blocked_id = ${Actor.Id}) or (b.blocker_id = ${Actor.Id} and b.blocked_id = u.id))
		order by u.name limit 8`);
	return Rows.rows.map((Row) => ({ Id: Row.id, Name: Row.name, Image: Row.image }));
}

export async function AddColleague(Actor: Viewer, Slug: string, UserId: string, NewRole: "member" | "admin") {
	const { Organization, Role } = await RequireOrganization(Actor, Slug, "admin");
	RequireGoodStanding(Actor);
	const Wanted = z.enum(["member", "admin"]).parse(NewRole);
	if (Wanted === "admin" && Role !== "owner") throw new AppError("Only an owner can change administrators.", "forbidden");
	await RateLimit(`organization-add:${Actor.Id}`, 40, 86_400);
	const Known = await Db.execute(sql`select 1 from memberships them join memberships me on me.community_id = them.community_id and me.user_id = ${Actor.Id} and me.status = 'active' and me.role in ('admin', 'owner') where them.user_id = ${UserId} and them.status = 'active' limit 1`);
	if (Known.rows.length === 0) throw new AppError("You can add people from communities you administer.", "forbidden");
	await Db.transaction(async (Connection) => {
		const Added = await Connection.insert(Tables.OrganizationMembers).values({ OrganizationId: Organization.Id, UserId, Role: Wanted }).onConflictDoNothing().returning();
		if (Added.length === 0) throw new AppError("This person is already in the organization.", "conflict");
		await Audit(Actor.Id, "organization.member_added", { TargetType: "organization", TargetId: Organization.Id, Data: { UserId, Role: Wanted } }, Connection);
		await Notify([UserId], { Kind: "invitation", Template: "{actor} added you to {organization}", Params: { actor: Actor.Name, organization: Organization.Name }, Href: `/organizations/${Organization.Slug}`, ActorId: Actor.Id }, Connection);
	});
}

export async function SetColleagueRole(Actor: Viewer, Slug: string, UserId: string, NewRole: "member" | "admin" | "owner") {
	const { Organization } = await RequireOrganization(Actor, Slug, "owner");
	const Wanted = z.enum(["member", "admin", "owner"]).parse(NewRole);
	await Db.transaction(async (Connection) => {
		const Seats = await Connection.select().from(Tables.OrganizationMembers).where(eq(Tables.OrganizationMembers.OrganizationId, Organization.Id)).for("update");
		const Seat = Seats.find((Row) => Row.UserId === UserId);
		if (!Seat) throw new AppError("Not found.", "not_found");
		if (Seat.Role === "owner" && Wanted !== "owner" && Seats.filter((Row) => Row.Role === "owner").length === 1) throw new AppError("Every organization needs an owner. Make someone else an owner first.", "conflict");
		await Connection.update(Tables.OrganizationMembers).set({ Role: Wanted }).where(and(eq(Tables.OrganizationMembers.OrganizationId, Organization.Id), eq(Tables.OrganizationMembers.UserId, UserId)));
		await Audit(Actor.Id, "organization.role_changed", { TargetType: "organization", TargetId: Organization.Id, Data: { UserId, From: Seat.Role, To: Wanted } }, Connection);
	});
}

export async function RemoveColleague(Actor: Viewer, Slug: string, UserId: string) {
	const { Organization, Role } = await RequireOrganization(Actor, Slug);
	await Db.transaction(async (Connection) => {
		const Seats = await Connection.select().from(Tables.OrganizationMembers).where(eq(Tables.OrganizationMembers.OrganizationId, Organization.Id)).for("update");
		const Seat = Seats.find((Row) => Row.UserId === UserId);
		if (!Seat) throw new AppError("Not found.", "not_found");
		if (UserId !== Actor.Id && !(Role === "owner" || (Role === "admin" && Seat.Role === "member"))) throw new AppError("You do not have permission to do that.", "forbidden");
		if (Seat.Role === "owner" && Seats.filter((Row) => Row.Role === "owner").length === 1) throw new AppError("Every organization needs an owner. Make someone else an owner first.", "conflict");
		await Connection.delete(Tables.OrganizationMembers).where(and(eq(Tables.OrganizationMembers.OrganizationId, Organization.Id), eq(Tables.OrganizationMembers.UserId, UserId)));
		await Audit(Actor.Id, UserId === Actor.Id ? "organization.member_left" : "organization.member_removed", { TargetType: "organization", TargetId: Organization.Id, Data: { UserId } }, Connection);
	});
}

export async function DeleteOrganization(Actor: Viewer, Slug: string) {
	const { Organization } = await RequireOrganization(Actor, Slug, "owner");
	await Db.transaction(async (Connection) => {
		const [Running] = await Connection.select({ Id: Tables.Subscriptions.Id }).from(Tables.Subscriptions).where(and(eq(Tables.Subscriptions.OrganizationId, Organization.Id), inArray(Tables.Subscriptions.Status, ["active", "trialing", "past_due", "unpaid"])));
		if (Running) throw new AppError("Cancel the subscription first and wait until it ends.", "conflict");
		await Connection.delete(Tables.Organizations).where(eq(Tables.Organizations.Id, Organization.Id));
		await Audit(Actor.Id, "organization.deleted", { TargetType: "organization", TargetId: Organization.Id, Data: { Name: Organization.Name } }, Connection);
	});
}
