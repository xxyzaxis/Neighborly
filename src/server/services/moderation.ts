import "server-only";

import { and, count, desc, eq, gt, inArray, isNull, ne, notInArray, or, sql, type SQL } from "drizzle-orm";
import { z } from "zod";

import { ReportReasons } from "@/lib/catalog";

import { Audit } from "../audit";
import { Db, Tables, type Executor, type Transaction } from "../db";
import { AppError } from "../errors";
import { Notify, type Notice } from "../notify";
import { FindMembership, HasRole, ReachesEntrance, RequireMember, RequirePlatform, RequireWriter, type Role } from "../permissions";
import { RequireEntitlement } from "../plans";
import { RateLimit } from "../ratelimit";
import type { Viewer } from "../session";

import { EndSeat, Reinstate, RevokeInvitationsOf } from "./admission";
import { RecountComments } from "./comments";
import { EndActivity, TellOfMissingOrganizer } from "./departure";
import { TargetKey } from "./evidence";
import { ListReviewers, NotifyPlatform, NotifyReviewers, RoleRank } from "./flagging";

type Report = typeof Tables.Reports.$inferSelect;
type Action = typeof Tables.ModerationActions.$inferSelect;
type SanctionKind = "warn" | "restrict" | "ban" | "remove_member" | "suspend";

export const ReasonText = z.string().trim().min(10, "Write a reason of at least 10 characters. The person will read it.").max(1000, "Keep the reason under 1000 characters.");
const Days = z.coerce.number().int().min(1, "Choose how long this should last.").max(365, "Choose how long this should last.");
const Uuid = z.uuid("Not found.");
const TargetInput = z.union([z.strictObject({ PostId: Uuid }), z.strictObject({ CommentId: Uuid }), z.strictObject({ MessageId: Uuid }), z.strictObject({ ReviewId: Uuid }), z.strictObject({ BusinessId: Uuid }), z.strictObject({ UserId: z.string().min(1).max(100) })]);
const ReportInput = z.object({
	Target: TargetInput,
	CommunityId: Uuid.optional(),
	Reason: z.enum(Object.keys(ReportReasons) as [keyof typeof ReportReasons], "Choose what is wrong."),
	Details: z.string().trim().max(1000, "Keep the details under 1000 characters.").default(""),
	MessageIds: z.array(Uuid).max(20, "Choose up to 20 messages.").default([]),
});
const DecisionInput = z.object({
	Action: z.enum(["dismiss", "remove", "restore", "warn", "restrict", "ban", "escalate", "suspend", "return", "confirm"]),
	Reason: z.string().trim().max(1000, "Keep the reason under 1000 characters."),
	Days: Days.optional(),
	AlsoRemove: z.boolean().default(false),
}).refine((Value) => Value.Reason.length >= 10, { path: ["Reason"], error: (Problem) => (["dismiss", "escalate", "return", "confirm"].includes((Problem.input as { Action: string }).Action) ? "Write at least 10 characters. Other administrators will read it in the activity log." : "Write a reason of at least 10 characters. The person will read it.") });

const Severity = { illegal: 60, hate: 50, harassment: 45, scam: 45, misinformation: 45, privacy: 40, other: 15, spam: 15 };
const Ranks = { member: 0, moderator: 1, admin: 2, owner: 3 };

function SameTarget(Item: Pick<Report, "PostId" | "CommentId" | "MessageId" | "ReviewId" | "BusinessId" | "TargetUserId" | "TargetReference" | "CommunityId">): SQL {
	if (Item.TargetReference) return and(sql`${TargetKey} = ${Item.TargetReference}`, sql`${Tables.Reports.CommunityId} is not distinct from ${Item.CommunityId}`)!;
	const Name = (["PostId", "CommentId", "MessageId", "ReviewId", "BusinessId"] as const).find((Key) => Item[Key]);
	if (Name) return eq(Tables.Reports[Name], Item[Name]!);
	return and(eq(Tables.Reports.TargetUserId, Item.TargetUserId!), sql`num_nonnulls(${Tables.Reports.PostId}, ${Tables.Reports.CommentId}, ${Tables.Reports.MessageId}, ${Tables.Reports.ReviewId}, ${Tables.Reports.BusinessId}) = 0`, Item.CommunityId ? eq(Tables.Reports.CommunityId, Item.CommunityId) : isNull(Tables.Reports.CommunityId))!;
}

async function ResolveTarget(Actor: Viewer, Target: z.infer<typeof TargetInput>, Suggested?: string, MessageIds: string[] = []) {
	const Missing = () => new AppError("Not found.", "not_found");
	if ("PostId" in Target || "CommentId" in Target) {
		const [Comment] = "CommentId" in Target ? await Db.select().from(Tables.Comments).where(and(eq(Tables.Comments.Id, Target.CommentId), isNull(Tables.Comments.DeletedAt), isNull(Tables.Comments.RemovedAt))) : [];
		if ("CommentId" in Target && !Comment) throw Missing();
		const [Row] = await Db.select({ Post: Tables.Posts, Visibility: Tables.Events.Visibility }).from(Tables.Posts).leftJoin(Tables.Events, eq(Tables.Events.Id, Tables.Posts.EventId)).where(and(eq(Tables.Posts.Id, Comment?.PostId ?? ("PostId" in Target ? Target.PostId : "")), isNull(Tables.Posts.DeletedAt), isNull(Tables.Posts.RemovedAt), sql`${Tables.Posts.PublishAt} <= now()`, ReachesEntrance(Actor.Id)));
		if (!Row) throw Missing();
		const Membership = await FindMembership(Actor.Id, Row.Post.CommunityId);
		if (Membership?.Membership.Status !== "active" && Row.Visibility !== "public") throw Missing();
		if (Comment) return { CommentId: Comment.Id, CommunityId: Row.Post.CommunityId, TargetUserId: Comment.AuthorId, Snapshot: { Body: Comment.Body } };
		const Media = await Db.select({ Id: Tables.PostMedia.MediaId }).from(Tables.PostMedia).where(eq(Tables.PostMedia.PostId, Row.Post.Id)).orderBy(Tables.PostMedia.Position);
		return { PostId: Row.Post.Id, CommunityId: Row.Post.CommunityId, TargetUserId: Row.Post.AuthorId, Snapshot: { Title: Row.Post.Title, Body: Row.Post.Body, MediaIds: Media.map((Item) => Item.Id) } };
	}
	if ("MessageId" in Target) {
		const [Row] = await Db.select({ Message: Tables.Messages }).from(Tables.Messages).innerJoin(Tables.ConversationMembers, and(eq(Tables.ConversationMembers.ConversationId, Tables.Messages.ConversationId), eq(Tables.ConversationMembers.UserId, Actor.Id))).where(and(eq(Tables.Messages.Id, Target.MessageId), isNull(Tables.Messages.DeletedAt)));
		if (!Row) throw Missing();
		return { MessageId: Row.Message.Id, CommunityId: null, TargetUserId: Row.Message.SenderId, Snapshot: { Body: Row.Message.Body, MediaIds: Row.Message.MediaId ? [Row.Message.MediaId] : [] } };
	}
	if ("ReviewId" in Target) {
		const [Review] = await Db.select().from(Tables.BusinessReviews).where(and(eq(Tables.BusinessReviews.Id, Target.ReviewId), isNull(Tables.BusinessReviews.RemovedAt)));
		if (!Review) throw Missing();
		return { ReviewId: Review.Id, CommunityId: null, TargetUserId: Review.AuthorId, Snapshot: { Title: "★".repeat(Review.Rating), Body: Review.Body } };
	}
	if ("BusinessId" in Target) {
		const [Business] = await Db.select().from(Tables.Businesses).where(and(eq(Tables.Businesses.Id, Target.BusinessId), isNull(Tables.Businesses.RemovedAt)));
		if (!Business) throw Missing();
		return { BusinessId: Business.Id, CommunityId: null, TargetUserId: Business.OwnerId, Snapshot: { Title: Business.Name, Body: Business.Description } };
	}
	const [Person] = await Db.select({ Id: Tables.user.id, Name: Tables.user.name, Bio: Tables.Profiles.Bio }).from(Tables.user).innerJoin(Tables.Profiles, eq(Tables.Profiles.UserId, Tables.user.id)).where(eq(Tables.user.id, Target.UserId));
	const Shared = await Db.execute<{ id: string }>(sql`select a.community_id as id from memberships a join memberships b on b.community_id = a.community_id where a.user_id = ${Actor.Id} and b.user_id = ${Target.UserId} and a.status = 'active' and b.status = 'active'`);
	const Talked = Shared.rows.length > 0 ? null : await Db.execute(sql`select 1 from conversation_members a join conversation_members b on b.conversation_id = a.conversation_id where a.user_id = ${Actor.Id} and b.user_id = ${Target.UserId} limit 1`);
	if (!Person || (Shared.rows.length === 0 && Talked!.rows.length === 0)) throw Missing();
	if (MessageIds.length > 0) {
		const Said = await Db.select({ Message: Tables.Messages })
			.from(Tables.Messages)
			.innerJoin(Tables.ConversationMembers, and(eq(Tables.ConversationMembers.ConversationId, Tables.Messages.ConversationId), eq(Tables.ConversationMembers.UserId, Actor.Id)))
			.where(and(inArray(Tables.Messages.Id, MessageIds), eq(Tables.Messages.SenderId, Target.UserId), isNull(Tables.Messages.DeletedAt)))
			.orderBy(Tables.Messages.CreatedAt);
		if (Said.length === 0) throw Missing();
		const Lines = Said.map(({ Message }) => `${Message.CreatedAt.toISOString().slice(0, 16).replace("T", " ")} UTC: ${Message.Body || "[photo]"}`);
		return { CommunityId: null, TargetUserId: Person.Id, Snapshot: { Title: Person.Name, Body: Lines.join("\n"), MediaIds: Said.flatMap(({ Message }) => Message.MediaId ?? []) } };
	}
	return { CommunityId: Shared.rows.find((Row) => Row.id === Suggested)?.id ?? null, TargetUserId: Person.Id, Snapshot: { Title: Person.Name, Body: Person.Bio } };
}

