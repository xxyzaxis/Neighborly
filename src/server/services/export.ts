import "server-only";

import { sql, type SQL } from "drizzle-orm";

import { Audit } from "../audit";
import { Db } from "../db";
import { Env } from "../env";
import { RateLimit } from "../ratelimit";
import type { Viewer } from "../session";

type Section = { Name: string; Query: (Id: string) => SQL; Order: string };

const Sections: Section[] = [
	{ Name: "account", Order: "id", Query: (Id) => sql`select id, name, email, email_verified, image, created_at, updated_at from "user" where id = ${Id}` },
	{ Name: "profile", Order: "user_id", Query: (Id) => sql`select p.*, l.name as place_name, l.region as place_region, l.postal_code as place_postal_code from profiles p left join places l on l.id = p.place_id where p.user_id = ${Id}` },
	{ Name: "signInMethods", Order: "id", Query: (Id) => sql`select id, provider_id, account_id, scope, created_at from account where user_id = ${Id}` },
	{ Name: "devices", Order: "id", Query: (Id) => sql`select id, ip_address, user_agent, created_at, updated_at, expires_at from session where user_id = ${Id}` },
	{ Name: "memberships", Order: "community_id", Query: (Id) => sql`select m.community_id, c.name as community, m.role, m.status, m.flat, m.entrance, m.request_note, m.verified_at, m.verified_method, m.restricted_until, m.muted, m.created_at from memberships m join communities c on c.id = m.community_id where m.user_id = ${Id}` },
	{ Name: "communitiesYouLeft", Order: "community_id", Query: (Id) => sql`select f.community_id, c.name as community, f.kind, f.ended_at from former_members f join communities c on c.id = f.community_id where f.user_id = ${Id}
		union all select c.id, c.name, 'left', null::timestamptz from communities c where not exists (select 1 from memberships m where m.community_id = c.id and m.user_id = ${Id}) and not exists (select 1 from former_members f where f.community_id = c.id and f.user_id = ${Id}) and (
			exists (select 1 from posts x where x.community_id = c.id and x.author_id = ${Id}) or exists (select 1 from comments x join posts p on p.id = x.post_id where p.community_id = c.id and x.author_id = ${Id}) or exists (select 1 from events x where x.community_id = c.id and x.organizer_id = ${Id})
			or exists (select 1 from listings x where x.community_id = c.id and x.seller_id = ${Id}) or exists (select 1 from help_requests x where x.community_id = c.id and x.author_id = ${Id}) or exists (select 1 from audit_logs x where x.community_id = c.id and x.actor_id = ${Id} and x.action = 'member.left'))` },
	{ Name: "organizations", Order: "organization_id", Query: (Id) => sql`select m.organization_id, g.name as organization, m.role, m.created_at from organization_members m join organizations g on g.id = m.organization_id where m.user_id = ${Id}` },
	{ Name: "invitationsCreated", Order: "id", Query: (Id) => sql`select id, code, community_id, label, email, max_uses, uses, expires_at, revoked_at, created_at from invitations where created_by = ${Id}` },
	{ Name: "posts", Order: "id", Query: (Id) => sql`select p.id, c.name as community, p.category, p.title, p.body, p.area, p.is_official, p.publish_at, p.edited_at, p.deleted_at, p.removed_at, p.created_at, (select array_agg(media_id) from post_media x where x.post_id = p.id) as photos, (select array_agg(media_id) from post_documents x where x.post_id = p.id) as documents from posts p join communities c on c.id = p.community_id where p.author_id = ${Id}` },
	{ Name: "postVersions", Order: "id", Query: (Id) => sql`select id, post_id, title, body, is_important, created_at from post_revisions where editor_id = ${Id}` },
	{ Name: "comments", Order: "id", Query: (Id) => sql`select id, post_id, parent_id, body, edited_at, deleted_at, removed_at, created_at from comments where author_id = ${Id}` },
	{ Name: "reactions", Order: "post_id", Query: (Id) => sql`select post_id, kind, created_at from reactions where user_id = ${Id}` },
	{ Name: "helpfulVotes", Order: "comment_id", Query: (Id) => sql`select comment_id from comment_helpfuls where user_id = ${Id}` },
	{ Name: "followedPosts", Order: "post_id", Query: (Id) => sql`select post_id, created_at from post_follows where user_id = ${Id}` },
	{ Name: "dismissedNotices", Order: "created_at", Query: (Id) => sql`select post_id, created_at from dismissed_notices where user_id = ${Id}` },
	{ Name: "hiddenPosts", Order: "post_id", Query: (Id) => sql`select post_id from hidden_posts where user_id = ${Id}` },
	{ Name: "dismissedNotices", Order: "post_id", Query: (Id) => sql`select * from dismissed_notices where user_id = ${Id}` },
	{ Name: "hiddenAdverts", Order: "sponsorship_id", Query: (Id) => sql`select * from hidden_sponsorships where user_id = ${Id}` },
	{ Name: "hiddenBusinessNews", Order: "business_id", Query: (Id) => sql`select * from hidden_business_news where user_id = ${Id}` },
	{ Name: "calendarFeed", Order: "created_at", Query: (Id) => sql`select created_at from calendar_feeds where user_id = ${Id}` },
	{ Name: "announcementReads", Order: "post_id", Query: (Id) => sql`select post_id, read_at, acknowledged_at from announcement_reads where user_id = ${Id}` },
	{ Name: "savedItems", Order: "id", Query: (Id) => sql`select id, post_id, event_id, listing_id, business_id, created_at from saved_items where user_id = ${Id}` },
	{ Name: "eventsOrganized", Order: "id", Query: (Id) => sql`select id, community_id, title, description, category, starts_at, ends_at, venue, capacity, visibility, recurrence, cancelled_at, created_at from events where organizer_id = ${Id}` },
	{ Name: "eventResponses", Order: "event_id", Query: (Id) => sql`select a.event_id, e.title, a.status, a.checked_in_at, a.created_at from event_attendees a join events e on e.id = a.event_id where a.user_id = ${Id}` },
	{ Name: "listings", Order: "id", Query: (Id) => sql`select l.*, (select array_agg(media_id) from listing_media x where x.listing_id = l.id) as photos from listings l where l.seller_id = ${Id}` },
	{ Name: "loans", Order: "id", Query: (Id) => sql`select n.id, l.title, case when n.borrower_id = ${Id} then 'borrower' else 'lender' end as your_role, n.status, case when n.borrower_id = ${Id} then n.message end as message, n.from_date, n.due_date, n.returned_at, n.created_at from loans n join listings l on l.id = n.listing_id where n.borrower_id = ${Id} or l.seller_id = ${Id}` },
	{ Name: "helpRequests", Order: "id", Query: (Id) => sql`select id, community_id, direction, title, description, category, reward, timing, area, status, thanks_note, closed_at, created_at from help_requests where author_id = ${Id}` },
	{ Name: "helpResponses", Order: "id", Query: (Id) => sql`select id, help_request_id, message, accepted_at, withdrawn_at, created_at from help_responses where user_id = ${Id}` },
	{ Name: "pollVotes", Order: "option_id", Query: (Id) => sql`select v.option_id, p.question, o.label as answer, v.created_at from poll_votes v join polls p on p.id = v.poll_id join poll_options o on o.id = v.option_id where v.user_id = ${Id}` },
	{ Name: "issueReports", Order: "id", Query: (Id) => sql`select id, community_id, title, description, category, location, status, created_at from issues where reporter_id = ${Id}` },
	{ Name: "issueUpdates", Order: "id", Query: (Id) => sql`select id, issue_id, status, note, created_at from issue_updates where actor_id = ${Id}` },
	{ Name: "lostAndFound", Order: "id", Query: (Id) => sql`select id, community_id, kind, subject, title, area, seen_at, resolved_at, created_at from lost_items where author_id = ${Id}` },
	{ Name: "facilityBookings", Order: "id", Query: (Id) => sql`select b.id, f.name as facility, b.starts_at, b.ends_at, b.cancelled_at, b.created_at from facility_bookings b join facilities f on f.id = b.facility_id where b.user_id = ${Id}` },
	{ Name: "messagesSent", Order: "id", Query: (Id) => sql`select id, conversation_id, body, media_id, deleted_at, created_at from messages where sender_id = ${Id}` },
	{ Name: "conversations", Order: "conversation_id", Query: (Id) => sql`select m.conversation_id, m.state, m.last_read_at, m.muted_at, c.last_message_at, (select u.name from conversation_members o join "user" u on u.id = o.user_id where o.conversation_id = m.conversation_id and o.user_id <> ${Id} limit 1) as other_person from conversation_members m join conversations c on c.id = m.conversation_id where m.user_id = ${Id}` },
	{ Name: "following", Order: "followed_id", Query: (Id) => sql`select f.followed_id, u.name, f.created_at from user_follows f join "user" u on u.id = f.followed_id where f.follower_id = ${Id}` },
	{ Name: "blockedPeople", Order: "blocked_id", Query: (Id) => sql`select b.blocked_id, u.name, b.created_at from blocks b join "user" u on u.id = b.blocked_id where b.blocker_id = ${Id}` },
	{ Name: "mutedPeople", Order: "muted_id", Query: (Id) => sql`select m.muted_id, u.name, m.created_at from mutes m join "user" u on u.id = m.muted_id where m.muter_id = ${Id}` },
	{ Name: "businesses", Order: "id", Query: (Id) => sql`select id, slug, name, category, description, address, service_area, phone, email, website, hours, hour_exceptions, verified_at, created_at from businesses where owner_id = ${Id}` },
	{ Name: "businessChangesYouAskedFor", Order: "id", Query: (Id) => sql`select * from business_changes where requested_by = ${Id}` },
	{ Name: "businessReviews", Order: "id", Query: (Id) => sql`select r.id, b.name as business, r.rating, r.body, r.reply, r.removed_at, r.created_at from business_reviews r join businesses b on b.id = r.business_id where r.author_id = ${Id}` },
	{ Name: "businessClaims", Order: "id", Query: (Id) => sql`select id, business_id, evidence, document_id, status, decision_note, decided_at, created_at from business_claims where user_id = ${Id}` },
	{ Name: "ambassadorApplication", Order: "user_id", Query: (Id) => sql`select * from ambassador_applications where user_id = ${Id}` },
	{ Name: "reportsYouSent", Order: "id", Query: (Id) => sql`select id, community_id, post_id, comment_id, message_id, review_id, business_id, reason, details, status, resolution_note, resolved_at, created_at from reports where reporter_id = ${Id}` },
	{ Name: "moderationDecisionsAboutYou", Order: "id", Query: (Id) => sql`select id, community_id, post_id, comment_id, kind, reason, expires_at, reversed_at, created_at from moderation_actions where target_user_id = ${Id}` },
	{ Name: "appeals", Order: "id", Query: (Id) => sql`select id, action_id, body, status, decision, decided_at, created_at from appeals where user_id = ${Id}` },
	{ Name: "supportTickets", Order: "id", Query: (Id) => sql`select id, email, topic, body, status, reply, created_at, closed_at from support_tickets where user_id = ${Id}` },
	{ Name: "notifications", Order: "id", Query: (Id) => sql`select id, community_id, kind, template, params, href, priority, read_at, created_at from notifications where user_id = ${Id}` },
	{ Name: "notificationPreferences", Order: "kind", Query: (Id) => sql`select kind, in_app, push, email from notification_preferences where user_id = ${Id}` },
	{ Name: "pushDevices", Order: "endpoint", Query: (Id) => sql`select endpoint, created_at from push_subscriptions where user_id = ${Id}` },
	{ Name: "usageEvents", Order: "id", Query: (Id) => sql`select id, kind, community_id, created_at from analytics_events where user_id = ${Id}` },
	{ Name: "activityLog", Order: "id", Query: (Id) => sql`select id, action, community_id, target_type, created_at from audit_logs where actor_id = ${Id}` },
	{ Name: "subscriptionsYouPayFor", Order: "id", Query: (Id) => sql`select id, community_id, business_id, organization_id, plan, interval, status, current_period_end, cancel_at_period_end, created_at from subscriptions where billed_by = ${Id}` },
	{ Name: "planRequests", Order: "id", Query: (Id) => sql`select id, community_id, business_id, organization_id, note, status, decision_note, decided_at, created_at from plan_requests where requested_by = ${Id}` },
	{ Name: "planGrantsYouGave", Order: "id", Query: (Id) => sql`select id, community_id, business_id, organization_id, plan, reason, ends_at, revoked_at, created_at from plan_grants where granted_by = ${Id}` },
	{ Name: "uploads", Order: "id", Query: (Id) => sql`select id, name, mime, width, height, bytes, alt, created_at, ${Env.APP_URL}::text || case when mime = 'application/pdf' then '/api/documents/' else '/api/media/' end || id as url from media where owner_id = ${Id}` },
];

