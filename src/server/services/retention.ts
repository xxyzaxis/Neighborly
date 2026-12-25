import "server-only";

import { inArray, sql } from "drizzle-orm";

import { Db, Tables } from "../db";
import { DeleteMediaFiles } from "../media";

import { RemoveOldEvidence } from "./evidence";

export async function RemoveOrphanedMedia() {
	const Orphans = await Db.execute<{ id: string; key: string }>(sql`
		select m.id, m.key from media m
		where m.scope = 'private' and m.created_at < now() - interval '48 hours'
			and not exists (select 1 from business_claims x where x.document_id = m.id and (x.status = 'pending' or x.decided_at > now() - interval '30 days'))
			and not exists (select 1 from post_media x where x.media_id = m.id)
			and not exists (select 1 from post_documents x where x.media_id = m.id)
			and not exists (select 1 from listing_media x where x.media_id = m.id)
			and not exists (select 1 from business_media x where x.media_id = m.id)
			and not exists (select 1 from review_media x where x.media_id = m.id)
			and not exists (select 1 from messages x where x.media_id = m.id)
			and not exists (select 1 from reports x where x.snapshot -> 'MediaIds' ? m.id::text)
			and not exists (select 1 from events x where x.cover_id = m.id)
			and not exists (select 1 from communities x where x.logo_id = m.id or x.cover_id = m.id)
			and not exists (select 1 from businesses x where x.logo_id = m.id or x.cover_id = m.id)
			and not exists (select 1 from organizations x where x.logo_id = m.id)
			and not exists (select 1 from "user" x where x.image is not null and x.image like '%' || m.id::text || '%')
		limit 500`);
	if (Orphans.rows.length === 0) return 0;
	await DeleteMediaFiles(Orphans.rows.map((Row) => Row.key));
	await Db.delete(Tables.Media).where(inArray(Tables.Media.Id, Orphans.rows.map((Row) => Row.id)));
	return Orphans.rows.length;
}

export async function RemoveExpiredRecords() {
	const Statements = [
		sql`delete from rate_limits where reset_at < now()`,
		sql`delete from auth_rate_limit where last_request < extract(epoch from now() - interval '1 day') * 1000`,
		sql`delete from session where expires_at < now()`,
		sql`delete from verification where expires_at < now()`,
		sql`delete from email_outbox where sent_at < now() - interval '14 days'`,
		sql`delete from error_logs where created_at < now() - interval '60 days'`,
		sql`delete from notifications where read_at < now() - interval '180 days'`,
		sql`delete from webhook_events where processed_at < now() - interval '90 days'`,
	];
	let Total = 0;
	for (const Statement of Statements) Total += (await Db.execute(Statement)).rowCount ?? 0;
	return Total;
}

export async function RemoveStaleNotifications() {
	const Sources = [
		["/p/", sql`select 1 from posts x where x.id::text = t.target and x.deleted_at is null and x.removed_at is null`],
		["/events/", sql`select 1 from events x where x.id::text = t.target and x.removed_at is null`],
		["/market/", sql`select 1 from listings x where x.id::text = t.target and x.deleted_at is null and x.removed_at is null`],
		["/help/", sql`select 1 from help_requests x where x.id::text = t.target and x.deleted_at is null and x.removed_at is null`],
		["/messages/", sql`select 1 from conversations x where x.id::text = t.target`],
	] as const;
	let Total = 0;
	for (const [Prefix, Exists] of Sources) {
		const Outcome = await Db.execute(sql`
			with t as (select id, substr(href, ${Prefix.length + 1}::int, 36) as target from notifications where href like ${`${Prefix}%`} and kind <> 'moderation')
			delete from notifications n using t where n.id = t.id and t.target like '________-____-____-____-____________' and not exists (${Exists})`);
		Total += Outcome.rowCount ?? 0;
	}
	return Total;
}

const Shared = globalThis as unknown as { NeighborlyRetentionAt?: number };

export async function RunRetention() {
	if (Shared.NeighborlyRetentionAt && Date.now() - Shared.NeighborlyRetentionAt < 3_600_000) return 0;
	const Total = (await RemoveOldEvidence()) + (await RemoveOrphanedMedia()) + (await RemoveExpiredRecords()) + (await RemoveStaleNotifications());
	Shared.NeighborlyRetentionAt = Date.now();
	return Total;
}
