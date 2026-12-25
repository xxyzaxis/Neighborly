import "server-only";

import { and, count, desc, eq, inArray, like, sql } from "drizzle-orm";

import { DescribeEntry } from "@/features/community/audit";
import { MakeT } from "@/i18n";
import { ToWall } from "@/lib/zoned";

import { Audit } from "../audit";
import { Cached } from "../cached";
import { Db, Tables } from "../db";
import { AppError } from "../errors";
import { FindMembership, HasRole, InAudience, RequireMember } from "../permissions";
import { RequireEntitlement } from "../plans";
import { RateLimit } from "../ratelimit";
import type { Viewer } from "../session";
import { CountAppeals, CountOpenAppeals } from "./appeals";
import { CountMeaningful } from "./metrics";
import { CountOpenReports } from "./moderation";

const Activity = (CommunityId: string) => sql`(
	select p.author_id as uid, p.created_at as at from posts p where p.community_id = ${CommunityId} and p.deleted_at is null and p.removed_at is null and p.publish_at <= now()
	union all select c.author_id, c.created_at from comments c join posts p on p.id = c.post_id where p.community_id = ${CommunityId} and c.deleted_at is null and c.removed_at is null
	union all select r.user_id, r.created_at from reactions r join posts p on p.id = r.post_id where p.community_id = ${CommunityId}
	union all select a.user_id, a.created_at from event_attendees a join events e on e.id = a.event_id where e.community_id = ${CommunityId}
	union all select h.user_id, h.created_at from help_responses h join help_requests q on q.id = h.help_request_id where q.community_id = ${CommunityId}
	union all select v.user_id, v.created_at from poll_votes v join polls o on o.id = v.poll_id where o.community_id = ${CommunityId}
)`;
const Local = (Column: string) => sql.raw(`(${Column} at time zone 'Europe/Bratislava')`);

export type HealthInput = { Members: number; Weekly: number; Questions: number; Answered: number; AnnouncementReach: number | null; Announcements: number; LivelyWeeks: number; AgeWeeks: number; WaitingDays: number | null };
export type HealthKey = "participation" | "answers" | "reach" | "rhythm" | "care";
export type Health = { Score: number | null; Level: "thriving" | "steady" | "quiet" | "struggling" | null; Parts: { Key: HealthKey; Score: number | null }[]; Weakest: HealthKey | null };

export function ComputeHealth(Input: HealthInput): Health {
	const Clamp = (Value: number) => Math.round(Math.max(0, Math.min(100, Value)));
	const Weeks = Math.min(8, Input.AgeWeeks);
	const Parts: Health["Parts"] = [
		{ Key: "participation", Score: Input.Members >= 5 ? Clamp((Input.Weekly / Input.Members / 0.3) * 100) : null },
		{ Key: "answers", Score: Input.Questions >= 3 ? Clamp((Input.Answered / Input.Questions / 0.9) * 100) : null },
		{ Key: "reach", Score: Input.Announcements >= 1 && Input.AnnouncementReach !== null && Input.Members >= 5 ? Clamp((Input.AnnouncementReach / 0.6) * 100) : null },
		{ Key: "rhythm", Score: Weeks >= 3 ? Clamp((Input.LivelyWeeks / Weeks) * 100) : null },
		{ Key: "care", Score: Input.WaitingDays === null ? 100 : Clamp(100 - ((Input.WaitingDays - 1) / 6) * 100) },
	];
	const Weights: Record<HealthKey, number> = { participation: 3, answers: 2, reach: 2, rhythm: 2, care: 1 };
	const Known = Parts.filter((Part): Part is { Key: HealthKey; Score: number } => Part.Score !== null);
	if (Known.length < 3) return { Score: null, Level: null, Parts, Weakest: null };
	const Score = Math.round(Known.reduce((Sum, Part) => Sum + Part.Score * Weights[Part.Key], 0) / Known.reduce((Sum, Part) => Sum + Weights[Part.Key], 0));
	const Lowest = [...Known].sort((First, Second) => First.Score - Second.Score)[0]!;
	const IsBalanced = Lowest.Score >= 50;
	return { Score, Level: Score >= 75 && IsBalanced ? "thriving" : Score >= 50 ? "steady" : Score >= 25 ? "quiet" : "struggling", Parts, Weakest: Lowest.Score < 75 ? Lowest.Key : null };
}

