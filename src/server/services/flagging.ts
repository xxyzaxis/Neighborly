import "server-only";

import { and, eq, inArray, isNull, sql } from "drizzle-orm";

import { ClaimsOfficial } from "@/lib/official";

import { Db, Tables, type Executor } from "../db";
import { ListMemberIds, Notify } from "../notify";

export const RoleRank = sql`case m.role when 'owner' then 3 when 'admin' then 2 when 'moderator' then 1 else 0 end`;

export async function ListReviewers(CommunityId: string, TargetUserId: string | null, ReporterIds: string[], Connection: Executor = Db) {
	const Rows = await Connection.execute<{ id: string }>(sql`
		select m.user_id as id from memberships m join profiles p on p.user_id = m.user_id
		where m.community_id = ${CommunityId} and m.status = 'active' and m.role <> 'member' and (p.suspended_until is null or p.suspended_until < now())
		and ${RoleRank} > coalesce((select case t.role when 'owner' then 3 when 'admin' then 2 when 'moderator' then 1 else 0 end from memberships t where t.community_id = ${CommunityId} and t.user_id = ${TargetUserId} and t.status = 'active'), 0)`);
	return Rows.rows.map((Row) => Row.id).filter((Id) => Id !== TargetUserId && !ReporterIds.includes(Id));
}

export async function NotifyPlatform(Reported: string | null, Connection: Executor = Db) {
	const Staff = await Connection.select({ Id: Tables.Profiles.UserId }).from(Tables.Profiles).where(inArray(Tables.Profiles.PlatformRole, ["moderator", "admin"]));
	await Notify(Staff.map((Row) => Row.Id).filter((Id) => Id !== Reported), { Kind: "moderation", Template: "There are reports waiting for the platform team.", Href: "/platform/escalations", GroupKey: "platform-reports" }, Connection);
}

export async function NotifyReviewers(CommunityId: string, Reviewers: string[], IsImportant: boolean, Connection: Executor = Db) {
	const [Community] = await Connection.select({ Slug: Tables.Communities.Slug, Name: Tables.Communities.Name }).from(Tables.Communities).where(eq(Tables.Communities.Id, CommunityId));
	await Notify(Reviewers, { Kind: "moderation", CommunityId, Template: "New reports are waiting for review in {community}.", Params: { community: Community!.Name }, Href: `/c/${Community!.Slug}/manage/moderation`, GroupKey: `reports:${CommunityId}`, Priority: IsImportant ? "important" : "normal" }, Connection);
}

type Finding = { PostId?: string; BusinessId?: string; CommunityId: string | null; TargetUserId: string | null; Snapshot: { Title: string; Body: string; MediaIds?: string[] } };

async function AddFinding(Item: Finding, Connection: Executor) {
	const { Reports } = Tables;
	const Same = Item.PostId ? eq(Reports.PostId, Item.PostId) : eq(Reports.BusinessId, Item.BusinessId!);
	const Known = await Connection.select({ Status: Reports.Status, Snapshot: Reports.Snapshot }).from(Reports).where(and(Same, eq(Reports.IsAutomatic, true)));
	if (Known.some((Row) => Row.Status === "open" || Row.Status === "escalated" || (Row.Snapshot.Title === Item.Snapshot.Title && Row.Snapshot.Body === Item.Snapshot.Body))) return;
	const Reviewers = Item.CommunityId ? await ListReviewers(Item.CommunityId, Item.TargetUserId, [], Connection) : [];
	await Connection.insert(Reports).values({ ...Item, Reason: "misinformation", IsAutomatic: true, Triage: 45, Status: Item.CommunityId && Reviewers.length === 0 ? "escalated" : "open" });
	if (Item.CommunityId && Reviewers.length > 0) await NotifyReviewers(Item.CommunityId, Reviewers, false, Connection);
	else await NotifyPlatform(Item.TargetUserId, Connection);
}

export async function CheckPostClaim(PostId: string, Connection: Executor = Db) {
	const [Post] = await Connection.select().from(Tables.Posts).where(and(eq(Tables.Posts.Id, PostId), isNull(Tables.Posts.RemovedAt), isNull(Tables.Posts.DeletedAt)));
	if (!Post || Post.IsOfficial || !ClaimsOfficial(Post.Title, Post.Body)) return;
	if (Post.AuthorId && (await ListMemberIds(Post.CommunityId, "moderator", Connection)).includes(Post.AuthorId)) return;
	const Media = await Connection.select({ Id: Tables.PostMedia.MediaId }).from(Tables.PostMedia).where(eq(Tables.PostMedia.PostId, PostId)).orderBy(Tables.PostMedia.Position);
	await AddFinding({ PostId, CommunityId: Post.CommunityId, TargetUserId: Post.AuthorId, Snapshot: { Title: Post.Title, Body: Post.Body, MediaIds: Media.map((Item) => Item.Id) } }, Connection);
}

export async function CheckBusinessClaim(BusinessId: string, Texts: string[], Connection: Executor = Db) {
	const Claims = Texts.filter((Text) => ClaimsOfficial(Text));
	if (Claims.length === 0) return;
	const [Business] = await Connection.select({ Name: Tables.Businesses.Name, OwnerId: Tables.Businesses.OwnerId, AddedBy: Tables.Businesses.AddedBy }).from(Tables.Businesses).where(and(eq(Tables.Businesses.Id, BusinessId), isNull(Tables.Businesses.RemovedAt)));
	if (Business) await AddFinding({ BusinessId, CommunityId: null, TargetUserId: Business.OwnerId ?? Business.AddedBy, Snapshot: { Title: Business.Name, Body: Claims.join("\n\n") } }, Connection);
}