export async function CreateReport(Actor: Viewer, Input: z.input<typeof ReportInput>) {
	const Data = ReportInput.parse(Input);
	await RateLimit(`report:${Actor.Id}`, 20, 86_400);
	const Target = await ResolveTarget(Actor, Data.Target, Data.CommunityId, Data.MessageIds);
	if (Target.TargetUserId === Actor.Id) throw new AppError("You cannot report yourself.", "invalid");
	const Fields = { PostId: null, CommentId: null, MessageId: null, ReviewId: null, BusinessId: null, TargetReference: "", ...Target };
	const Reviewers = Target.CommunityId ? await ListReviewers(Target.CommunityId, Target.TargetUserId, [Actor.Id]) : [];
	const [Prior] = Target.TargetUserId ? await Db.select({ Total: count() }).from(Tables.ModerationActions).where(and(eq(Tables.ModerationActions.TargetUserId, Target.TargetUserId), isNull(Tables.ModerationActions.ReversedAt), inArray(Tables.ModerationActions.Kind, ["remove_content", "warn", "restrict", "ban", "suspend"]))) : [];
	const [Reputation] = await Db.select({ Dismissed: sql<number>`count(*) filter (where ${Tables.Reports.Status} = 'dismissed')::int`, Upheld: sql<number>`count(*) filter (where ${Tables.Reports.Status} = 'resolved')::int` }).from(Tables.Reports).where(eq(Tables.Reports.ReporterId, Actor.Id));
	const Triage = Math.max(1, Math.min(100, Severity[Data.Reason] + Math.min(30, (Prior?.Total ?? 0) * 10) + Math.max(-20, Math.min(10, Reputation!.Upheld * 3 - Reputation!.Dismissed * 5))));
	const Outcome = await Db.transaction(async (Connection) => {
		await Connection.execute(sql`select pg_advisory_xact_lock(hashtext(${`report:${Actor.Id}`}))`);
		const [Existing] = await Connection.select().from(Tables.Reports).where(and(SameTarget(Fields), eq(Tables.Reports.ReporterId, Actor.Id), inArray(Tables.Reports.Status, ["open", "escalated"])));
		if (Existing) {
			const Details = Data.Details && !Existing.Details.includes(Data.Details) ? [Existing.Details, Data.Details].filter(Boolean).join("\n\n").slice(0, 3000) : Existing.Details;
			await Connection.update(Tables.Reports).set({ Reason: Data.Reason, Details, Triage: Math.max(Triage, Existing.Triage), ...(Data.MessageIds.length > 0 ? { Snapshot: Target.Snapshot } : {}) }).where(eq(Tables.Reports.Id, Existing.Id));
			return { Id: Existing.Id, IsNew: false };
		}
		const [Created] = await Connection.insert(Tables.Reports).values({ ...Fields, ReporterId: Actor.Id, Reason: Data.Reason, Details: Data.Details, Triage, Status: Target.CommunityId && Reviewers.length === 0 ? "escalated" : "open" }).returning({ Id: Tables.Reports.Id });
		return { Id: Created!.Id, IsNew: true };
	});
	if (Outcome.IsNew) {
		if (Target.CommunityId && Reviewers.length > 0) await NotifyReviewers(Target.CommunityId, Reviewers, Triage >= 50);
		else await NotifyPlatform(Target.TargetUserId);
	}
	return { Id: Outcome.Id, IsNew: Outcome.IsNew };
}

type Filter = "open" | "decided";

async function LoadReviews(ReviewIds: string[], CurrentReportIds: string[]) {
	if (ReviewIds.length === 0) return [];
	const { BusinessReviews, Businesses, Reports } = Tables;
	const Rows = await Db.select({ Id: BusinessReviews.Id, Rating: BusinessReviews.Rating, Body: BusinessReviews.Body, Reply: BusinessReviews.Reply, CreatedAt: BusinessReviews.CreatedAt, AuthorId: BusinessReviews.AuthorId, AuthorSince: Tables.user.createdAt, Business: { Name: Businesses.Name, Slug: Businesses.Slug, Category: Businesses.Category, RatingSum: Businesses.RatingSum, RatingCount: Businesses.RatingCount, OwnerId: Businesses.OwnerId } })
		.from(BusinessReviews).innerJoin(Businesses, eq(Businesses.Id, BusinessReviews.BusinessId)).innerJoin(Tables.user, eq(Tables.user.id, BusinessReviews.AuthorId)).where(inArray(BusinessReviews.Id, ReviewIds));
	const AuthorIds = [...new Set(Rows.map((Row) => Row.AuthorId)), ""];
	const [Photos, Owners, Earlier, Totals, Others] = await Promise.all([
		Db.select().from(Tables.ReviewMedia).where(inArray(Tables.ReviewMedia.ReviewId, ReviewIds)),
		Db.select({ Id: Tables.user.id, Name: Tables.user.name }).from(Tables.user).where(inArray(Tables.user.id, [...Rows.flatMap((Row) => Row.Business.OwnerId ?? []), ""])),
		Db.select({ Id: Reports.Id, ReviewId: Reports.ReviewId, Reason: Reports.Reason, Status: Reports.Status, Note: Reports.ResolutionNote, CreatedAt: Reports.CreatedAt }).from(Reports).where(and(inArray(Reports.ReviewId, ReviewIds), notInArray(Reports.Id, CurrentReportIds))).orderBy(desc(Reports.CreatedAt)).limit(100),
		Db.select({ AuthorId: BusinessReviews.AuthorId, Total: count(), Average: sql<number>`avg(${BusinessReviews.Rating})::float8`, Removed: sql<number>`(count(*) filter (where ${BusinessReviews.RemovedAt} is not null))::int` }).from(BusinessReviews).where(inArray(BusinessReviews.AuthorId, AuthorIds)).groupBy(BusinessReviews.AuthorId),
		Db.select({ Id: BusinessReviews.Id, AuthorId: BusinessReviews.AuthorId, Rating: BusinessReviews.Rating, Body: sql<string>`left(${BusinessReviews.Body}, 200)`, IsRemoved: sql<boolean>`${BusinessReviews.RemovedAt} is not null`, CreatedAt: BusinessReviews.CreatedAt, Name: Businesses.Name, Slug: Businesses.Slug }).from(BusinessReviews).innerJoin(Businesses, eq(Businesses.Id, BusinessReviews.BusinessId)).where(inArray(BusinessReviews.AuthorId, AuthorIds)).orderBy(desc(BusinessReviews.CreatedAt)).limit(200),
	]);
	return Rows.map(({ AuthorId, AuthorSince, Business: { OwnerId, ...Business }, ...Row }) => ({
		...Row,
		Business: { ...Business, Owner: Owners.find((Person) => Person.Id === OwnerId) ?? null },
		MediaIds: Photos.filter((Photo) => Photo.ReviewId === Row.Id).map((Photo) => Photo.MediaId),
		EarlierReports: Earlier.filter((Report) => Report.ReviewId === Row.Id).slice(0, 5),
		Author: { Since: AuthorSince, Total: Totals.find((Item) => Item.AuthorId === AuthorId)?.Total ?? 0, Average: Totals.find((Item) => Item.AuthorId === AuthorId)?.Average ?? 0, Removed: Totals.find((Item) => Item.AuthorId === AuthorId)?.Removed ?? 0, Others: Others.filter((Item) => Item.AuthorId === AuthorId && Item.Id !== Row.Id).slice(0, 5) },
	}));
}

