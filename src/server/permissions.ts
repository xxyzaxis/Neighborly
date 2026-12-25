import "server-only";

import { and, eq, isNull, sql, type SQL } from "drizzle-orm";
import { cookies } from "next/headers";
import { cache } from "react";

import { Db, Tables } from "./db";
import { AppError } from "./errors";
import type { Viewer } from "./session";

export type Role = "member" | "moderator" | "admin" | "owner";
const Rank = { member: 0, moderator: 1, admin: 2, owner: 3 };

export function HasRole(Current: Role, Needed: Role) {
	return Rank[Current] >= Rank[Needed];
}

export const FindMembership = cache(async (UserId: string, CommunityId: string) => {
	const [Row] = await Db.select({ Membership: Tables.Memberships, Community: Tables.Communities })
		.from(Tables.Memberships)
		.innerJoin(Tables.Communities, eq(Tables.Communities.Id, Tables.Memberships.CommunityId))
		.where(and(eq(Tables.Memberships.UserId, UserId), eq(Tables.Memberships.CommunityId, CommunityId), isNull(Tables.Communities.DeletedAt)));
	return Row ?? null;
});

export async function RequireMember(Actor: Viewer, CommunityId: string, Needed: Role = "member") {
	const Found = await FindMembership(Actor.Id, CommunityId);
	if (!Found || Found.Membership.Status !== "active") throw new AppError("This is only available to members of the community.", "forbidden");
	if (!HasRole(Found.Membership.Role, Needed)) throw new AppError("You do not have permission to do that.", "forbidden");
	return Found;
}

export async function RequireReader(Actor: Viewer, Content: { CommunityId: string; AuthorId: string | null }) {
	const Found = await FindMembership(Actor.Id, Content.CommunityId);
	const IsMember = Found?.Membership.Status === "active";
	const IsOwn = Content.AuthorId === Actor.Id;
	if (!IsMember && !IsOwn) throw new AppError("Not found.", "not_found");
	const [Community] = Found ? [Found.Community] : await Db.select().from(Tables.Communities).where(eq(Tables.Communities.Id, Content.CommunityId));
	return { Community: Community!, Membership: IsMember ? Found.Membership : null, IsMember, IsOwn };
}

export async function RequireAuthor(Actor: Viewer, Content: { CommunityId: string; AuthorId: string | null }) {
	const Reader = await RequireReader(Actor, Content);
	if (!Reader.IsOwn) throw new AppError("You do not have permission to do that.", "forbidden");
	if (Reader.IsMember) await RequireWriter(Actor, Content.CommunityId);
	else RequireGoodStanding(Actor);
	return Reader;
}

export function OwnOrMember(ViewerId: string, AuthorColumn: unknown, CommunityColumn: unknown) {
	return sql`(${AuthorColumn} = ${ViewerId} or exists (select 1 from memberships reader where reader.community_id = ${CommunityColumn} and reader.user_id = ${ViewerId} and reader.status = 'active'))`;
}

export function RequireGoodStanding(Actor: Viewer) {
	if (Actor.SuspendedUntil && Actor.SuspendedUntil > new Date()) throw new AppError("Your account is suspended. You can appeal in Settings.", "forbidden");
	if (!Actor.EmailVerified) throw new AppError("Confirm your email first. We sent you a link.", "forbidden");
}

export async function RequireWriter(Actor: Viewer, CommunityId: string, Needed: Role = "member") {
	RequireGoodStanding(Actor);
	const Found = await RequireMember(Actor, CommunityId, Needed);
	if (Found.Membership.RestrictedUntil && Found.Membership.RestrictedUntil > new Date()) throw new AppError("You cannot post in this community right now. Check your notifications for the reason.", "forbidden");
	if (Found.Community.RequiresVerification && !Found.Membership.VerifiedAt && !HasRole(Found.Membership.Role, "moderator")) throw new AppError("Only verified residents can post here. Ask an administrator to verify you.", "forbidden");
	return Found;
}