async function MeasureActivity(CommunityId: string, Span: number) {
	const Rows = await Db.execute<Record<"joined_before" | "active" | "active_before" | "posts" | "posts_before" | "questions" | "answered" | "lively" | "weekly" | "reached", number> & { reach: number | null }>(sql`
		with activity as materialized (select a.uid, a.at from ${Activity(CommunityId)} a where a.uid is not null and a.at > now() - interval '60 days'),
		members as materialized (select user_id, community_id, status, entrance, created_at from memberships where community_id = ${CommunityId} and status = 'active'),
		live as materialized (select id, author_id, community_id, category, entrance, is_official, event_id, created_at, publish_at from posts where community_id = ${CommunityId} and deleted_at is null and removed_at is null and publish_at <= now() and (created_at > now() - interval '60 days' or publish_at > now() - interval '90 days')),
		asked as (select p.id, p.author_id, p.created_at from live p where p.category in ('question', 'help') and p.created_at between now() - interval '60 days' and now() - interval '2 days'),
		told as (select p.id, (select count(*) from announcement_reads r join members m on m.user_id = r.user_id where r.post_id = p.id and ${InAudience(sql`m`, sql`p`)})::float / greatest(1, (select count(*) from members m where ${InAudience(sql`m`, sql`p`)} and m.created_at < p.publish_at + interval '7 days')) as reach
			from live p where p.is_official and p.event_id is null and p.publish_at between now() - interval '90 days' and now() - interval '1 day' order by p.publish_at desc limit 5)
		select (select count(*)::int from members where created_at between now() - interval '60 days' and now() - interval '30 days') as joined_before,
			(select count(*)::int from members m where m.user_id in (select uid from activity where at > now() - interval '30 days')) as active,
			(select count(*)::int from members m where m.user_id in (select uid from activity where at <= now() - interval '30 days')) as active_before,
			(select count(*)::float / ${Span} from (select a.uid, floor(extract(epoch from now() - a.at) / 604800) as week from activity a join members m on m.user_id = a.uid where a.at > now() - make_interval(weeks => ${Span}::int) group by 1, 2) x) as weekly,
			(select count(*)::int from live where created_at > now() - interval '30 days') as posts,
			(select count(*)::int from live where created_at between now() - interval '60 days' and now() - interval '30 days') as posts_before,
			(select count(*)::int from asked) as questions,
			(select count(*)::int from asked q where exists (select 1 from comments c where c.post_id = q.id and c.author_id is distinct from q.author_id and c.deleted_at is null and c.removed_at is null and c.created_at < q.created_at + interval '48 hours')) as answered,
			(select avg(reach)::float from told) as reach, (select count(*)::int from told) as reached,
			(select count(*)::int from (select date_trunc('week', at) from activity where at > now() - interval '56 days' group by 1 having min(uid) <> max(uid)) w) as lively`);
	return Rows.rows[0]!;
}