async function LoadCases(Where: SQL, Options: { Filter: Filter; Page: number; Viewer: Viewer; IsPlatform: boolean }) {
	const Size = 20;
	const IsOpen = Options.Filter === "open";
	const Groups = await Db.execute<{ ids: string[]; score: number; reporters: number }>(sql`
		select array_agg(${Tables.Reports.Id} order by ${Tables.Reports.CreatedAt} desc) as ids, least(100, max(${Tables.Reports.Triage}) + 12 * (count(*) - 1))::int as score, count(*)::int as reporters
		from ${Tables.Reports} where ${Where}
		group by ${Tables.Reports.CommunityId}, ${TargetKey}${IsOpen ? sql`` : sql`, ${Tables.Reports.ResolvedAt}`}
		order by ${IsOpen ? sql`2 desc, min(${Tables.Reports.CreatedAt})` : sql`max(${Tables.Reports.ResolvedAt}) desc nulls last`}, 1 limit ${Size + 1} offset ${Options.Page * Size}`);
	const Visible = Groups.rows.slice(0, Size);
	const Ids = Visible.flatMap((Row) => Row.ids.slice(0, 50));
	if (Ids.length === 0) return { Cases: [], HasMore: false };
	const Rows = await Db.select({ Report: Tables.Reports, Community: { Id: Tables.Communities.Id, Name: Tables.Communities.Name, Slug: Tables.Communities.Slug }, Post: { Title: Tables.Posts.Title, Body: Tables.Posts.Body, RemovedAt: Tables.Posts.RemovedAt, DeletedAt: Tables.Posts.DeletedAt }, Comment: { PostId: Tables.Comments.PostId, Body: Tables.Comments.Body, RemovedAt: Tables.Comments.RemovedAt, DeletedAt: Tables.Comments.DeletedAt }, Business: { Slug: Tables.Businesses.Slug, Name: Tables.Businesses.Name, OwnerId: Tables.Businesses.OwnerId, RemovedAt: Tables.Businesses.RemovedAt }, Review: { RemovedAt: Tables.BusinessReviews.RemovedAt } })
		.from(Tables.Reports)
		.leftJoin(Tables.Communities, eq(Tables.Communities.Id, Tables.Reports.CommunityId))
		.leftJoin(Tables.Posts, eq(Tables.Posts.Id, Tables.Reports.PostId))
		.leftJoin(Tables.Comments, eq(Tables.Comments.Id, Tables.Reports.CommentId))
		.leftJoin(Tables.BusinessReviews, eq(Tables.BusinessReviews.Id, Tables.Reports.ReviewId))
		.leftJoin(Tables.Businesses, sql`${Tables.Businesses.Id} = coalesce(${Tables.Reports.BusinessId}, ${Tables.BusinessReviews.BusinessId})`)
		.where(inArray(Tables.Reports.Id, Ids));
	const TargetIds = [...new Set(Rows.flatMap((Row) => Row.Report.TargetUserId ?? []))];
	const Accounts = [...new Set(Rows.map((Row) => Row.Report.TargetAccount || "none"))];
	const ReporterIds = [...new Set(Rows.flatMap((Row) => Row.Report.ReporterId ?? []))];
	const ReviewIds = Options.IsPlatform ? [...new Set(Rows.flatMap((Row) => Row.Report.ReviewId ?? []))] : [];
	const [Judged, People, Prior, Histories, Seats] = await Promise.all([
		LoadReviews(ReviewIds, Ids),
		Db.select({ Id: Tables.user.id, Name: Tables.user.name, Image: Tables.user.image }).from(Tables.user).where(inArray(Tables.user.id, [...TargetIds, ...ReporterIds, ""])),
		Db.select().from(Tables.ModerationActions).where(and(or(inArray(Tables.ModerationActions.TargetUserId, [...TargetIds, ""]), inArray(Tables.ModerationActions.TargetAccount, Accounts)), ne(Tables.ModerationActions.Kind, "restore_content"))).orderBy(desc(Tables.ModerationActions.CreatedAt)).limit(400),
		Db.select({ Id: Tables.Reports.ReporterId, CommunityId: Tables.Reports.CommunityId, Total: count(), Upheld: sql<number>`count(*) filter (where ${Tables.Reports.Status} = 'resolved')::int`, Dismissed: sql<number>`count(*) filter (where ${Tables.Reports.Status} = 'dismissed')::int` }).from(Tables.Reports).where(inArray(Tables.Reports.ReporterId, [...ReporterIds, ""])).groupBy(Tables.Reports.ReporterId, Tables.Reports.CommunityId),
		Db.select().from(Tables.Memberships).where(inArray(Tables.Memberships.UserId, [...TargetIds, ""])),
	]);
	const Cases = Visible.map((Group) => {
		const Reports = Group.ids.flatMap((Id) => Rows.find((Row) => Row.Report.Id === Id) ?? []);
		const Lead = Reports[0]!;
		const Item = Lead.Report;
		const First = Reports.at(-1)!.Report;
		const Person = People.find((Row) => Row.Id === Item.TargetUserId);
		const Seat = Seats.find((Row) => Row.UserId === Item.TargetUserId && Row.CommunityId === Item.CommunityId);
		const Live = Lead.Post ?? Lead.Comment;
		const Kind = Item.TargetKind ? Item.TargetKind : Item.PostId ? "post" : Item.CommentId ? "comment" : Item.MessageId ? "message" : Item.ReviewId ? "review" : Item.BusinessId ? "business" : "person";
		return {
			Id: Item.Id,
			Kind: Kind as "post" | "comment" | "message" | "review" | "business" | "person",
			Status: Item.Status,
			Score: Group.score,
			Level: Group.score >= 60 ? ("high" as const) : Group.score >= 35 ? ("medium" as const) : ("low" as const),
			OpenedAt: First.CreatedAt,
			Community: Lead.Community,
			Snapshot: { Title: First.Snapshot.Title ?? "", Body: Kind === "person" ? [...new Set(Reports.map((Row) => Row.Report.Snapshot.Body).filter(Boolean))].join("\n\n") : (First.Snapshot.Body ?? ""), MediaIds: Kind === "person" ? [...new Set(Reports.flatMap((Row) => Row.Report.Snapshot.MediaIds ?? []))] : (First.Snapshot.MediaIds ?? []) },
			Business: Kind === "review" && Lead.Business ? { Name: Lead.Business.Name, Href: `/directory/${Lead.Business.Slug}` } : null,
			Review: Judged.find((Row) => Row.Id === Item.ReviewId) ?? null,
			IsAccountDeleted: Item.TargetLeftAt !== null,
			IsChanged: Boolean(Live && !Item.TargetLeftAt && First.Snapshot.Body !== undefined && Live.Body !== First.Snapshot.Body),
			IsRemoved: Boolean(Live?.RemovedAt ?? (Kind === "review" ? Lead.Review?.RemovedAt : Lead.Business?.RemovedAt)),
			IsDeleted: Boolean(Live?.DeletedAt) || (Item.TargetReference !== "" && !Lead.Post && !Lead.Comment && !Item.MessageId && !Item.ReviewId && !Item.BusinessId),
			Href: Item.TargetLeftAt ? null : Item.PostId ? `/p/${Item.PostId}` : Lead.Comment ? `/p/${Lead.Comment.PostId}#comment-${Item.CommentId}` : Lead.Business ? `/directory/${Lead.Business.Slug}${Kind === "review" ? "#reviews" : ""}` : Kind === "person" && Item.TargetUserId ? `/u/${Item.TargetUserId}` : null,
			Person: Person ? { Id: Person.Id, Name: Person.Name, Image: Person.Image, Role: Seat?.Role ?? null, MemberSince: Seat?.CreatedAt ?? null, Status: Seat?.Status ?? null } : null,
			Reports: Reports.map(({ Report }) => {
				const Mine = Histories.filter((Row) => Row.Id === Report.ReporterId && (Options.IsPlatform || Row.CommunityId === Item.CommunityId));
				return { Id: Report.Id, IsAutomatic: Report.IsAutomatic, IsOwner: Report.ReporterId !== null && Lead.Business?.OwnerId === Report.ReporterId, Reason: Report.Reason, Details: Report.Details, CreatedAt: Report.CreatedAt, ReporterName: Options.IsPlatform ? (People.find((Row) => Row.Id === Report.ReporterId)?.Name ?? null) : null, Earlier: Report.ReporterId ? Mine.reduce((Sum, Row) => Sum + Row.Total, 0) - 1 : 0, Upheld: Mine.reduce((Sum, Row) => Sum + Row.Upheld, 0), Dismissed: Mine.reduce((Sum, Row) => Sum + Row.Dismissed, 0) };
			}),
			Prior: Prior.filter((Row) => (Item.TargetLeftAt ? Row.TargetAccount === Item.TargetAccount : Row.TargetUserId === Item.TargetUserId) && (Options.IsPlatform || Row.CommunityId === Item.CommunityId)).slice(0, 8).map((Row) => ({ Id: Row.Id, Kind: Row.Kind, Reason: Row.Reason, CreatedAt: Row.CreatedAt, ExpiresAt: Row.ExpiresAt, IsReversed: Row.ReversedAt !== null })),
			Note: Item.ResolutionNote,
			ResolvedAt: Item.ResolvedAt,
			IsOwnReport: Reports.some((Row) => Row.Report.ReporterId === Options.Viewer.Id),
		};
	});
	return { Cases, HasMore: Groups.rows.length > Size };
}