export function RequirePlatform(Actor: Viewer, Needed: "support" | "moderator" | "admin") {
	const Order = { user: 0, support: 1, moderator: 2, admin: 3 };
	if (Order[Actor.PlatformRole] < Order[Needed]) throw new AppError("Not found.", "not_found");
}

export function NotBlocked(ViewerId: string, AuthorColumn: unknown) {
	return sql`(${AuthorColumn} is null or ${AuthorColumn} <> all(array(select blocked_id from blocks where blocker_id = ${ViewerId} union all select blocker_id from blocks where blocked_id = ${ViewerId})))`;
}

export function NotMuted(ViewerId: string, AuthorColumn: unknown) {
	return sql`(${AuthorColumn} is null or ${AuthorColumn} <> all(array(select muted_id from mutes where muter_id = ${ViewerId})))`;
}

export function ReachesEntrance(ViewerId: string, Post: SQL = sql`posts`) {
	return sql`(${Post}.entrance = '' or ${Post}.author_id = ${ViewerId} or exists (select 1 from memberships seat where seat.community_id = ${Post}.community_id and seat.user_id = ${ViewerId} and seat.status = 'active' and (seat.role <> 'member' or fold(seat.entrance) = fold(${Post}.entrance))))`;
}

export function InAudience(Seat: SQL, Post: SQL) {
	return sql`(${Seat}.community_id = ${Post}.community_id and ${Seat}.status = 'active' and ${Seat}.user_id is distinct from ${Post}.author_id and (${Post}.entrance = '' or fold(${Seat}.entrance) = fold(${Post}.entrance)))`;
}

export function NotBlockedBy(BlockerId: string, PersonColumn: SQL) {
	return sql`not exists (select 1 from blocks own where own.blocker_id = ${BlockerId} and own.blocked_id = ${PersonColumn})`;
}

export async function HasBlocked(BlockerId: string, BlockedId: string) {
	return (await Db.$count(Tables.Blocks, and(eq(Tables.Blocks.BlockerId, BlockerId), eq(Tables.Blocks.BlockedId, BlockedId)))) > 0;
}

export async function IsBlockedBetween(First: string, Second: string) {
	const Rows = await Db.execute(sql`select 1 from blocks where (blocker_id = ${First} and blocked_id = ${Second}) or (blocker_id = ${Second} and blocked_id = ${First}) limit 1`);
	return Rows.rows.length > 0;
}

export const ListMyCommunities = cache(async (UserId: string) =>
	Db.select({
		Id: Tables.Communities.Id,
		Slug: Tables.Communities.Slug,
		Name: Tables.Communities.Name,
		Kind: Tables.Communities.Kind,
		Accent: Tables.Communities.Accent,
		LogoId: Tables.Communities.LogoId,
		Lat: Tables.Communities.Lat,
		Lng: Tables.Communities.Lng,
		PlaceId: Tables.Communities.PlaceId,
		VerifiedAt: Tables.Communities.VerifiedAt,
		Role: Tables.Memberships.Role,
		IsVerified: sql<boolean>`${Tables.Memberships.VerifiedAt} is not null`,
	})
		.from(Tables.Memberships)
		.innerJoin(Tables.Communities, eq(Tables.Communities.Id, Tables.Memberships.CommunityId))
		.where(and(eq(Tables.Memberships.UserId, UserId), eq(Tables.Memberships.Status, "active"), isNull(Tables.Communities.DeletedAt)))
		.orderBy(sql`array_position(array['building','neighborhood','municipality','group']::community_kind[], ${Tables.Communities.Kind})`, Tables.Communities.Name),
);

export type MyCommunity = Awaited<ReturnType<typeof ListMyCommunities>>[number];

export const GetScope = cache(async (UserId: string) => {
	const Mine = await ListMyCommunities(UserId);
	const Chosen = (await cookies()).get("community")?.value;
	const Active = Mine.find((Community) => Community.Id === Chosen) ?? null;
	return { Active, Communities: Mine, Ids: Active ? [Active.Id] : Mine.map((Community) => Community.Id) };
});