export async function GetOverview(Actor: Viewer, CommunityId: string) {
	const { Community, Membership } = await RequireMember(Actor, CommunityId, "moderator");
	const IsAdmin = HasRole(Membership.Role, "admin");
	const Span = Math.max(1, Math.min(4, Math.ceil((Date.now() - Community.CreatedAt.getTime()) / 604_800_000)));
	const [Numbers, Trend, Reports, Appeals, Requests] = await Promise.all([
		Db.execute<Record<"members" | "joined" | "upcoming" | "pending" | "staff" | "announcements" | "events" | "invited" | "issues" | "late", number> & { greeted: boolean; oldest: string | null; next_id: string | null; next_title: string | null; next_at: string | null }>(sql`
			with members as (select user_id, role, created_at from memberships where community_id = ${CommunityId} and status = 'active'),
			next as (select id, title, starts_at from events where community_id = ${CommunityId} and starts_at > now() and cancelled_at is null and removed_at is null order by starts_at limit 1)
			select (select count(*)::int from members) as members,
				(select count(*)::int from members where created_at > now() - interval '30 days') as joined,
				(select count(*)::int from events where community_id = ${CommunityId} and starts_at between now() and now() + interval '30 days' and cancelled_at is null and removed_at is null) as upcoming,
				(select count(*)::int from memberships where community_id = ${CommunityId} and status = 'pending' and not awaits_email) as pending,
				(select min(created_at) from memberships where community_id = ${CommunityId} and status = 'pending' and not awaits_email) as oldest,
				(select count(*)::int from members where role <> 'member') as staff,
				(select count(*)::int from posts where community_id = ${CommunityId} and is_official and event_id is null and deleted_at is null and removed_at is null and publish_at <= now() and created_at > (select c.created_at from communities c where c.id = ${CommunityId})) as announcements,
				(select count(*)::int from events where community_id = ${CommunityId} and removed_at is null) as events,
				(select coalesce(sum(uses), 0)::int from invitations where community_id = ${CommunityId}) as invited,
				exists (select 1 from members w join comments c on c.author_id = w.user_id join posts p on p.id = c.post_id join memberships n on n.user_id = p.author_id and n.community_id = p.community_id where w.role <> 'member' and n.role = 'member' and n.status = 'active' and p.community_id = ${CommunityId} and p.deleted_at is null and p.removed_at is null and p.publish_at <= now() and c.deleted_at is null and c.removed_at is null) as greeted,
				(select count(*)::int from issues where community_id = ${CommunityId} and status = 'submitted' and removed_at is null) as issues,
				(select count(*)::int from issues where community_id = ${CommunityId} and status not in ('resolved', 'declined') and removed_at is null and due_on < (now() at time zone 'Europe/Bratislava')::date) as late,
				(select id from next) as next_id, (select title from next) as next_title, (select starts_at from next) as next_at`),
		Cached(`overview:${CommunityId}:${IsAdmin ? "admin" : "moderator"}`, () => MeasureActivity(CommunityId, Span)),
		CountOpenReports(Actor, CommunityId),
		CountAppeals(Actor, CommunityId),
		Db.select({ Id: Tables.user.id, Name: Tables.user.name, Image: Tables.user.image, Note: Tables.Memberships.RequestNote, Flat: Tables.Memberships.Flat, Entrance: Tables.Memberships.Entrance, CameWith: sql<string | null>`(select nullif(i.label, '') from invitations i where i.id = ${Tables.Memberships.InvitationId} and i.email is null)`, Former: sql<"removed" | "moved_out" | "declined" | null>`(select f.kind from former_members f where f.community_id = ${Tables.Memberships.CommunityId} and f.user_id = ${Tables.Memberships.UserId})`, CreatedAt: Tables.Memberships.CreatedAt }).from(Tables.Memberships).innerJoin(Tables.user, eq(Tables.user.id, Tables.Memberships.UserId)).where(and(eq(Tables.Memberships.CommunityId, CommunityId), eq(Tables.Memberships.Status, "pending"), eq(Tables.Memberships.AwaitsEmail, false))).orderBy(Tables.Memberships.CreatedAt).limit(4),
	]);
	const Row = Numbers.rows[0]!;
	const Oldest = [Row.oldest ? new Date(Row.oldest) : null, Reports.OldestAt].filter((Value): Value is Date => Value !== null).sort((First, Second) => First.getTime() - Second.getTime())[0];
	const Checklist = [
		{ Key: "description", IsDone: Community.Description.length >= 20 },
		{ Key: "rules", IsDone: Community.Rules.length > 0 },
		{ Key: "welcome", IsDone: Row.greeted },
		{ Key: "invite", IsDone: Row.invited > 0 || Row.members >= 10 },
		{ Key: "neighbors", IsDone: Row.members >= 10 },
		{ Key: "helper", IsDone: Row.staff >= 2 },
		{ Key: "announcement", IsDone: Row.announcements > 0 },
		{ Key: "event", IsDone: Row.events > 0 },
	] as const;
	return {
		Members: { Now: Row.members, Joined: Row.joined, Change: Row.joined - Trend.joined_before },
		Active: { Now: Trend.active, Change: Trend.active - Trend.active_before },
		Posts: { Now: Trend.posts, Change: Trend.posts - Trend.posts_before },
		Events: { Upcoming: Row.upcoming, Next: Row.next_id ? { Id: Row.next_id, Title: Row.next_title!, StartsAt: new Date(Row.next_at!) } : null },
		Pending: { Requests: Row.pending, Reports: Reports.Total, Appeals: Appeals.Mine, AppealsElsewhere: Appeals.Elsewhere, HasOtherAdmins: Appeals.HasOthers, Issues: Row.issues, Late: Row.late },
		Requests,
		Checklist: IsAdmin ? [...Checklist] : [],
		Health: IsAdmin ? ComputeHealth({ Members: Row.members, Weekly: Trend.weekly, Questions: Trend.questions, Answered: Trend.answered, AnnouncementReach: Trend.reach, Announcements: Trend.reached, LivelyWeeks: Trend.lively, AgeWeeks: Math.floor((Date.now() - Community.CreatedAt.getTime()) / 604_800_000), WaitingDays: Oldest ? (Date.now() - Oldest.getTime()) / 86_400_000 : null }) : null,
	};
}