export type ModerationCase = Awaited<ReturnType<typeof LoadCases>>["Cases"][number];

function VisibleReports(ActorId: string, ActorRole: Role, CommunityId: string) {
	return and(eq(Tables.Reports.CommunityId, CommunityId), sql`${Tables.Reports.TargetUserId} is distinct from ${ActorId}`, sql`not exists (select 1 from memberships m where m.community_id = ${CommunityId} and m.user_id = ${Tables.Reports.TargetUserId} and m.status = 'active' and m.role <> 'member' and ${RoleRank} >= ${Ranks[ActorRole]})`)!;
}

export async function ListReports(Actor: Viewer, CommunityId: string, Options: { Filter?: Filter; Page?: number } = {}) {
	const { Membership } = await RequireMember(Actor, CommunityId, "moderator");
	const Filter = Options.Filter ?? "open";
	return LoadCases(and(VisibleReports(Actor.Id, Membership.Role, CommunityId), Filter === "open" ? eq(Tables.Reports.Status, "open") : inArray(Tables.Reports.Status, ["resolved", "dismissed", "escalated"]))!, { Filter, Page: Math.max(0, Options.Page ?? 0), Viewer: Actor, IsPlatform: false });
}

export async function CountOpenReports(Actor: Viewer, CommunityId: string) {
	const { Membership } = await RequireMember(Actor, CommunityId, "moderator");
	const [Row] = await Db.select({ Total: sql<number>`count(distinct ${TargetKey})::int`, Oldest: sql<string | null>`min(${Tables.Reports.CreatedAt})` }).from(Tables.Reports).where(and(VisibleReports(Actor.Id, Membership.Role, CommunityId), eq(Tables.Reports.Status, "open")));
	return { Total: Row!.Total, OldestAt: Row!.Oldest ? new Date(Row!.Oldest) : null };
}

export async function ListEscalations(Actor: Viewer, Options: { Filter?: Filter; Page?: number } = {}) {
	RequirePlatform(Actor, "moderator");
	const Filter = Options.Filter ?? "open";
	const Reach = sql`(${Tables.Reports.Status} = 'escalated' or (${Tables.Reports.Status} = 'open' and (${Tables.Reports.CommunityId} is null or ${Tables.Reports.CreatedAt} < now() - interval '14 days')))`;
	const Decided = sql`${Tables.Reports.Status} in ('resolved', 'dismissed') and (${Tables.Reports.CommunityId} is null or exists (select 1 from audit_logs a where a.action = 'platform.report_decided' and a.target_id = ${Tables.Reports.Id}::text))`;
	return LoadCases(and(sql`${Tables.Reports.TargetUserId} is distinct from ${Actor.Id}`, Filter === "open" ? Reach : Decided)!, { Filter, Page: Math.max(0, Options.Page ?? 0), Viewer: Actor, IsPlatform: true });
}

async function RequireBudget(Connection: Transaction, Actor: Viewer, CommunityId: string, ActorRole: Role, IsBan: boolean) {
	await Connection.execute(sql`select pg_advisory_xact_lock(hashtext(${`moderate:${Actor.Id}`}))`);
	const [Used] = await Connection.select({ All: count(), Bans: sql<number>`count(*) filter (where ${Tables.ModerationActions.Kind} in ('ban', 'remove_member'))::int` }).from(Tables.ModerationActions).where(and(eq(Tables.ModerationActions.CommunityId, CommunityId), eq(Tables.ModerationActions.ModeratorId, Actor.Id), sql`${Tables.ModerationActions.CreatedAt} > now() - interval '24 hours'`));
	const Limit = ActorRole === "moderator" ? { All: 40, Bans: 3 } : { All: 200, Bans: 20 };
	if (Used!.All >= Limit.All || (IsBan && Used!.Bans >= Limit.Bans)) throw new AppError("You have reached today's limit for this kind of decision. Ask another administrator, or escalate to Neighborly.", "rate_limited");
}

async function RequireOutranks(Connection: Executor, Actor: Viewer, CommunityId: string, ActorRole: Role, UserId: string | null) {
	if (UserId === Actor.Id) throw new AppError("You cannot moderate yourself. Ask another administrator.", "forbidden");
	if (!UserId) return null;
	const [Seat] = await Connection.select().from(Tables.Memberships).where(and(eq(Tables.Memberships.CommunityId, CommunityId), eq(Tables.Memberships.UserId, UserId)));
	if (Seat?.Status === "active" && Seat.Role !== "member" && HasRole(Seat.Role, ActorRole)) throw new AppError("You cannot act on someone with the same or a higher role.", "forbidden");
	return Seat ?? null;
}

type Subject = Pick<Report, "PostId" | "CommentId" | "MessageId" | "ReviewId" | "BusinessId">;

