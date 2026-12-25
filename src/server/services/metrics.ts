import "server-only";

import { sql } from "drizzle-orm";

import { Cached } from "../cached";
import { Db } from "../db";
import { RequirePlatform } from "../permissions";
import type { Viewer } from "../session";

export type MeaningfulWeek = { Week: string; Answered: number; Attended: number; Helped: number; Exchanged: number; Read: number; Total: number };

export async function CountMeaningful(Weeks = 12, CommunityId: string | null = null): Promise<MeaningfulWeek[]> {
	const Within = (Column: string) => (CommunityId ? sql`${sql.raw(Column)} = ${CommunityId}` : sql`true`);
	const Since = (Column: string) => sql`${sql.raw(Column)} >= (select since from span) at time zone 'Europe/Bratislava'`;
	const Rows = await Db.execute<{ week: string; answered: number; attended: number; helped: number; exchanged: number; seen: number }>(sql`
		with span as (select date_trunc('week', now() at time zone 'Europe/Bratislava') - make_interval(weeks => ${Weeks - 1}) as since),
		happened as (
			select 'answered' as kind, min(c.created_at) as at from posts p join comments c on c.post_id = p.id and c.author_id is distinct from p.author_id and c.deleted_at is null and c.removed_at is null
				where p.category = 'question' and p.deleted_at is null and p.removed_at is null and ${Within("p.community_id")} group by p.id having min(c.created_at) >= (select since from span) at time zone 'Europe/Bratislava'
			union all select 'attended', e.starts_at from event_attendees a join events e on e.id = a.event_id
				where (a.checked_in_at is not null or a.status = 'going') and e.ends_at < now() and ${Since("e.starts_at")} and e.cancelled_at is null and e.removed_at is null and ${Within("e.community_id")}
			union all select 'helped', h.closed_at from help_requests h where h.status = 'completed' and ${Since("h.closed_at")} and h.removed_at is null and ${Within("h.community_id")}
			union all select 'exchanged', l.updated_at from listings l where l.status in ('sold', 'given_away') and ${Since("l.updated_at")} and l.removed_at is null and ${Within("l.community_id")}
			union all select 'exchanged', o.returned_at from loans o join listings l on l.id = o.listing_id where o.status = 'returned' and ${Since("o.returned_at")} and ${Within("l.community_id")}
			union all select 'seen', r.read_at from announcement_reads r join posts p on p.id = r.post_id where ${Since("r.read_at")} and ${Within("p.community_id")}
		),
		weeks as (select generate_series((select since from span), date_trunc('week', now() at time zone 'Europe/Bratislava'), interval '1 week') as week)
		select to_char(w.week, 'YYYY-MM-DD') as week,
			count(*) filter (where h.kind = 'answered')::int as answered,
			count(*) filter (where h.kind = 'attended')::int as attended,
			count(*) filter (where h.kind = 'helped')::int as helped,
			count(*) filter (where h.kind = 'exchanged')::int as exchanged,
			count(*) filter (where h.kind = 'seen')::int as seen
		from weeks w left join happened h on date_trunc('week', h.at at time zone 'Europe/Bratislava') = w.week
		group by w.week order by w.week`);
	return Rows.rows.map((Row) => ({ Week: Row.week, Answered: Row.answered, Attended: Row.attended, Helped: Row.helped, Exchanged: Row.exchanged, Read: Row.seen, Total: Row.answered + Row.attended + Row.helped + Row.exchanged + Row.seen }));
}

export async function GetFunnel(Actor: Viewer, Days = 90) {
	RequirePlatform(Actor, "support");
	const Rows = await Db.execute<{ registered: number; confirmed: number; onboarded: number; joined: number; contributed: number; returned: number }>(sql`
		with people as (
			select u.email_verified as confirmed, p.onboarded_at is not null as onboarded, p.last_seen_at > u.created_at + interval '7 days' as returned,
				exists (select 1 from memberships m where m.user_id = u.id and m.status = 'active') as joined,
				(exists (select 1 from posts x where x.author_id = u.id and x.deleted_at is null) or exists (select 1 from comments x where x.author_id = u.id and x.deleted_at is null)
					or exists (select 1 from event_attendees x where x.user_id = u.id and x.status = 'going') or exists (select 1 from help_responses x where x.user_id = u.id)) as contributed
			from "user" u join profiles p on p.user_id = u.id where u.created_at > now() - make_interval(days => ${Days})
		)
		select count(*)::int as registered,
			count(*) filter (where confirmed)::int as confirmed,
			count(*) filter (where confirmed and onboarded)::int as onboarded,
			count(*) filter (where confirmed and onboarded and joined)::int as joined,
			count(*) filter (where confirmed and onboarded and joined and contributed)::int as contributed,
			count(*) filter (where confirmed and onboarded and joined and contributed and returned)::int as returned
		from people`);
	const Row = Rows.rows[0]!;
	return [
		{ Key: "registered", People: Row.registered },
		{ Key: "confirmed", People: Row.confirmed },
		{ Key: "onboarded", People: Row.onboarded },
		{ Key: "joined", People: Row.joined },
		{ Key: "contributed", People: Row.contributed },
		{ Key: "returned", People: Row.returned },
	] as const;
}

export async function GetMetrics(Actor: Viewer) {
	RequirePlatform(Actor, "support");
	return Cached(`metrics:${Actor.PlatformRole}`, () => MeasurePlatform(Actor));
}

async function MeasurePlatform(Actor: Viewer) {
	const [Weeks, Funnel, Usage, Consent] = await Promise.all([
		CountMeaningful(12),
		GetFunnel(Actor),
		Db.execute<{ kind: string; total: number; people: number }>(sql`select kind, count(*)::int as total, count(distinct user_id)::int as people from analytics_events where created_at > now() - interval '28 days' group by kind order by total desc limit 20`),
		Db.execute<{ total: number; agreed: number }>(sql`select count(*)::int as total, count(*) filter (where analytics_consent)::int as agreed from profiles`),
	]);
	return { Weeks, Funnel, Usage: Usage.rows.map((Row) => ({ Kind: Row.kind, Total: Row.total, People: Row.people < 5 ? null : Row.people })), Consent: { Total: Consent.rows[0]!.total, Agreed: Consent.rows[0]!.agreed } };
}