export type Overview = Awaited<ReturnType<typeof GetOverview>>;

export async function GetAnalytics(Actor: Viewer, CommunityId: string, Weeks: 12 | 26 = 12) {
	await RequireMember(Actor, CommunityId, "admin");
	await RequireEntitlement(CommunityId, "Analytics");
	const Span = Weeks === 26 ? 26 : 12;
	const Since = sql`(date_trunc('week', now() at time zone 'Europe/Bratislava') - make_interval(weeks => ${Span - 1}))`;
	const [Series, Categories, Totals, Announcements, Meaningful] = await Promise.all([
		Db.execute<{ week: string; active: number; posts: number; joined: number; members: number }>(sql`
			with weeks as (select generate_series(${Since}, date_trunc('week', now() at time zone 'Europe/Bratislava'), interval '1 week') as week),
			activity as (select a.uid, date_trunc('week', ${Local("a.at")}) as week from ${Activity(CommunityId)} a where a.uid is not null),
			seats as (select date_trunc('week', ${Local("created_at")}) as week from memberships where community_id = ${CommunityId} and status = 'active'),
			written as (select date_trunc('week', ${Local("publish_at")}) as week from posts where community_id = ${CommunityId} and deleted_at is null and removed_at is null and publish_at <= now())
			select to_char(w.week, 'YYYY-MM-DD') as week, (select count(distinct uid)::int from activity a where a.week = w.week) as active, (select count(*)::int from written p where p.week = w.week) as posts,
				(select count(*)::int from seats s where s.week = w.week) as joined, (select count(*)::int from seats s where s.week <= w.week) as members
			from weeks w order by w.week`),
		Db.execute<{ category: string; posts: number; replies: number }>(sql`select p.category, count(*)::int as posts, coalesce(sum(p.comment_count), 0)::int as replies from posts p where p.community_id = ${CommunityId} and p.deleted_at is null and p.removed_at is null and p.publish_at between (${Since} at time zone 'Europe/Bratislava') and now() group by 1 order by 2 desc`),
		Db.execute<{ members: number; writers: number; active: number; asked: number; answered: number; median: number | null; going: number }>(sql`
			with asked as (select p.id, p.author_id, p.created_at, (select min(c.created_at) from comments c where c.post_id = p.id and c.author_id is distinct from p.author_id and c.deleted_at is null and c.removed_at is null) as first
				from posts p where p.community_id = ${CommunityId} and p.category in ('question', 'help') and p.deleted_at is null and p.removed_at is null and p.created_at >= (${Since} at time zone 'Europe/Bratislava'))
			select (select count(*)::int from memberships where community_id = ${CommunityId} and status = 'active') as members,
				(select count(distinct x.uid)::int from ${Activity(CommunityId)} x join memberships m on m.user_id = x.uid and m.community_id = ${CommunityId} and m.status = 'active' where x.at >= (${Since} at time zone 'Europe/Bratislava')) as active,
				(select count(distinct p.author_id)::int from posts p join memberships m on m.user_id = p.author_id and m.community_id = ${CommunityId} and m.status = 'active' where p.community_id = ${CommunityId} and p.deleted_at is null and p.removed_at is null and p.created_at >= (${Since} at time zone 'Europe/Bratislava')) as writers,
				(select count(*)::int from asked) as asked, (select count(first)::int from asked) as answered,
				(select (percentile_cont(0.5) within group (order by extract(epoch from first - created_at)) / 3600)::float from asked where first is not null) as median,
				(select count(*)::int from event_attendees a join events e on e.id = a.event_id where e.community_id = ${CommunityId} and a.status = 'going' and e.cancelled_at is null and e.starts_at between (${Since} at time zone 'Europe/Bratislava') and now()) as going`),
		Db.execute<{ id: string; title: string; at: string; reads: number; confirmed: number; audience: number; priority: string }>(sql`select p.id, p.priority, (select count(*)::int from memberships m where ${InAudience(sql`m`, sql`p`)}) as audience, (select count(*)::int from announcement_reads r join memberships m on m.user_id = r.user_id where r.post_id = p.id and r.acknowledged_at is not null and ${InAudience(sql`m`, sql`p`)}) as confirmed, coalesce(nullif(p.title, ''), left(p.body, 80)) as title, p.publish_at as at, (select count(*)::int from announcement_reads r join memberships m on m.user_id = r.user_id where r.post_id = p.id and ${InAudience(sql`m`, sql`p`)}) as reads from posts p where p.community_id = ${CommunityId} and p.is_official and p.event_id is null and p.deleted_at is null and p.removed_at is null and p.publish_at <= now() order by p.publish_at desc limit 6`),
		CountMeaningful(Span, CommunityId),
	]);
	const Total = Totals.rows[0]!;
	return {
		Weeks: Series.rows.map((Row) => ({ Week: Row.week, Active: Row.active, Posts: Row.posts, Joined: Row.joined, Members: Row.members })),
		Categories: Categories.rows.map((Row) => ({ Category: Row.category, Posts: Row.posts, Replies: Row.replies })),
		Members: Total.members,
		TookPart: Total.active,
		Writers: Total.writers,
		Asked: Total.asked,
		Answered: Total.answered,
		MedianReplyHours: Total.median,
		Attended: Total.going,
		Announcements: Announcements.rows.map((Row) => ({ Id: Row.id, Title: Row.title, PublishAt: new Date(Row.at), Reads: Row.reads, Audience: Row.audience, Confirmed: Row.priority === "normal" ? null : Row.confirmed })),
		Meaningful,
	};
}