async function SetRemoved(Connection: Transaction, Item: Partial<Subject>, RemovedAt: Date | null) {
	if (Item.PostId) {
		const [Post] = await Connection.update(Tables.Posts).set({ RemovedAt }).where(eq(Tables.Posts.Id, Item.PostId)).returning();
		if (Post?.EventId) {
			const [Event] = await Connection.select().from(Tables.Events).where(eq(Tables.Events.Id, Post.EventId));
			const Affected = await Connection.update(Tables.Events).set({ RemovedAt }).where(Event?.SeriesId ? eq(Tables.Events.SeriesId, Event.SeriesId) : eq(Tables.Events.Id, Post.EventId)).returning({ Id: Tables.Events.Id, EndsAt: Tables.Events.EndsAt });
			const Upcoming = Affected.filter((Item) => Item.EndsAt > new Date()).map((Item) => Item.Id);
			if (RemovedAt && Event && !Event.CancelledAt && Upcoming.length > 0) {
				const Guests = await Connection.select({ Id: Tables.EventAttendees.UserId }).from(Tables.EventAttendees).where(and(inArray(Tables.EventAttendees.EventId, Upcoming), inArray(Tables.EventAttendees.Status, ["going", "maybe", "waitlist"])));
				await Notify(Guests.map((Guest) => Guest.Id).filter((Id) => Id !== Event.OrganizerId), { Kind: "event", Template: "{title} was taken down by the community team and is no longer planned here.", Params: { title: Event.Title }, Href: "/events", CommunityId: Event.CommunityId }, Connection);
			}
		}
		if (Post?.ListingId) await Connection.update(Tables.Listings).set({ RemovedAt }).where(eq(Tables.Listings.Id, Post.ListingId));
		if (Post?.HelpRequestId) await Connection.update(Tables.HelpRequests).set({ RemovedAt }).where(eq(Tables.HelpRequests.Id, Post.HelpRequestId));
		if (Post?.IssueId) await Connection.update(Tables.Issues).set({ RemovedAt }).where(eq(Tables.Issues.Id, Post.IssueId));
	}
	if (Item.CommentId) {
		const [Comment] = await Connection.update(Tables.Comments).set({ RemovedAt }).where(eq(Tables.Comments.Id, Item.CommentId)).returning();
		if (Comment) await RecountComments(Connection, Comment.PostId);
	}
	if (Item.MessageId) await Connection.update(Tables.Messages).set({ DeletedAt: RemovedAt }).where(eq(Tables.Messages.Id, Item.MessageId));
	if (Item.BusinessId) await Connection.update(Tables.Businesses).set({ RemovedAt }).where(eq(Tables.Businesses.Id, Item.BusinessId));
	if (Item.ReviewId) {
		const [Review] = await Connection.update(Tables.BusinessReviews).set({ RemovedAt }).where(eq(Tables.BusinessReviews.Id, Item.ReviewId)).returning();
		if (Review) await Connection.execute(sql`update businesses b set rating_sum = s.total, rating_count = s.n from (select coalesce(sum(rating), 0)::int as total, count(*)::int as n from business_reviews where business_id = ${Review.BusinessId} and removed_at is null) s where b.id = ${Review.BusinessId}`);
	}
}

const Statements: Record<"remove_content" | "restore_content" | SanctionKind, { Community: string; Platform: string }> = {
	remove_content: { Community: "Something you posted in {community} was removed. Reason: {reason}", Platform: "Something you posted was removed by the Neighborly team. Reason: {reason}" },
	restore_content: { Community: "Something you posted in {community} is visible again. Note: {reason}", Platform: "Something you posted is visible again. Note: {reason}" },
	warn: { Community: "You received a warning in {community}. Reason: {reason}", Platform: "You received a warning from the Neighborly team. Reason: {reason}" },
	restrict: { Community: "You cannot post in {community} for now. Reason: {reason}", Platform: "You cannot post in {community} for now. Reason: {reason}" },
	ban: { Community: "You were banned from {community}. Reason: {reason}", Platform: "You were banned from {community}. Reason: {reason}" },
	remove_member: { Community: "You were removed from {community}. Reason: {reason}", Platform: "You were removed from {community}. Reason: {reason}" },
	suspend: { Community: "Your account is suspended. Reason: {reason}", Platform: "Your account is suspended. Reason: {reason}" },
};

type Scope = { CommunityId: string | null; TargetUserId: string | null; ReportId?: string; IsPlatform: boolean } & Partial<Subject>;

async function Record(Connection: Transaction, Actor: Viewer, Scope: Scope, Kind: Action["Kind"], Reason: string, ExpiresAt: Date | null, Data: Record<string, unknown> = {}) {
	const [Row] = await Connection.insert(Tables.ModerationActions).values({ CommunityId: Scope.CommunityId, ModeratorId: Actor.Id, TargetUserId: Scope.TargetUserId, ReportId: Scope.ReportId, PostId: Scope.PostId, CommentId: Scope.CommentId, Kind, Reason, ExpiresAt }).returning();
	await Audit(Actor.Id, `${Scope.IsPlatform ? "platform" : "moderation"}.${Kind}`, { CommunityId: Scope.CommunityId, TargetType: "action", TargetId: Row!.Id, Data: { UserId: Scope.TargetUserId, Reason, ...Data } }, Connection);
	return Row!;
}

async function Tell(Connection: Transaction, Scope: Scope, Kind: keyof typeof Statements, Reason: string) {
	if (!Scope.TargetUserId) return;
	const [Community] = Scope.CommunityId ? await Connection.select({ Name: Tables.Communities.Name }).from(Tables.Communities).where(eq(Tables.Communities.Id, Scope.CommunityId)) : [];
	const Text = Statements[Kind];
	await Notify([Scope.TargetUserId], { Kind: "moderation", CommunityId: Scope.CommunityId ?? undefined, Template: Community && !(Scope.IsPlatform && Kind !== "restrict") ? Text.Community : Text.Platform, Params: { community: Community?.Name ?? "", reason: Reason.slice(0, 300) }, Href: "/settings/appeals", Priority: "important" }, Connection);
}

async function RemoveSubject(Connection: Transaction, Actor: Viewer, Scope: Scope, Reason: string) {
	await SetRemoved(Connection, Scope, new Date());
	await Record(Connection, Actor, Scope, "remove_content", Reason, null);
	await Tell(Connection, Scope, "remove_content", Reason);
}

async function Sanction(Connection: Transaction, Actor: Viewer, Scope: Scope, Kind: SanctionKind, Reason: string, Length?: number) {
	const UserId = Scope.TargetUserId;
	if (!UserId) throw new AppError("This account no longer exists.", "conflict");
	if ((Kind === "restrict" || Kind === "suspend") && !Length) throw new AppError("Choose how long this should last.", "invalid", "Days");
	const ExpiresAt = Length && (Kind === "restrict" || Kind === "suspend") ? new Date(Date.now() + Length * 86_400_000) : null;
	if (Kind === "suspend") await Connection.update(Tables.Profiles).set({ SuspendedUntil: ExpiresAt, SuspendedReason: Reason }).where(eq(Tables.Profiles.UserId, UserId));
	else if (!Scope.CommunityId && Kind !== "warn") throw new AppError("This report does not belong to a community. Choose another action.");
	const Data: Record<string, unknown> = {};
	if (Scope.CommunityId && Kind !== "suspend" && Kind !== "warn") {
		const Where = and(eq(Tables.Memberships.CommunityId, Scope.CommunityId), eq(Tables.Memberships.UserId, UserId));
		const [Seat] = await Connection.select().from(Tables.Memberships).where(Where).for("update");
		Data.Was = Seat?.Status ?? "none";
		if (Kind === "restrict") await Connection.update(Tables.Memberships).set({ RestrictedUntil: ExpiresAt }).where(Where);
		if (Kind === "ban") {
			if (Seat?.Status === "banned") throw new AppError("This person is already banned.", "conflict");
			await Connection.insert(Tables.Memberships).values({ CommunityId: Scope.CommunityId, UserId, Status: "banned" }).onConflictDoUpdate({ target: [Tables.Memberships.CommunityId, Tables.Memberships.UserId], set: { Status: "banned", Role: "member", RequestNote: "" } });
			if (Seat?.Status === "active") await TellOfMissingOrganizer(Connection, Scope.CommunityId, UserId);
		}
		if (Kind === "remove_member") {
			if (Seat?.Status !== "active") throw new AppError("This person is not a member anymore.", "conflict");
			const [Person] = await Connection.select({ Id: Tables.user.id, Name: Tables.user.name }).from(Tables.user).where(eq(Tables.user.id, UserId));
			await EndActivity(Connection, Scope.CommunityId, Person!);
			await EndSeat(Connection, Scope.CommunityId, UserId, "removed");
		}
		if (Kind === "ban" || Kind === "remove_member") await RevokeInvitationsOf(Connection, Scope.CommunityId, UserId);
	}
	await Record(Connection, Actor, Scope, Kind, Reason, ExpiresAt, Data);
	await Tell(Connection, Scope, Kind, Reason);
	if (Kind === "ban" && Scope.CommunityId) {
		const Owners = await Connection.select({ Id: Tables.Memberships.UserId, Slug: Tables.Communities.Slug, Name: Tables.Communities.Name, Person: Tables.user.name }).from(Tables.Memberships).innerJoin(Tables.Communities, eq(Tables.Communities.Id, Tables.Memberships.CommunityId)).innerJoin(Tables.user, eq(Tables.user.id, UserId)).where(and(eq(Tables.Memberships.CommunityId, Scope.CommunityId), eq(Tables.Memberships.Role, "owner"), eq(Tables.Memberships.Status, "active")));
		if (Owners.length > 0) await Notify(Owners.map((Row) => Row.Id).filter((Id) => Id !== Actor.Id), { Kind: "moderation", CommunityId: Scope.CommunityId, Template: "{moderator} banned {person} from {community}. Reason: {reason}", Params: { moderator: Actor.Name, person: Owners[0]!.Person, community: Owners[0]!.Name, reason: Reason.slice(0, 300) }, Href: `/c/${Owners[0]!.Slug}/manage/audit` }, Connection);
	}
}

