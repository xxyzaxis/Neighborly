import { and, eq } from "drizzle-orm";
import { beforeAll, describe, expect, it, vi } from "vitest";

import { Db, Tables } from "@/server/db";
import { Env } from "@/server/env";
import { DraftAnnouncement, SummarizeDiscussion, TranslateContent } from "@/server/services/assist";
import { AddComment, DeleteComment, EditComment, LoadDiscussion, MarkHelpful, SuggestMembers } from "@/server/services/comments";
import type { Viewer } from "@/server/session";

import { Join, MakeCommunity, MakeMember, MakePost, MakeUser, Reload } from "../support/factory";

type Post = typeof Tables.Posts.$inferSelect;
let Community: typeof Tables.Communities.$inferSelect;
let Staff: Viewer, Author: Viewer, Neighbor: Viewer, Outsider: Viewer;
const Say = async (Actor: Viewer, PostId: string, Body: string, ParentId?: string) => (await AddComment(Actor, PostId, { Body, ParentId })).Id;
const Notices = async (Person: Viewer) => (await Db.select().from(Tables.Notifications).where(eq(Tables.Notifications.UserId, Person.Id))).map((Row) => Row.Template);

beforeAll(async () => {
	Community = await MakeCommunity();
	Staff = await MakeMember(Community.Id, "moderator");
	Author = await MakeMember(Community.Id);
	Neighbor = await MakeMember(Community.Id);
	Outsider = await MakeUser();
});