export type Analytics = Awaited<ReturnType<typeof GetAnalytics>>;

export async function ListAudit(Actor: Viewer, CommunityId: string, Options: { Area?: string; Page?: number } = {}) {
	await RequireMember(Actor, CommunityId, "admin");
	const Prefix = { members: ["member.", "invitation."], moderation: ["moderation.", "platform.", "appeal."], content: ["announcement.", "post.", "event."], settings: ["community.", "organization.", "facility.", "billing.", "subscription."] }[Options.Area ?? ""];
	const Rows = await Db.select({ Id: Tables.AuditLogs.Id, Action: Tables.AuditLogs.Action, TargetType: Tables.AuditLogs.TargetType, TargetId: Tables.AuditLogs.TargetId, Data: Tables.AuditLogs.Data, CreatedAt: Tables.AuditLogs.CreatedAt, Actor: Tables.user.name, Image: Tables.user.image })
		.from(Tables.AuditLogs)
		.leftJoin(Tables.user, eq(Tables.user.id, Tables.AuditLogs.ActorId))
		.where(and(eq(Tables.AuditLogs.CommunityId, CommunityId), Prefix ? sql`(${sql.join(Prefix.map((Text) => like(Tables.AuditLogs.Action, `${Text}%`)), sql` or `)})` : undefined))
		.orderBy(desc(Tables.AuditLogs.CreatedAt), Tables.AuditLogs.Id)
		.limit(51)
		.offset(Math.max(0, Options.Page ?? 0) * 50);
	const People = await NamePeople(Rows);
	return { HasMore: Rows.length > 50, Rows: Rows.slice(0, 50).map((Row) => ({ Id: Row.Id, Image: Row.Action.startsWith("platform.") ? null : Row.Image, CreatedAt: Row.CreatedAt, ...ReadEntry(Row, People) })) };
}