export async function SettleAppeals(Connection: Transaction, ActionIds: string[]) {
	if (ActionIds.length > 0) await Connection.update(Tables.Appeals).set({ Status: "overturned", Decision: "The decision was reversed before the appeal was answered.", DecidedAt: new Date() }).where(and(inArray(Tables.Appeals.ActionId, ActionIds), eq(Tables.Appeals.Status, "open")));
}

export async function ReverseAction(Connection: Transaction, Row: Action) {
	const [Marked] = await Connection.update(Tables.ModerationActions).set({ ReversedAt: new Date() }).where(and(eq(Tables.ModerationActions.Id, Row.Id), isNull(Tables.ModerationActions.ReversedAt))).returning();
	if (!Marked) return;
	await SettleAppeals(Connection, [Row.Id]);
	const Where = and(eq(Tables.Memberships.CommunityId, Row.CommunityId ?? "00000000-0000-0000-0000-000000000000"), eq(Tables.Memberships.UserId, Row.TargetUserId ?? ""));
	const [Source] = Row.ReportId ? await Connection.select().from(Tables.Reports).where(eq(Tables.Reports.Id, Row.ReportId)) : [];
	const Standing = (Kind: Action["Kind"]) => Connection.select().from(Tables.ModerationActions).where(and(eq(Tables.ModerationActions.Kind, Kind), eq(Tables.ModerationActions.TargetUserId, Row.TargetUserId ?? ""), Row.CommunityId ? eq(Tables.ModerationActions.CommunityId, Row.CommunityId) : undefined, isNull(Tables.ModerationActions.ReversedAt), gt(Tables.ModerationActions.ExpiresAt, new Date()))).orderBy(desc(Tables.ModerationActions.ExpiresAt)).limit(1);
	if (Row.Kind === "remove_content") await SetRemoved(Connection, Row.PostId || Row.CommentId ? { PostId: Row.PostId, CommentId: Row.CommentId } : { MessageId: Source?.MessageId, ReviewId: Source?.ReviewId, BusinessId: Source?.BusinessId }, null);
	if (Row.Kind === "restrict") await Connection.update(Tables.Memberships).set({ RestrictedUntil: (await Standing("restrict"))[0]?.ExpiresAt ?? null }).where(Where);
	if (Row.Kind === "suspend") {
		const [Other] = await Standing("suspend");
		await Connection.update(Tables.Profiles).set({ SuspendedUntil: Other?.ExpiresAt ?? null, SuspendedReason: Other?.Reason ?? null }).where(eq(Tables.Profiles.UserId, Row.TargetUserId!));
	}
	if ((Row.Kind === "ban" || Row.Kind === "remove_member") && Row.CommunityId && Row.TargetUserId) {
		const [Entry] = await Connection.select({ Data: Tables.AuditLogs.Data }).from(Tables.AuditLogs).where(and(eq(Tables.AuditLogs.TargetType, "action"), eq(Tables.AuditLogs.TargetId, Row.Id))).limit(1);
		if (Row.Kind === "ban" && Entry?.Data.Was !== "active") await Connection.delete(Tables.Memberships).where(and(Where, eq(Tables.Memberships.Status, "banned")));
		else await Reinstate(Connection, Row.CommunityId, Row.TargetUserId, Row.Kind === "ban" ? "banned" : "pending");
	}
}

export async function IsPlatformAction(Row: Action) {
	if (!Row.CommunityId) return true;
	const [Entry] = await Db.select({ Id: Tables.AuditLogs.Id }).from(Tables.AuditLogs).where(and(eq(Tables.AuditLogs.TargetType, "action"), eq(Tables.AuditLogs.TargetId, Row.Id), eq(Tables.AuditLogs.Action, `platform.${Row.Kind}`))).limit(1);
	return Boolean(Entry);
}

async function RestoreSubject(Connection: Transaction, Actor: Viewer, Scope: Scope, Reason: string) {
	const Same = Scope.PostId ? eq(Tables.ModerationActions.PostId, Scope.PostId) : Scope.CommentId ? eq(Tables.ModerationActions.CommentId, Scope.CommentId) : eq(Tables.ModerationActions.ReportId, Scope.ReportId!);
	const Removals = await Connection.select().from(Tables.ModerationActions).where(and(Same, eq(Tables.ModerationActions.Kind, "remove_content"), isNull(Tables.ModerationActions.ReversedAt)));
	if (!Scope.IsPlatform) for (const Row of Removals) if (await IsPlatformAction(Row)) throw new AppError("The Neighborly team removed this, so only they can restore it.", "forbidden");
	for (const Row of Removals) await ReverseAction(Connection, Row);
	await SetRemoved(Connection, Scope, null);
	await Record(Connection, Actor, Scope, "restore_content", Reason, null);
	await Tell(Connection, Scope, "restore_content", Reason);
}

async function LoadOpenCase(Connection: Transaction, Lead: Report, Statuses: Report["Status"][]) {
	return Connection.select().from(Tables.Reports).where(and(SameTarget(Lead), inArray(Tables.Reports.Status, Statuses))).for("update");
}

async function CloseCase(Connection: Transaction, Actor: Viewer, Items: Report[], Status: "resolved" | "dismissed", Note: string, IsConfirmed = false) {
	await Connection.update(Tables.Reports).set({ Status, ResolvedBy: Actor.Id, ResolvedAt: new Date(), ResolutionNote: Note }).where(inArray(Tables.Reports.Id, Items.map((Item) => Item.Id)));
	const Message: Pick<Notice, "Template"> = IsConfirmed ? { Template: "Thank you for your report. It was reviewed and found right. The account was deleted in the meantime, and we keep the record for 12 months." } : Status === "resolved" ? { Template: "Thank you for your report. It was reviewed and action was taken." } : { Template: "Thank you for your report. It was reviewed, and the content does not break the rules." };
	await Notify(Items.flatMap((Item) => Item.ReporterId ?? []), { Kind: "moderation", ...Message, CommunityId: Items[0]!.CommunityId ?? undefined, Href: "/settings/appeals?view=reports" }, Connection);
}