describe("comments", () => {
	it("threads two levels deep and flattens the rest", async () => {
		const Item = await MakePost(Author, Community.Id);
		const First = await Say(Neighbor, Item.Id, "One");
		const Second = await Say(Author, Item.Id, "Two", First);
		const Third = await Say(Neighbor, Item.Id, "Three", Second);
		const Fourth = await Say(Author, Item.Id, "Four", Third);
		const { Comments, Total } = await LoadDiscussion(Author, Item.Id);
		expect(Total).toBe(4);
		expect(Comments[0]!.Replies[0]!.Replies.map((Reply) => [Reply.Id, Reply.Depth])).toEqual([[Third, 2], [Fourth, 2]]);
	});
	it("keeps outsiders and people without posting rights out", async () => {
		const Item = await MakePost(Author, Community.Id);
		await expect(LoadDiscussion(Outsider, Item.Id)).rejects.toMatchObject({ Code: "not_found" });
		await expect(Say(Outsider, Item.Id, "Hi")).rejects.toMatchObject({ Code: "not_found" });
		await expect(Say({ ...Neighbor, SuspendedUntil: new Date(Date.now() + 1e6) }, Item.Id, "Hi")).rejects.toMatchObject({ Code: "forbidden" });
		await expect(Say(Neighbor, Item.Id, "   ")).rejects.toThrow();
		await expect(Say(Neighbor, "not-an-id", "Hi")).rejects.toMatchObject({ Code: "not_found" });
		const Elsewhere = await MakePost(Author, Community.Id);
		const Foreign = await Say(Neighbor, Elsewhere.Id, "Other thread");
		await expect(Say(Neighbor, Item.Id, "Hi", Foreign)).rejects.toMatchObject({ Code: "conflict" });
	});
	it("respects turned off and locked discussions", async () => {
		const Off = await MakePost(Author, Community.Id, { CommentsEnabled: false });
		await expect(Say(Neighbor, Off.Id, "Hi")).rejects.toMatchObject({ Code: "forbidden" });
		const Locked = await MakePost(Author, Community.Id, { LockedAt: new Date() });
		await expect(Say(Author, Locked.Id, "Hi")).rejects.toMatchObject({ Code: "forbidden" });
		await Say(Staff, Locked.Id, "Closing this here");
		expect((await LoadDiscussion(Neighbor, Locked.Id)).CanWrite).toBe(false);
	});
	it("edits and deletes only one's own, keeps replies under a deleted comment, and counts right", async () => {
		const Item = await MakePost(Author, Community.Id);
		const Root = await Say(Neighbor, Item.Id, "Root");
		await Say(Author, Item.Id, "Child", Root);
		await expect(EditComment(Author, Root, "Changed")).rejects.toMatchObject({ Code: "forbidden" });
		await expect(DeleteComment(Staff, Root)).rejects.toMatchObject({ Code: "forbidden" });
		await EditComment(Neighbor, Root, "Root, edited");
		await DeleteComment(Neighbor, Root);
		const { Comments, Total } = await LoadDiscussion(Author, Item.Id);
		expect(Total).toBe(1);
		expect(Comments[0]).toMatchObject({ State: "deleted", Body: "", Author: null });
		expect(Comments[0]!.Replies).toHaveLength(1);
		await DeleteComment(Neighbor, Root, false);
		expect((await Reload<Post>("Posts", Item.Id)).CommentCount).toBe(2);
	});
	it("counts right when people comment at once", async () => {
		const Item = await MakePost(Author, Community.Id);
		await Promise.all(Array.from({ length: 8 }, (_Unused, Position) => Say(Position % 2 ? Author : Neighbor, Item.Id, `At once ${Position}`)));
		expect((await Reload<Post>("Posts", Item.Id)).CommentCount).toBe(8);
	});
	it("pages top level comments and long threads", async () => {
		const Item = await MakePost(Author, Community.Id);
		const [Root] = await Db.insert(Tables.Comments).values(Array.from({ length: 45 }, (_Unused, Position) => ({ PostId: Item.Id, AuthorId: Neighbor.Id, Body: `Comment ${Position}`, CreatedAt: new Date(Date.now() - 1e6 + Position * 1000) }))).returning();
		const Replies = await Db.insert(Tables.Comments).values(Array.from({ length: 14 }, (_Unused, Position) => ({ PostId: Item.Id, AuthorId: Author.Id, ParentId: Root!.Id, Depth: 1, Body: `Reply ${Position}`, CreatedAt: new Date(Date.now() - 1e5 + Position) }))).returning();
		const First = await LoadDiscussion(Author, Item.Id);
		expect(First.Comments).toHaveLength(20);
		expect(First.Comments[0]).toMatchObject({ HiddenReplies: 4 });
		const Second = await LoadDiscussion(Author, Item.Id, { After: First.Next });
		const Third = await LoadDiscussion(Author, Item.Id, { After: Second.Next });
		expect([Second.Comments.length, Third.Comments.length, Third.Next]).toEqual([20, 5, null]);
		expect((await LoadDiscussion(Author, Item.Id, { RootId: Root!.Id })).Comments[0]!.Replies).toHaveLength(14);
		const Focused = await LoadDiscussion(Author, Item.Id, { FocusId: Third.Comments[4]!.Id });
		expect(Focused).toMatchObject({ HasEarlier: true });
		expect(Focused.Comments[0]!.Id).toBe(Third.Comments[4]!.Id);
		expect((await LoadDiscussion(Author, Item.Id, { FocusId: Replies[13]!.Id })).Comments[0]!.Replies).toHaveLength(14);
	});
	it("hides people I block or who block me", async () => {
		const Rude = await MakeMember(Community.Id);
		const Item = await MakePost(Author, Community.Id);
		const Alone = await Say(Rude, Item.Id, "Rude");
		const Answered = await Say(Rude, Item.Id, "Rude again");
		await Say(Author, Item.Id, "Please stop", Answered);
		await Db.insert(Tables.Blocks).values({ BlockerId: Neighbor.Id, BlockedId: Rude.Id });
		const { Comments } = await LoadDiscussion(Neighbor, Item.Id);
		expect(Comments.map((Row) => Row.Id)).not.toContain(Alone);
		expect(Comments[0]).toMatchObject({ State: "hidden", Body: "", Author: null });
		await expect(Say(Neighbor, Item.Id, "Hi", Alone)).rejects.toMatchObject({ Code: "conflict" });
		await expect(MarkHelpful(Rude, await Say(Neighbor, Item.Id, "Mine"), true)).rejects.toMatchObject({ Code: "not_found" });
	});
	it("marks helpful once per person, never one's own", async () => {
		const Item = await MakePost(Author, Community.Id);
		const Id = await Say(Neighbor, Item.Id, "Try the shop on the corner");
		await Promise.all([MarkHelpful(Author, Id, true), MarkHelpful(Author, Id, true), MarkHelpful(Staff, Id, true)]);
		expect((await LoadDiscussion(Author, Item.Id)).Comments[0]).toMatchObject({ HelpfulCount: 2, IsHelpful: true });
		await expect(MarkHelpful(Neighbor, Id, true)).rejects.toThrow();
		await MarkHelpful(Author, Id, false);
		expect((await LoadDiscussion(Author, Item.Id)).Comments[0]).toMatchObject({ HelpfulCount: 1, IsHelpful: false });
	});
	it("tells each person once, for the most specific reason", async () => {
		const [Owner, Replied, Follower, Left] = await Promise.all([MakeMember(Community.Id), MakeMember(Community.Id), MakeMember(Community.Id), MakeMember(Community.Id)]);
		const Eva = await Join(await MakeUser({ Name: "Eva Kráľová" }), Community.Id);
		const Item = await MakePost(Owner, Community.Id, { Title: "Bikes" });
		await Db.insert(Tables.PostFollows).values([Owner, Follower, Left, Eva].map((Person) => ({ PostId: Item.Id, UserId: Person.Id })));
		await Db.update(Tables.Memberships).set({ Status: "banned" }).where(and(eq(Tables.Memberships.UserId, Left.Id), eq(Tables.Memberships.CommunityId, Community.Id)));
		const Root = await Say(Replied, Item.Id, "First");
		await Db.delete(Tables.Notifications);
		await Say(Neighbor, Item.Id, "Ask @Eva Kráľová about it", Root);
		expect(await Notices(Eva)).toEqual(["{name} mentioned you in a comment"]);
		expect(await Notices(Replied)).toEqual(["{name} replied to your comment on {title}"]);
		expect(await Notices(Owner)).toEqual(["{name} commented on your post: {title}"]);
		expect(await Notices(Follower)).toEqual(["{name} commented in a discussion you follow: {title}"]);
		expect([await Notices(Left), await Notices(Neighbor)]).toEqual([[], []]);
		await Say(Neighbor, Item.Id, "Another one");
		expect(await Notices(Owner)).toHaveLength(1);
	});
	it("suggests members by name without accents, to members only", async () => {
		const Zofia = await Join(await MakeUser({ Name: "Žofia Čierna" }), Community.Id);
		expect((await SuggestMembers(Neighbor, Community.Id, "zof")).map((Person) => Person.Id)).toEqual([Zofia.Id]);
		expect((await SuggestMembers(Neighbor, Community.Id, "cier")).map((Person) => Person.Id)).toEqual([Zofia.Id]);
		expect(await SuggestMembers(Neighbor, Community.Id, "%")).toEqual([]);
		await expect(SuggestMembers(Outsider, Community.Id, "z")).rejects.toMatchObject({ Code: "forbidden" });
	});
});