type LogRow = { Action: string; Actor: string | null; Data: Record<string, unknown> };

async function NamePeople(Rows: Pick<LogRow, "Data">[]) {
	const Ids = [...new Set(Rows.flatMap((Row) => (typeof Row.Data.UserId === "string" ? [Row.Data.UserId] : [])))];
	const People = Ids.length > 0 ? await Db.select({ Id: Tables.user.id, Name: Tables.user.name }).from(Tables.user).where(inArray(Tables.user.id, Ids)) : [];
	return new Map(People.map((Person) => [Person.Id, Person.Name]));
}

function ReadEntry(Row: LogRow, People: Map<string, string>) {
	const Text = (Key: string) => (typeof Row.Data[Key] === "string" ? (Row.Data[Key] as string) : "");
	return { Action: Row.Action, Actor: Row.Action.startsWith("platform.") ? "Neighborly" : Row.Actor, Person: People.get(Text("UserId")) ?? "", Reason: Text("Reason"), Detail: Text("Title") || Text("Label") || Text("Name"), From: Text("From"), To: Text("To"), Fields: Array.isArray(Row.Data.Fields) ? (Row.Data.Fields as string[]) : [] };
}

export function ToCsv(Header: string[], Rows: (string | number | Date | null)[][]) {
	const Cell = (Value: string | number | Date | null) => {
		if (Value === null) return "";
		if (typeof Value === "number") return String(Value);
		const Text = Value instanceof Date ? Value.toISOString() : Value;
		const Safe = /^[=+\-@\t\r]/.test(Text) ? `'${Text}` : Text;
		return /[",;\n\r]/.test(Safe) ? `"${Safe.replace(/"/g, '""')}"` : Safe;
	};
	return `\uFEFF${[Header, ...Rows].map((Row) => Row.map(Cell).join(",")).join("\r\n")}\r\n`;
}

export async function ExportCsv(Actor: Viewer, CommunityId: string, Kind: string) {
	const { Community } = await RequireMember(Actor, CommunityId, "admin");
	await RequireEntitlement(CommunityId, "Exports");
	await RateLimit(`community-export:${Actor.Id}`, 20, 3600);
	const Build: Record<string, () => Promise<string>> = {
		members: async () => {
			const Rows = await Db.select({ Name: Tables.user.name, Membership: Tables.Memberships }).from(Tables.Memberships).innerJoin(Tables.user, eq(Tables.user.id, Tables.Memberships.UserId)).where(and(eq(Tables.Memberships.CommunityId, CommunityId), eq(Tables.Memberships.Status, "active"))).orderBy(Tables.user.name).limit(20_000);
			return ToCsv(["name", "flat", "entrance", "role", "joined", "verified", "verified_by"], Rows.map((Row) => [Row.Name, Row.Membership.Flat, Row.Membership.Entrance, Row.Membership.Role, Row.Membership.CreatedAt, Row.Membership.VerifiedAt, Row.Membership.VerifiedAt && Row.Membership.VerifiedMethod]));
		},
		activity: async () => {
			const Data = await GetAnalytics(Actor, CommunityId, 26);
			return ToCsv(["week", "active_people", "posts", "new_members", "members", "meaningful_interactions"], Data.Weeks.map((Row) => [Row.Week, Row.Active, Row.Posts, Row.Joined, Row.Members, Data.Meaningful.find((Item) => Item.Week === Row.Week)?.Total ?? 0]));
		},
		announcements: async () => {
			const Rows = await Db.execute<{ title: string; body: string; author: string | null; priority: string; entrance: string; about_on: string | null; publish_at: string; expires_at: string | null; audience: number; reads: number; confirmed: number }>(sql`select p.title, p.body, u.name as author, p.priority, p.entrance, p.about_on::text, p.publish_at, p.expires_at, (select count(*)::int from memberships m where ${InAudience(sql`m`, sql`p`)}) as audience, (select count(*)::int from announcement_reads r join memberships m on m.user_id = r.user_id where r.post_id = p.id and ${InAudience(sql`m`, sql`p`)}) as reads, (select count(*)::int from announcement_reads r join memberships m on m.user_id = r.user_id where r.post_id = p.id and r.acknowledged_at is not null and ${InAudience(sql`m`, sql`p`)}) as confirmed from posts p left join "user" u on u.id = p.author_id where p.community_id = ${CommunityId} and p.is_official and p.event_id is null and p.deleted_at is null and p.removed_at is null order by p.publish_at desc limit 10000`);
			return ToCsv(["title", "text", "author", "priority", "entrance", "about", "published", "ends", "recipients", "read_by", "confirmed_by"], Rows.rows.map((Row) => [Row.title, Row.body, Row.author, Row.priority, Row.entrance, Row.about_on, new Date(Row.publish_at), Row.expires_at ? new Date(Row.expires_at) : null, Row.audience, Row.reads, Row.priority === "normal" ? null : Row.confirmed]));
		},
		audit: async () => {
			const T = MakeT(Actor.Language);
			const Rows = await Db.select({ Action: Tables.AuditLogs.Action, Actor: Tables.user.name, Data: Tables.AuditLogs.Data, CreatedAt: Tables.AuditLogs.CreatedAt }).from(Tables.AuditLogs).leftJoin(Tables.user, eq(Tables.user.id, Tables.AuditLogs.ActorId)).where(eq(Tables.AuditLogs.CommunityId, CommunityId)).orderBy(desc(Tables.AuditLogs.CreatedAt)).limit(20_000);
			const People = await NamePeople(Rows);
			return ToCsv([T("Time"), T("What happened"), T("Who did it"), T("About"), T("Reason")], Rows.map((Row) => {
				const Entry = ReadEntry(Row, People);
				const When = ToWall(Row.CreatedAt, "Europe/Bratislava");
				return [`${When.Date} ${When.Time}`, DescribeEntry(T, Entry), Entry.Actor ?? T("Former member"), Entry.Person || Entry.Detail, Entry.Reason];
			}));
		},
	};
	const Make = Object.hasOwn(Build, Kind) ? Build[Kind] : null;
	if (!Make) throw new AppError("Not found.", "not_found");
	const Body = await Make();
	await Audit(Actor.Id, "community.exported", { CommunityId, TargetType: "community", TargetId: CommunityId, Data: { Name: Kind } });
	return { Name: `${Community.Slug}-${Kind}-${new Date().toISOString().slice(0, 10)}.csv`, Body };
}

export async function CountWaiting(Actor: Viewer, CommunityId: string) {
	const [Reports, Appeals, [Requests]] = await Promise.all([CountOpenReports(Actor, CommunityId), CountOpenAppeals(Actor, CommunityId), Db.select({ Total: count() }).from(Tables.Memberships).where(and(eq(Tables.Memberships.CommunityId, CommunityId), eq(Tables.Memberships.Status, "pending"), eq(Tables.Memberships.AwaitsEmail, false)))]);
	return { Requests: Requests!.Total, Moderation: Reports.Total + Appeals };
}

export async function GetFirstSteps(Actor: Viewer, CommunityIds: string[]) {
	const [Mine] = CommunityIds.length === 0 ? [] : await Db.select({ Id: Tables.Communities.Id }).from(Tables.Memberships).innerJoin(Tables.Communities, eq(Tables.Communities.Id, Tables.Memberships.CommunityId)).where(and(eq(Tables.Memberships.UserId, Actor.Id), eq(Tables.Memberships.Status, "active"), inArray(Tables.Memberships.Role, ["admin", "owner"]), inArray(Tables.Memberships.CommunityId, CommunityIds), sql`${Tables.Communities.DeletedAt} is null and ${Tables.Communities.CreatedAt} > now() - interval '60 days' and (select count(*) from memberships m where m.community_id = ${Tables.Communities.Id} and m.status = 'active') < 10`)).orderBy(desc(Tables.Communities.CreatedAt)).limit(1);
	const Seat = Mine && (await FindMembership(Actor.Id, Mine.Id));
	if (!Seat) return null;
	const { Members, Checklist } = await GetOverview(Actor, Mine.Id);
	const Next = Checklist.find((Item) => !Item.IsDone && Item.Key !== "invite" && Item.Key !== "neighbors");
	return { Id: Mine.Id, Slug: Seat.Community.Slug, Name: Seat.Community.Name, Members: Members.Now, Next: Next?.Key ?? null };
}
