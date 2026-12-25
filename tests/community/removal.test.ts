import { eq } from "drizzle-orm";
import { expect, it } from "vitest";

import { Db, Tables } from "@/server/db";
import { ModerateContent } from "@/server/services/moderation";

import { MakeCommunity, MakeMember, MakePost, Reload } from "../support/factory";

it("updates the comment count and tells attendees when staff remove content", async () => {
	const Home = await MakeCommunity();
	const [Staff, Author, Guest] = [await MakeMember(Home.Id, "admin"), await MakeMember(Home.Id), await MakeMember(Home.Id)];
	const Plain = await MakePost(Author, Home.Id, { CommentCount: 1 });
	const [Comment] = await Db.insert(Tables.Comments).values({ PostId: Plain.Id, AuthorId: Author.Id, Body: "Rude words" }).returning();
	await ModerateContent(Staff, { CommentId: Comment!.Id }, { Action: "remove", Reason: "Personal attack on a neighbor." });
	expect((await Reload<{ Id: string; CommentCount: number }>("Posts", Plain.Id)).CommentCount).toBe(0);
	const Start = new Date(Date.now() + 86_400_000);
	const SeriesId = crypto.randomUUID();
	const Dates = await Db.insert(Tables.Events).values([0, 7].map((Days) => ({ CommunityId: Home.Id, OrganizerId: Author.Id, SeriesId, Title: "Fake sale", StartsAt: new Date(Start.getTime() + Days * 86_400_000), EndsAt: new Date(Start.getTime() + Days * 86_400_000 + 3_600_000) }))).returning();
	await Db.insert(Tables.EventAttendees).values({ EventId: Dates[1]!.Id, UserId: Guest.Id, Status: "going" });
	const Post = await MakePost(Author, Home.Id, { Category: "event", EventId: Dates[0]!.Id });
	await ModerateContent(Staff, { PostId: Post.Id }, { Action: "remove", Reason: "This event is a scam." });
	expect((await Db.select().from(Tables.Events).where(eq(Tables.Events.SeriesId, SeriesId))).every((Row) => Row.RemovedAt)).toBe(true);
	expect((await Db.select().from(Tables.Notifications).where(eq(Tables.Notifications.UserId, Guest.Id))).map((Row) => Row.Kind)).toEqual(["event"]);
});