export async function DecideReport(Actor: Viewer, ReportId: string, Input: z.input<typeof DecisionInput>) {
	const Data = DecisionInput.parse(Input);
	const [Lead] = await Db.select().from(Tables.Reports).where(eq(Tables.Reports.Id, Uuid.parse(ReportId)));
	if (!Lead?.CommunityId) throw new AppError("Not found.", "not_found");
	const CommunityId = Lead.CommunityId;
	const Found = await FindMembership(Actor.Id, CommunityId);
	if (Found?.Membership.Status !== "active" || !HasRole(Found.Membership.Role, "moderator")) throw new AppError("Not found.", "not_found");
	const { Membership } = await RequireWriter(Actor, CommunityId, "moderator");
	if (Data.Action === "suspend" || Data.Action === "return") throw new AppError("You do not have permission to do that.", "forbidden");
	await Db.transaction(async (Connection) => {
		await RequireBudget(Connection, Actor, CommunityId, Membership.Role, Data.Action === "ban");
		await RequireOutranks(Connection, Actor, CommunityId, Membership.Role, Lead.TargetUserId);
		const Items = await LoadOpenCase(Connection, Lead, Data.Action === "restore" ? ["resolved", "open"] : ["open"]);
		if (Items.length === 0) throw new AppError("Someone else has already decided this report.", "conflict");
		if (Items.some((Item) => Item.ReporterId === Actor.Id)) throw new AppError("You reported this yourself, so someone else has to decide.", "forbidden");
		const Scope: Scope = { CommunityId, TargetUserId: Lead.TargetUserId, ReportId: Lead.Id, PostId: Lead.PostId, CommentId: Lead.CommentId, IsPlatform: false };
		if (Data.Action === "escalate") {
			await Connection.update(Tables.Reports).set({ Status: "escalated", ResolutionNote: Data.Reason }).where(inArray(Tables.Reports.Id, Items.map((Item) => Item.Id)));
			await Audit(Actor.Id, "moderation.escalate", { CommunityId, TargetType: "report", TargetId: Lead.Id, Data: { Reason: Data.Reason } }, Connection);
			return;
		}
		if (Data.Action === "confirm") RequireLeft(Lead);
		if (Data.Action === "confirm") await Audit(Actor.Id, "moderation.confirm", { CommunityId, TargetType: "report", TargetId: Lead.Id, Data: { Reason: Data.Reason } }, Connection);
		else if (Data.Action === "dismiss") await Audit(Actor.Id, "moderation.dismiss", { CommunityId, TargetType: "report", TargetId: Lead.Id, Data: { Reason: Data.Reason } }, Connection);
		else if (Data.Action === "restore") await RestoreSubject(Connection, Actor, Scope, Data.Reason);
		else {
			const HasContent = Boolean(Lead.PostId ?? Lead.CommentId);
			if (Data.Action === "remove" && !HasContent) throw new AppError("There is no content to remove in this report.");
			if ((Data.Action === "remove" || Data.AlsoRemove) && HasContent) await RemoveSubject(Connection, Actor, Scope, Data.Reason);
			if (Data.Action !== "remove") await Sanction(Connection, Actor, Scope, Data.Action as SanctionKind, Data.Reason, Data.Days);
		}
		const Open = Items.filter((Item) => Item.Status === "open");
		if (Open.length > 0) await CloseCase(Connection, Actor, Open, Data.Action === "dismiss" || Data.Action === "restore" ? "dismissed" : "resolved", Data.Reason, Data.Action === "confirm");
	});
	if (Data.Action === "escalate") await NotifyPlatform(Lead.TargetUserId);
}

export async function DecideEscalation(Actor: Viewer, ReportId: string, Input: z.input<typeof DecisionInput>) {
	RequirePlatform(Actor, "moderator");
	const Data = DecisionInput.parse(Input);
	const [Lead] = await Db.select().from(Tables.Reports).where(eq(Tables.Reports.Id, Uuid.parse(ReportId)));
	if (!Lead) throw new AppError("Not found.", "not_found");
	if (Data.Action === "escalate") throw new AppError("This report is already with the platform team.", "conflict");
	if (Lead.TargetUserId === Actor.Id) throw new AppError("You cannot moderate yourself. Ask another administrator.", "forbidden");
	if (Data.Action === "suspend" || Data.Action === "ban") await RequirePlatformOutranks(Actor, Lead.TargetUserId);
	await Db.transaction(async (Connection) => {
		const Items = await LoadOpenCase(Connection, Lead, Data.Action === "restore" ? ["resolved", "open", "escalated"] : ["open", "escalated"]);
		if (Items.length === 0) throw new AppError("Someone else has already decided this report.", "conflict");
		if (Items.some((Item) => Item.ReporterId === Actor.Id)) throw new AppError("You reported this yourself, so someone else has to decide.", "forbidden");
		if (Data.Action === "return") {
			if (!Lead.CommunityId || (await ListReviewers(Lead.CommunityId, Lead.TargetUserId, Items.flatMap((Item) => Item.ReporterId ?? []), Connection)).length === 0) throw new AppError("Nobody in this community can review this report.", "conflict");
			await Connection.update(Tables.Reports).set({ Status: "open", ResolutionNote: Data.Reason }).where(inArray(Tables.Reports.Id, Items.map((Item) => Item.Id)));
			await Audit(Actor.Id, "platform.report_returned", { CommunityId: Lead.CommunityId, TargetType: "report", TargetId: Lead.Id, Data: { Reason: Data.Reason } }, Connection);
			return;
		}
		const Scope: Scope = { CommunityId: Lead.CommunityId, TargetUserId: Lead.TargetUserId, ReportId: Lead.Id, PostId: Lead.PostId, CommentId: Lead.CommentId, MessageId: Lead.MessageId, ReviewId: Lead.ReviewId, BusinessId: Lead.BusinessId, IsPlatform: true };
		const HasContent = Boolean(Lead.PostId ?? Lead.CommentId ?? Lead.MessageId ?? Lead.ReviewId ?? Lead.BusinessId);
		if (Data.Action === "restore") await RestoreSubject(Connection, Actor, Scope, Data.Reason);
		else if (Data.Action === "confirm") RequireLeft(Lead);
		else if (Data.Action !== "dismiss") {
			if (Data.Action === "remove" && !HasContent) throw new AppError("There is no content to remove in this report.");
			if ((Data.Action === "remove" || Data.AlsoRemove) && HasContent) await RemoveSubject(Connection, Actor, Scope, Data.Reason);
			if (Data.Action !== "remove") await Sanction(Connection, Actor, Scope, Data.Action as SanctionKind, Data.Reason, Data.Days);
		}
		for (const Item of Items) await Audit(Actor.Id, "platform.report_decided", { CommunityId: Lead.CommunityId, TargetType: "report", TargetId: Item.Id, Data: { Decision: Data.Action, Reason: Data.Reason } }, Connection);
		const Open = Items.filter((Item) => Item.Status !== "resolved");
		if (Open.length > 0) await CloseCase(Connection, Actor, Open, Data.Action === "dismiss" || Data.Action === "restore" ? "dismissed" : "resolved", Data.Reason, Data.Action === "confirm");
	});
}

function RequireLeft(Lead: Report) {
	if (!Lead.TargetLeftAt) throw new AppError("Choose what should happen to the person.", "invalid");
}

async function RequirePlatformOutranks(Actor: Viewer, UserId: string | null) {
	if (!UserId) return;
	const [Person] = await Db.select({ Role: Tables.Profiles.PlatformRole }).from(Tables.Profiles).where(eq(Tables.Profiles.UserId, UserId));
	if (!Person) throw new AppError("Not found.", "not_found");
	if (Person.Role !== "user" && Actor.PlatformRole !== "admin") throw new AppError("You cannot act on someone with the same or a higher role.", "forbidden");
}

