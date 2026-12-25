import { and, eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";

import { CanAdvertise } from "@/features/feed/ranking";
import { LangOf } from "@/features/feed/text";
import { Db, Tables } from "@/server/db";
import { AddComment, DeleteComment, EditComment, LoadDiscussion } from "@/server/services/comments";
import { DismissNotice, ListFeed, ListHighlights, LoadArrival, LoadAround } from "@/server/services/feed";
import { CreatePost, DeletePost, EditPost, GetPost, ListPostingLimits, MarkAnnouncement } from "@/server/services/posts";
import { ListLeftBehind } from "@/server/services/saved";
import { FindSimilar } from "@/server/services/search";
import type { Viewer } from "@/server/session";

import { Join, MakeCommunity, MakeMember, MakePost, MakeUser } from "../support/factory";

const Ago = (Hours: number) => new Date(Date.now() - Hours * 3_600_000);
const Leave = (Person: Viewer, CommunityId: string) => Db.delete(Tables.Memberships).where(and(eq(Tables.Memberships.UserId, Person.Id), eq(Tables.Memberships.CommunityId, CommunityId)));

describe("notices on the home page", () => {
	let Place: typeof Tables.Communities.$inferSelect, Staff: Viewer, Reader: Viewer;
	const Titles = async (IsHome: boolean) => (await ListHighlights(Reader, Place.Id, IsHome)).map((Item) => Item.Title);
	beforeAll(async () => {
		Place = await MakeCommunity();
		Staff = await MakeMember(Place.Id, "admin");
		Reader = await MakeMember(Place.Id);
	});
	it("keeps a confirmed notice until it expires, after the ones that still wait", async () => {
		const Water = await MakePost(Staff, Place.Id, { Title: "Water off", IsOfficial: true, Priority: "urgent", ExpiresAt: Ago(-48) });
		await MakePost(Staff, Place.Id, { Title: "Meeting", IsOfficial: true, Priority: "important" });
		expect(await Titles(true)).toEqual(["Water off", "Meeting"]);
		await expect(DismissNotice(Reader, Water.Id, true)).rejects.toMatchObject({ Code: "conflict" });
		await MarkAnnouncement(Reader, Water.Id, true);
		expect(await Titles(true)).toEqual(["Meeting", "Water off"]);
		await Db.update(Tables.Posts).set({ ExpiresAt: Ago(1) }).where(eq(Tables.Posts.Id, Water.Id));
		expect(await Titles(true)).toEqual(["Meeting"]);
	});
	it("lets people put a routine pinned notice away from home, only for themselves", async () => {
		const Contacts = await MakePost(Staff, Place.Id, { Title: "Who to call", IsOfficial: true, PinnedAt: Ago(24) });
		await MakePost(Staff, Place.Id, { Title: "Old pin", IsOfficial: true, PinnedAt: Ago(24 * 20) });
		expect(await Titles(true)).toEqual(["Meeting", "Who to call"]);
		await DismissNotice(Reader, Contacts.Id, true);
		expect(await Titles(true)).toEqual(["Meeting"]);
		expect(await Titles(false)).toEqual(expect.arrayContaining(["Who to call", "Old pin"]));
		expect((await ListHighlights(Staff, Place.Id, true)).map((Item) => Item.Title)).toContain("Who to call");
		await DismissNotice(Reader, Contacts.Id, false);
		expect(await Titles(true)).toContain("Who to call");
		await expect(DismissNotice(await MakeUser(), Contacts.Id, true)).rejects.toMatchObject({ Code: "not_found" });
	});
	it("shows advertising only in For you", () => {
		expect(CanAdvertise("for_you", null)).toBe(true);
		for (const Mode of ["latest", "announcements", "following"] as const) expect(CanAdvertise(Mode, null)).toBe(false);
		expect(CanAdvertise("for_you", "announcement")).toBe(false);
	});
});

describe("the feed with one busy person", () => {
	it("spreads them out on every page without gaps or repeats", async () => {
		const Place = await MakeCommunity();
		const Reader = await MakeMember(Place.Id), Seller = await MakeMember(Place.Id);
		for (let Position = 0; Position < 5; Position++) await MakePost(Seller, Place.Id, { Title: `Advert ${Position}`, PublishAt: Ago(0.1) });
		for (let Position = 0; Position < 24; Position++) await MakePost(await MakeMember(Place.Id), Place.Id, { Title: `Post ${Position}`, PublishAt: Ago(10 + Position) });
		const Seen: string[] = [];
		let Cursor: string | null = null;
		do {
			const Page = await ListFeed(Reader, { CommunityId: Place.Id, Cursor });
			Seen.push(...Page.Items.map((Item) => Item.Title));
			Cursor = Page.Next;
		} while (Cursor);
		expect(new Set(Seen).size).toBe(29);
		expect(Seen).toHaveLength(29);
		expect(Seen.slice(0, 8).filter((Title) => Title.startsWith("Advert"))).toHaveLength(2);
		expect(Seen.some((Title, Position) => Title.startsWith("Advert") && Seen[Position + 1]?.startsWith("Advert"))).toBe(false);
	});
});

describe("questions", () => {
	it("counts answers from other people, not the asker's own replies, and lists the ones that still wait", async () => {
		const Place = await MakeCommunity();
		const Asker = await MakeMember(Place.Id), Helper = await MakeMember(Place.Id);
		const Question = await MakePost(Asker, Place.Id, { Title: "Who repairs shoes around here?", Category: "question" });
		const Waiting = async (Person: Viewer) => (await LoadAround(Person, Place.Id)).Questions.map((Item) => Item.Id);
		await AddComment(Asker, Question.Id, { Body: "Brown leather, if that helps." });
		expect(await Waiting(Helper)).toEqual([Question.Id]);
		expect(await Waiting(Asker)).toEqual([]);
		expect((await LoadDiscussion(Helper, Question.Id)).Answers).toBe(0);
		const { Id } = await AddComment(Helper, Question.Id, { Body: "The man by the market." });
		await AddComment(Asker, Question.Id, { Body: "Thank you", ParentId: Id });
		expect(await LoadDiscussion(Helper, Question.Id)).toMatchObject({ Answers: 1, Total: 3 });
		expect(await Waiting(Helper)).toEqual([]);
		expect((await FindSimilar(Helper, { CommunityId: Place.Id, Kind: "question", Text: "Who repairs shoes?" }))[0]!.Comments).toBe(1);
	});
	it("does not give away a block through the number of comments", async () => {
		const Place = await MakeCommunity();
		const Author = await MakeMember(Place.Id), Blocker = await MakeMember(Place.Id), Blocked = await MakeMember(Place.Id);
		const Post = await MakePost(Author, Place.Id);
		await AddComment(Author, Post.Id, { Body: "One" });
		await AddComment(Blocker, Post.Id, { Body: "Two" });
		await Db.insert(Tables.Blocks).values({ BlockerId: Blocker.Id, BlockedId: Blocked.Id });
		expect((await LoadDiscussion(Blocked, Post.Id)).Total).toBe(1);
		expect((await GetPost(Blocked, Post.Id)).View.CommentCount).toBe(1);
		expect((await GetPost(Author, Post.Id)).View.CommentCount).toBe(2);
	});
	it("sends a newcomer to the question that asks who is here", async () => {
		const Place = await MakeCommunity();
		const Founder = await MakeMember(Place.Id, "owner"), Newcomer = await MakeMember(Place.Id);
		expect(await LoadArrival(Newcomer, Place.Id)).toMatchObject({ Id: Place.Id, HelloId: null });
		const Hello = await MakePost(Founder, Place.Id, { Title: "Who is here?", Category: "question" });
		expect((await LoadArrival(Newcomer, Place.Id))!.HelloId).toBe(Hello.Id);
		await AddComment(Newcomer, Hello.Id, { Body: "Hello, third floor" });
		expect(await LoadArrival(Newcomer, Place.Id)).toBeNull();
	});
});

describe("after leaving a community", () => {
	it("lets people open, edit, and delete what they wrote, and nothing else", async () => {
		const Place = await MakeCommunity({ Privacy: "private" });
		const Left = await MakeMember(Place.Id), Other = await MakeMember(Place.Id), Staff = await MakeMember(Place.Id, "admin");
		const Mine = await CreatePost(Left, { Kind: "post", CommunityId: Place.Id, Title: "My old post" });
		const Theirs = await MakePost(Other, Place.Id, { Title: "Their post" });
		const Notice = await MakePost(Left, Place.Id, { Title: "Notice", IsOfficial: true });
		await AddComment(Other, Mine.Id, { Body: "A neighbor's secret" });
		const Own = await AddComment(Left, Theirs.Id, { Body: "My comment" });
		await Leave(Left, Place.Id);
		expect((await GetPost(Left, Mine.Id)).View).toMatchObject({ IsMine: true, HasLeft: true, CanEdit: true, CanModerate: false });
		expect(JSON.stringify(await LoadDiscussion(Left, Mine.Id))).not.toContain("secret");
		expect(await LoadDiscussion(Left, Mine.Id)).toMatchObject({ CanWrite: false, HasLeft: true, Total: 0 });
		for (const Id of [Theirs.Id, Notice.Id]) await expect(GetPost(Left, Id)).rejects.toMatchObject({ Code: "not_found" });
		await expect(AddComment(Left, Mine.Id, { Body: "Hi" })).rejects.toMatchObject({ Code: "forbidden" });
		await EditPost(Left, Mine.Id, { Title: "Corrected" });
		expect((await GetPost(Other, Mine.Id)).View.Title).toBe("Corrected");
		await EditComment(Left, Own.Id, "Changed");
		const Before = await ListLeftBehind(Left);
		expect(Before.Posts.map((Item) => Item.Title)).toEqual(["Corrected"]);
		expect(Before.Comments.map((Item) => Item.Body)).toEqual(["Changed"]);
		await DeleteComment(Left, Own.Id);
		await DeletePost(Left, Mine.Id);
		await expect(GetPost(Staff, Mine.Id)).rejects.toMatchObject({ Code: "not_found" });
		expect(await ListLeftBehind(Left)).toEqual({ Posts: [], Comments: [] });
		expect(await ListLeftBehind(Other)).toEqual({ Posts: [], Comments: [] });
	});
});

describe("writing", () => {
	it("knows where a person may not post before they write", async () => {
		const [Open, Closed, Strict] = [await MakeCommunity(), await MakeCommunity(), await MakeCommunity({ RequiresVerification: true })];
		const Person = await MakeMember(Open.Id);
		await Join(Person, Closed.Id, "member", { RestrictedUntil: Ago(-24) });
		await Join(Person, Strict.Id);
		expect(Object.fromEntries(await ListPostingLimits(Person))).toEqual({ [Closed.Id]: "restricted", [Strict.Id]: "unverified" });
	});
	it("marks only text in the other language", () => {
		expect(LangOf("Kontajnery na papier sú stále plné", "en")).toBe("sk");
		expect(LangOf("The paper containers are still full", "sk")).toBe("en");
		expect(LangOf("The paper containers are still full", "en")).toBeUndefined();
		expect(LangOf("12", "sk")).toBeUndefined();
	});
});
