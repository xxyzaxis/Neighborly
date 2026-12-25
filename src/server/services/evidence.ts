import "server-only";

import { sql, type SQL } from "drizzle-orm";

import { Db, type Executor, type Transaction } from "../db";

export const TargetKey = sql`coalesce(nullif("reports"."target_reference", ''), "reports"."post_id"::text, "reports"."comment_id"::text, "reports"."message_id"::text, "reports"."review_id"::text, "reports"."business_id"::text, 'user:' || "reports"."target_user_id", "reports"."id"::text)`;

export async function FixReports(Connection: Executor, Where: SQL) {
	await Connection.execute(sql`
		update reports set target_reference = ${TargetKey},
			target_kind = case when post_id is not null then 'post' when comment_id is not null then 'comment' when message_id is not null then 'message' when review_id is not null then 'review' when business_id is not null then 'business' else 'person' end
		where target_reference = '' and ${Where}`);
}

export async function KeepReports(Connection: Transaction, UserId: string) {
	const Account = crypto.randomUUID();
	await FixReports(Connection, sql`(target_user_id = ${UserId} or post_id in (select id from posts where author_id = ${UserId}) or comment_id in (select c.id from comments c join posts p on p.id = c.post_id where p.author_id = ${UserId}))`);
	await Connection.execute(sql`
		update reports set target_left_at = now(), target_account = ${Account}, snapshot = case when target_kind = 'person' then snapshot - 'Title' else snapshot end,
			target_reference = case when target_kind = 'person' then ${`account:${Account}`} else target_reference end
		where target_user_id = ${UserId}`);
	await Connection.execute(sql`update moderation_actions set target_left_at = now(), target_account = ${Account} where target_user_id = ${UserId}`);
}

export async function RemoveOldEvidence() {
	const Reports = await Db.execute(sql`delete from reports where target_left_at is not null and status in ('resolved', 'dismissed') and coalesce(resolved_at, created_at) < now() - interval '12 months'`);
	const Decisions = await Db.execute(sql`
		delete from moderation_actions a where a.target_left_at is not null and a.created_at < now() - interval '12 months'
			and not exists (select 1 from reports r where r.id = a.report_id or r.target_account = a.target_account)`);
	return (Reports.rowCount ?? 0) + (Decisions.rowCount ?? 0);
}