export async function ModerateContent(Actor: Viewer, Target: { PostId: string } | { CommentId: string }, Input: { Action: "remove" | "restore"; Reason: string }) {
	const Data = z.object({ Action: z.enum(["remove", "restore"]), Reason: ReasonText }).parse(Input);
	const [Item] = "PostId" in Target
		? await Db.select({ CommunityId: Tables.Posts.CommunityId, AuthorId: Tables.Posts.AuthorId }).from(Tables.Posts).where(eq(Tables.Posts.Id, Uuid.parse(Target.PostId)))
		: await Db.select({ CommunityId: Tables.Posts.CommunityId, AuthorId: Tables.Comments.AuthorId }).from(Tables.Comments).innerJoin(Tables.Posts, eq(Tables.Posts.Id, Tables.Comments.PostId)).where(eq(Tables.Comments.Id, Uuid.parse(Target.CommentId)));
	const Seat = Item && (await FindMembership(Actor.Id, Item.CommunityId));
	if (!Item || Seat?.Membership.Status !== "active") throw new AppError("Not found.", "not_found");
	const { Membership } = await RequireWriter(Actor, Item.CommunityId, "moderator");
	await Db.transaction(async (Connection) => {
		await RequireBudget(Connection, Actor, Item.CommunityId, Membership.Role, false);
		await RequireOutranks(Connection, Actor, Item.CommunityId, Membership.Role, Item.AuthorId);
		const Scope: Scope = { CommunityId: Item.CommunityId, TargetUserId: Item.AuthorId, IsPlatform: false, ...Target };
		if (Data.Action === "restore") {
			await RestoreSubject(Connection, Actor, Scope, Data.Reason);
			return;
		}
		const Items = await Connection.select().from(Tables.Reports).where(and("PostId" in Target ? eq(Tables.Reports.PostId, Target.PostId) : eq(Tables.Reports.CommentId, Target.CommentId), eq(Tables.Reports.Status, "open"))).for("update");
		if (Items.some((Report) => Report.ReporterId === Actor.Id)) throw new AppError("You reported this yourself, so someone else has to decide.", "forbidden");
		await RemoveSubject(Connection, Actor, Scope, Data.Reason);
		if (Items.length > 0) await CloseCase(Connection, Actor, Items, "resolved", Data.Reason);
	});
}

export async function SanctionMember(Actor: Viewer, CommunityId: string, UserId: string, Input: { Kind: "warn" | "restrict" | "ban" | "remove_member"; Reason: string; Days?: number }) {
	const Data = z.object({ Kind: z.enum(["warn", "restrict", "ban", "remove_member"]), Reason: ReasonText, Days: Days.optional() }).parse(Input);
	const { Membership } = await RequireWriter(Actor, CommunityId, Data.Kind === "remove_member" ? "admin" : "moderator");
	await Db.transaction(async (Connection) => {
		await RequireBudget(Connection, Actor, CommunityId, Membership.Role, Data.Kind === "ban" || Data.Kind === "remove_member");
		const Seat = await RequireOutranks(Connection, Actor, CommunityId, Membership.Role, UserId);
		if (!Seat) throw new AppError("This person is not a member anymore.", "not_found");
		await Sanction(Connection, Actor, { CommunityId, TargetUserId: UserId, IsPlatform: false }, Data.Kind, Data.Reason, Data.Days);
	});
}

export async function LiftSanction(Actor: Viewer, CommunityId: string, UserId: string, Kind: "ban" | "restrict") {
	const { Membership, Community } = await RequireWriter(Actor, CommunityId, Kind === "ban" ? "admin" : "moderator");
	await Db.transaction(async (Connection) => {
		const Seat = await RequireOutranks(Connection, Actor, CommunityId, Membership.Role, UserId);
		if (!Seat || (Kind === "ban" ? Seat.Status !== "banned" : !Seat.RestrictedUntil)) throw new AppError("There is nothing to lift. Refresh the page.", "conflict");
		const Active = await Connection.select().from(Tables.ModerationActions).where(and(eq(Tables.ModerationActions.CommunityId, CommunityId), eq(Tables.ModerationActions.TargetUserId, UserId), eq(Tables.ModerationActions.Kind, Kind), isNull(Tables.ModerationActions.ReversedAt)));
		for (const Row of Active) if (await IsPlatformAction(Row)) throw new AppError("The Neighborly team made this decision, so only they can lift it.", "forbidden");
		for (const Row of Active) await ReverseAction(Connection, Row);
		const Where = and(eq(Tables.Memberships.CommunityId, CommunityId), eq(Tables.Memberships.UserId, UserId));
		if (Kind === "restrict") await Connection.update(Tables.Memberships).set({ RestrictedUntil: null }).where(Where);
		else await Connection.delete(Tables.Memberships).where(and(Where, eq(Tables.Memberships.Status, "banned")));
		if (Kind === "ban") await Record(Connection, Actor, { CommunityId, TargetUserId: UserId, IsPlatform: false }, "unban", "", null);
		else await Audit(Actor.Id, "moderation.unrestrict", { CommunityId, TargetType: "user", TargetId: UserId }, Connection);
		await Notify([UserId], Kind === "ban" ? { Kind: "moderation", Template: "Your ban from {community} was lifted.", Params: { community: Community.Name }, Href: `/c/${Community.Slug}` } : { Kind: "moderation", CommunityId, Template: "You can post in {community} again.", Params: { community: Community.Name }, Href: `/c/${Community.Slug}` }, Connection);
	});
}

export async function DismissReports(Actor: Viewer, CommunityId: string, ReportIds: string[], Reason: string) {
	await RequireWriter(Actor, CommunityId, "moderator");
	await RequireEntitlement(CommunityId, "AdvancedModeration");
	const Ids = z.array(Uuid).min(1).max(20).parse(ReportIds);
	const Known = await Db.select({ Id: Tables.Reports.Id }).from(Tables.Reports).where(and(inArray(Tables.Reports.Id, Ids), eq(Tables.Reports.CommunityId, CommunityId)));
	if (Known.length !== Ids.length) throw new AppError("Not found.", "not_found");
	for (const Id of Ids) await DecideReport(Actor, Id, { Action: "dismiss", Reason });
}

export async function GetModeratorActivity(Actor: Viewer, CommunityId: string) {
	await RequireMember(Actor, CommunityId, "admin");
	await RequireEntitlement(CommunityId, "AdvancedModeration");
	const Rows = await Db.execute<{ id: string; name: string; image: string | null; decided: number; dismissed: number; actions: number; bans: number; overturned: number; hours: number | null }>(sql`
		select u.id, u.name, u.image,
			(select count(*)::int from reports r where r.community_id = ${CommunityId} and r.resolved_by = u.id and r.resolved_at > now() - interval '90 days') as decided,
			(select count(*)::int from reports r where r.community_id = ${CommunityId} and r.resolved_by = u.id and r.status = 'dismissed' and r.resolved_at > now() - interval '90 days') as dismissed,
			(select round((percentile_cont(0.5) within group (order by extract(epoch from r.resolved_at - r.created_at)) / 3600)::numeric, 1)::float from reports r where r.community_id = ${CommunityId} and r.resolved_by = u.id and r.resolved_at > now() - interval '90 days') as hours,
			count(a.id)::int as actions, (count(a.id) filter (where a.kind = 'ban'))::int as bans, (count(p.id) filter (where p.status = 'overturned'))::int as overturned
		from memberships m join "user" u on u.id = m.user_id
		left join moderation_actions a on a.moderator_id = u.id and a.community_id = m.community_id and a.created_at > now() - interval '90 days' and a.kind <> 'restore_content'
		left join appeals p on p.action_id = a.id
		where m.community_id = ${CommunityId} and m.status = 'active' and m.role <> 'member' group by u.id order by decided desc, u.name limit 100`);
	return Rows.rows.map((Row) => ({ Id: Row.id, Name: Row.name, Image: Row.image, Decided: Row.decided, Dismissed: Row.dismissed, Actions: Row.actions, Bans: Row.bans, Overturned: Row.overturned, MedianHours: Row.hours }));
}

export async function ListMyReports(Actor: Viewer) {
	const Rows = await Db.select({ Report: Tables.Reports, Community: Tables.Communities.Name }).from(Tables.Reports).leftJoin(Tables.Communities, eq(Tables.Communities.Id, Tables.Reports.CommunityId)).where(eq(Tables.Reports.ReporterId, Actor.Id)).orderBy(desc(Tables.Reports.CreatedAt)).limit(50);
	return Rows.map(({ Report, Community }) => ({ Id: Report.Id, Reason: Report.Reason, Excerpt: (Report.Snapshot.Title || Report.Snapshot.Body || "").slice(0, 120), Community, Status: Report.Status, IsAccountDeleted: Report.TargetLeftAt !== null, CreatedAt: Report.CreatedAt, ResolvedAt: Report.ResolvedAt }));
}
