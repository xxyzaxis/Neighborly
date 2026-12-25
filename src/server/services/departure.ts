import "server-only";

import { and, eq, inArray, sql } from "drizzle-orm";
import { z } from "zod";

import { Db, Tables, type Transaction } from "../db";
import { AppError } from "../errors";
import { Notify } from "../notify";
import { RateLimit } from "../ratelimit";
import type { Viewer } from "../session";
import { PromoteWaiting } from "./events";

type Person = Pick<Viewer, "Id" | "Name">;

export async function EndActivity(Connection: Transaction, CommunityId: string, Person: Person) {
	await Connection.execute(sql`update loans set status = 'declined' from listings l where l.id = loans.listing_id and l.community_id = ${CommunityId} and l.seller_id = ${Person.Id} and loans.status = 'requested'`);
	await Connection.update(Tables.Listings).set({ Status: "expired", ExpiresAt: new Date(), UpdatedAt: new Date() }).where(and(eq(Tables.Listings.CommunityId, CommunityId), eq(Tables.Listings.SellerId, Person.Id), inArray(Tables.Listings.Status, ["available", "reserved"])));
	const Closed = await Connection.update(Tables.HelpRequests).set({ Status: "cancelled", ClosedAt: new Date() }).where(and(eq(Tables.HelpRequests.CommunityId, CommunityId), eq(Tables.HelpRequests.AuthorId, Person.Id), inArray(Tables.HelpRequests.Status, ["open", "responses", "in_progress"]))).returning({ Id: Tables.HelpRequests.Id, Title: Tables.HelpRequests.Title });
	for (const Request of Closed) {
		const Waiting = await Connection.select({ Id: Tables.HelpResponses.UserId }).from(Tables.HelpResponses).where(and(eq(Tables.HelpResponses.HelpRequestId, Request.Id), sql`${Tables.HelpResponses.WithdrawnAt} is null`));
		await Notify(Waiting.map((Row) => Row.Id), { Kind: "help", Template: "{name} no longer needs an answer about {title}. Thank you for replying.", Params: { name: Person.Name, title: Request.Title }, Href: `/help/${Request.Id}`, ActorId: Person.Id, CommunityId }, Connection);
	}
	await Connection.execute(sql`update help_responses r set withdrawn_at = now() from help_requests h where h.id = r.help_request_id and h.community_id = ${CommunityId} and r.user_id = ${Person.Id} and r.accepted_at is null and r.withdrawn_at is null`);
	const Freed = await Connection.execute<{ event_id: string }>(sql`delete from event_attendees a using events e where e.id = a.event_id and e.community_id = ${CommunityId} and a.user_id = ${Person.Id} and e.starts_at > now() returning a.event_id`);
	for (const Row of Freed.rows) await PromoteWaiting(Connection, Row.event_id);
	await Connection.execute(sql`update facility_bookings b set cancelled_at = now() from facilities f where f.id = b.facility_id and f.community_id = ${CommunityId} and b.user_id = ${Person.Id} and b.starts_at > now() and b.cancelled_at is null`);
}

export async function DeleteContributions(Connection: Transaction, CommunityId: string, UserId: string) {
	await Connection.execute(sql`update help_requests set deleted_at = now() where community_id = ${CommunityId} and author_id = ${UserId} and deleted_at is null`);
	await Connection.execute(sql`update listings l set deleted_at = now() where l.community_id = ${CommunityId} and l.seller_id = ${UserId} and l.deleted_at is null and not exists (select 1 from loans x where x.listing_id = l.id and x.status in ('approved', 'lent'))`);
	const Posts = await Connection.execute(sql`
		update posts p set deleted_at = now() where p.community_id = ${CommunityId} and p.author_id = ${UserId} and p.deleted_at is null and not p.is_official and p.event_id is null and p.issue_id is null
			and not exists (select 1 from listings l where l.id = p.listing_id and l.deleted_at is null)`);
	const Comments = await Connection.execute<{ post_id: string }>(sql`update comments c set deleted_at = now() from posts p where p.id = c.post_id and p.community_id = ${CommunityId} and c.author_id = ${UserId} and c.deleted_at is null returning c.post_id`);
	const Touched = [...new Set(Comments.rows.map((Row) => Row.post_id))];
	if (Touched.length > 0) await Connection.update(Tables.Posts).set({ CommentCount: sql`(select count(*) from comments x where x.post_id = posts.id and x.deleted_at is null and x.removed_at is null)` }).where(inArray(Tables.Posts.Id, Touched));
	return (Posts.rowCount ?? 0) + (Comments.rowCount ?? 0);
}

export async function CountContributions(UserId: string, CommunityId: string) {
	const Found = await Db.execute<{ posts: number; comments: number }>(sql`
		select (select count(*)::int from posts where community_id = ${CommunityId} and author_id = ${UserId} and deleted_at is null and not is_official and event_id is null and issue_id is null) as posts,
			(select count(*)::int from comments c join posts p on p.id = c.post_id where p.community_id = ${CommunityId} and c.author_id = ${UserId} and c.deleted_at is null) as comments`);
	return { Posts: Found.rows[0]!.posts, Comments: Found.rows[0]!.comments };
}

export async function EraseContributions(Actor: Viewer, RawId: string) {
	const CommunityId = z.uuid("Not found.").parse(RawId);
	await RateLimit(`erase:${Actor.Id}`, 20, 86_400);
	const Total = await Db.transaction((Connection) => DeleteContributions(Connection, CommunityId, Actor.Id));
	if (Total === 0) throw new AppError("There is nothing of yours left here.", "conflict");
	return { Total };
}