export async function* WriteExport(Actor: Viewer): AsyncGenerator<string> {
	yield `{\n"format": "neighborly-export-1",\n"createdAt": ${JSON.stringify(new Date().toISOString())},\n"note": ${JSON.stringify("Messages other people sent you are their personal data and are not included. Communities you left are listed when something of yours is still there or an administrator ended your membership. We keep no other list of them. Photos can be downloaded from the listed links while you are signed in. Save them before you delete your account.")}`;
	for (const Part of Sections) {
		yield `,\n${JSON.stringify(Part.Name)}: [`;
		let After: string | null = null;
		let IsFirst = true;
		while (true) {
			const Column = sql.raw(`(t.${Part.Order})::text`);
			const Rows: Record<string, unknown>[] = (await Db.execute(sql`select t.*, ${Column} as export_cursor from (${Part.Query(Actor.Id)}) t ${After === null ? sql`` : sql`where ${Column} > ${After}`} order by ${Column} limit 500`)).rows;
			for (const { export_cursor, ...Row } of Rows) {
				yield `${IsFirst ? "" : ","}\n${JSON.stringify(Row)}`;
				IsFirst = false;
				After = String(export_cursor);
			}
			if (Rows.length < 500) break;
		}
		yield "]";
	}
	yield "\n}\n";
}

export async function StartExport(Actor: Viewer) {
	await RateLimit(`export:${Actor.Id}`, 5, 86_400);
	await Audit(Actor.Id, "account.export", { TargetType: "user", TargetId: Actor.Id });
	const Source = WriteExport(Actor);
	const Encoder = new TextEncoder();
	return new ReadableStream<Uint8Array>({
		async pull(Controller) {
			let Chunk = "";
			while (Chunk.length < 32_768) {
				const Next = await Source.next();
				if (Next.done) {
					if (Chunk) Controller.enqueue(Encoder.encode(Chunk));
					Controller.close();
					return;
				}
				Chunk += Next.value;
			}
			Controller.enqueue(Encoder.encode(Chunk));
		},
		async cancel() {
			await Source.return(undefined);
		},
	});
}