describe("assistant", () => {
	const Answer = (Text: string, Stop = "end_turn") => vi.fn(async (_Url: string, _Init: RequestInit) => Response.json({ stop_reason: Stop, content: [{ type: "thinking", thinking: "" }, { type: "text", text: Text }] }));
	it("does nothing without a key", async () => {
		Env.ANTHROPIC_API_KEY = undefined;
		const Item = await MakePost(Author, Community.Id);
		await expect(TranslateContent(Neighbor, { PostId: Item.Id })).rejects.toMatchObject({ Code: "not_found" });
	});
	it("translates once, from the cache afterwards, and only for readers", async () => {
		Env.ANTHROPIC_API_KEY = "test";
		const Fake = Answer(JSON.stringify({ Title: "", Body: "Ahojte, susedia" }));
		vi.stubGlobal("fetch", Fake);
		const Item = await MakePost(Author, Community.Id, { Body: `Hello, neighbors ${Math.random()}` });
		const Reader: Viewer = { ...Neighbor, Language: "sk" };
		expect(await TranslateContent(Reader, { PostId: Item.Id })).toEqual({ Title: "", Body: "Ahojte, susedia" });
		await TranslateContent({ ...Author, Language: "sk" }, { PostId: Item.Id });
		expect(Fake).toHaveBeenCalledTimes(1);
		await expect(TranslateContent(Outsider, { PostId: Item.Id })).rejects.toMatchObject({ Code: "not_found" });
		const Sent = JSON.parse(String(Fake.mock.calls[0]![1].body));
		expect(JSON.stringify(Sent)).not.toContain(Author.Email);
	});
	it("fails honestly when the answer is refused or broken, and does not cache it", async () => {
		Env.ANTHROPIC_API_KEY = "test";
		const Item = await MakePost(Author, Community.Id, { Body: `Another text ${Math.random()}` });
		for (const Fake of [Answer("", "refusal"), Answer("not json"), vi.fn(async () => new Response(null, { status: 500 }))]) {
			vi.stubGlobal("fetch", Fake);
			await expect(TranslateContent({ ...Neighbor, Language: "sk" }, { PostId: Item.Id })).rejects.toMatchObject({ Code: "conflict" });
		}
		vi.stubGlobal("fetch", Answer(JSON.stringify({ Title: "", Body: "Hotovo" })));
		expect((await TranslateContent({ ...Neighbor, Language: "sk" }, { PostId: Item.Id })).Body).toBe("Hotovo");
	});
	it("summarizes without names and drafts only for staff", async () => {
		Env.ANTHROPIC_API_KEY = "test";
		const Fake = Answer("People prefer Saturday.");
		vi.stubGlobal("fetch", Fake);
		const Item = await MakePost(Author, Community.Id);
		await expect(SummarizeDiscussion(Author, Item.Id)).rejects.toThrow();
		for (let Position = 0; Position < 5; Position++) await Say(Neighbor, Item.Id, `Saturday ${Position}`);
		expect(await SummarizeDiscussion(Author, Item.Id)).toBe("People prefer Saturday.");
		expect(String(Fake.mock.calls[0]![1].body)).not.toContain(Neighbor.Id);
		await expect(DraftAnnouncement(Author, { CommunityId: Community.Id, Notes: "water off tuesday" })).rejects.toMatchObject({ Code: "forbidden" });
		vi.stubGlobal("fetch", Answer(JSON.stringify({ Title: "No water on Tuesday", Body: "…" })));
		expect((await DraftAnnouncement(Staff, { CommunityId: Community.Id, Notes: "water off tuesday" })).Title).toBe("No water on Tuesday");
		vi.unstubAllGlobals();
	});
});
