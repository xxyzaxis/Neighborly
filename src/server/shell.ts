import "server-only";

import { and, count, eq, isNull, sql } from "drizzle-orm";

import { Db, Tables } from "./db";
import { NotBlocked } from "./permissions";
import { LeadsSomewhere } from "./services/notifications";

export async function CountUnread(UserId: string) {
	const [Notices, Threads] = await Promise.all([
		Db.select({ Total: count() }).from(Tables.Notifications).where(and(eq(Tables.Notifications.UserId, UserId), isNull(Tables.Notifications.ReadAt), eq(Tables.Notifications.InApp, true), NotBlocked(UserId, Tables.Notifications.ActorId), LeadsSomewhere, sql`${Tables.Notifications.Kind} <> 'message'`)),
		Db.execute<{ total: string }>(sql`
			select count(*) as total from conversation_members m
			where m.user_id = ${UserId} and m.state <> 'declined' and m.muted_at is null
			and not exists (select 1 from conversation_members o join blocks b on b.blocker_id = ${UserId} and b.blocked_id = o.user_id where o.conversation_id = m.conversation_id) and exists (
				select 1 from messages x where x.conversation_id = m.conversation_id and x.sender_id is distinct from ${UserId} and not x.is_withheld and x.deleted_at is null
				and x.created_at > greatest(coalesce(m.last_read_at, '-infinity'), coalesce(m.cleared_at, '-infinity')))`),
	]);
	return { Notifications: Notices[0]!.Total, Messages: Number(Threads.rows[0]!.total) };
}
