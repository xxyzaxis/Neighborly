import { and, eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";

import { Db, Tables } from "@/server/db";
import type { AppError } from "@/server/errors";
import { ReadMedia } from "@/server/media";
import { AnswerRequest, ClearThread, DeleteMessage, ListConversations, MarkThreadRead, MuteThread, PurgeClearedMessages, ReadThread, SendMessage, StartConversation } from "@/server/services/messages";
import type { Viewer } from "@/server/session";
import { CountUnread } from "@/server/shell";

import { Join, MakeCommunity, MakeMember, MakeUser } from "../support/factory";

let Home: string;
let Ana: Viewer;
let Ben: Viewer;
beforeEach(async () => {
	Home = (await MakeCommunity()).Id;
	Ana = await MakeMember(Home);
	Ben = await MakeMember(Home);
});

const Start = (From: Viewer, To: Viewer, Extra: object = {}) => StartConversation(From, { UserId: To.Id, Body: "Hello", ...Extra });
const Send = (From: Viewer, ConversationId: string, Body = "More", Id = crypto.randomUUID()) => SendMessage(From, { ConversationId, Body, Id });
const Allow = (Person: Viewer, AllowMessages: string) => Db.update(Tables.Profiles).set({ AllowMessages }).where(eq(Tables.Profiles.UserId, Person.Id));
const MakeListing = async (Seller: Viewer, Status: "available" | "sold" = "available") => (await Db.insert(Tables.Listings).values({ CommunityId: Home, SellerId: Seller.Id, Type: "sale", Title: "Desk lamp", Category: "home", Status, ExpiresAt: new Date(Date.now() + 86_400_000) }).returning())[0]!.Id;
const MakePhoto = async (Owner: Viewer) => (await Db.insert(Tables.Media).values({ OwnerId: Owner.Id, Key: `${crypto.randomUUID()}.webp`, Mime: "image/webp", Bytes: 1 }).returning())[0]!.Id;

describe("who may write to whom", () => {
	it("lets neighbors write directly and reuses one conversation per pair", async () => {
		const { ConversationId } = await Start(Ana, Ben);
		expect((await Start(Ben, Ana)).ConversationId).toBe(ConversationId);
		const Thread = await ReadThread(Ben, ConversationId);
		expect(Thread.State).toBe("accepted");
		expect(Thread.Messages.map((Item) => Item.IsMine)).toEqual([false, true]);
	});

	it("turns messages from strangers into requests with a small limit", async () => {
		const Stranger = await MakeUser();
		const { ConversationId } = await Start(Stranger, Ben);
		expect((await ReadThread(Ben, ConversationId)).State).toBe("request");
		await Send(Stranger, ConversationId);
		await Send(Stranger, ConversationId);
		await expect(Send(Stranger, ConversationId)).rejects.toThrow("accept your request");
		await expect(SendMessage(Stranger, { ConversationId, Id: crypto.randomUUID(), Body: "", MediaId: await MakePhoto(Stranger) })).rejects.toThrow("photos once they accept");
		await AnswerRequest(Ben, ConversationId, true);
		await Send(Stranger, ConversationId);
		expect((await ReadThread(Stranger, ConversationId)).Messages).toHaveLength(4);
	});

	it("honors every AllowMessages choice", async () => {
		const Stranger = await MakeUser();
		await Allow(Ben, "everyone");
		expect((await ReadThread(Ben, (await Start(Stranger, Ben)).ConversationId)).State).toBe("accepted");
		await Allow(Ben, "requests");
		expect((await ReadThread(Ben, (await Start(Ana, Ben)).ConversationId)).State).toBe("request");
		const Cal = await MakeMember(Home, "member");
		await Allow(Cal, "nobody");
		await expect(Start(Ana, Cal)).rejects.toMatchObject({ Code: "forbidden" });
		const Reply = await Start(Ana, Cal, { Context: { ListingId: await MakeListing(Cal) } });
		expect((await ReadThread(Cal, Reply.ConversationId)).State).toBe("accepted");
		await expect(Start(Ben, Cal, { Context: { ListingId: await MakeListing(Cal, "sold") } })).rejects.toMatchObject({ Code: "forbidden" });
	});

	it("does not accept someone else's listing or a listing from another community as an excuse", async () => {
		const Cal = await MakeMember(Home, "member");
		await Allow(Cal, "nobody");
		await expect(Start(Ana, Cal, { Context: { ListingId: await MakeListing(Ben) } })).rejects.toMatchObject({ Code: "not_found" });
		await expect(Start(await MakeUser(), Cal, { Context: { ListingId: await MakeListing(Cal) } })).rejects.toMatchObject({ Code: "not_found" });
	});

	const Attempt = (Work: Promise<unknown>) => Work.then(() => "ok", (Caught: AppError) => [Caught.Code, Caught.message]);
	const Shown = ({ Id: _Id, Messages, ...View }: Awaited<ReturnType<typeof ReadThread>>, Partner: Viewer) => ({ ...View, Person: View.Person?.Id === Partner.Id, Messages: Messages.map(({ Id: _Unused, CreatedAt: _At, ...Item }) => Item) });

	it("shows the sender of a declined request exactly what a waiting sender sees", async () => {
		const Story = async (IsDeclined: boolean) => {
			const [Stranger, Receiver] = [await MakeUser(), await MakeMember(Home)];
			const { ConversationId } = await Start(Stranger, Receiver);
			if (IsDeclined) await AnswerRequest(Receiver, ConversationId, false);
			const Photo = await MakePhoto(Stranger);
			const Steps = [
				Shown(await ReadThread(Stranger, ConversationId), Receiver),
				await Attempt(Send(Stranger, ConversationId, "Hello?")),
				await Attempt(SendMessage(Stranger, { ConversationId, Id: crypto.randomUUID(), Body: "", MediaId: Photo })),
				(await Start(Stranger, Receiver, { Body: "Again" })).ConversationId === ConversationId,
				await Attempt(Send(Stranger, ConversationId, "One too many")),
				await Attempt(Start(Stranger, Receiver)),
				Shown(await ReadThread(Stranger, ConversationId), Receiver),
				(await ListConversations(Stranger)).Items.map((Item) => [Item.PersonId === Receiver.Id, Item.Preview, Item.IsMine]),
				await Db.$count(Tables.Notifications, eq(Tables.Notifications.UserId, Stranger.Id)),
			];
			return { Steps, Receiver, ConversationId };
		};
		const [Waiting, Declined] = [await Story(false), await Story(true)];
		expect(Declined.Steps).toEqual(Waiting.Steps);
		expect((await ListConversations(Declined.Receiver, "requests")).Items).toHaveLength(0);
		expect((await CountUnread(Declined.Receiver.Id)).Messages).toBe(0);
		expect((await ReadThread(Declined.Receiver, Declined.ConversationId)).Messages.map((Item) => Item.Body)).toEqual(["Hello"]);
		expect(await Db.$count(Tables.Notifications, eq(Tables.Notifications.UserId, Declined.Receiver.Id))).toBe(1);
	});

	it("never delivers what was written while blocked, and does not tell the sender", async () => {
		const Story = async (IsBlocked: boolean) => {
			const [Sender, Receiver] = [await MakeMember(Home), await MakeMember(Home)];
			const { ConversationId } = await Start(Sender, Receiver);
			await Send(Receiver, ConversationId, "Hi");
			if (IsBlocked) await Db.insert(Tables.Blocks).values({ BlockerId: Receiver.Id, BlockedId: Sender.Id });
			const Steps = [
				(await CountUnread(Sender.Id)).Messages,
				await Attempt(Send(Sender, ConversationId, "Are you there?")),
				(await Start(Sender, Receiver, { Body: "Answer me" })).ConversationId === ConversationId,
				(await Start(Sender, Receiver, { Body: "Lamp?", Context: { ListingId: await MakeListing(Sender) } })).ConversationId === ConversationId,
				Shown(await ReadThread(Sender, ConversationId), Receiver),
				(await ListConversations(Sender)).Items.map((Item) => [Item.Preview, Item.Image, Item.IsMine]),
			];
			return { Steps, Sender, Receiver, ConversationId };
		};
		const [Free, Blocked] = [await Story(false), await Story(true)];
		expect(Blocked.Steps).toEqual(Free.Steps);
		expect((await ListConversations(Blocked.Receiver)).Items).toHaveLength(0);
		await Db.delete(Tables.Blocks).where(eq(Tables.Blocks.BlockerId, Blocked.Receiver.Id));
		expect((await ListConversations(Blocked.Receiver)).Items.map((Item) => Item.Preview)).toEqual(["Hi"]);
		expect((await CountUnread(Blocked.Receiver.Id)).Messages).toBe(0);
		await Send(Blocked.Receiver, Blocked.ConversationId, "Back again");
		expect((await ReadThread(Blocked.Receiver, Blocked.ConversationId)).Messages.map((Item) => Item.Body)).toEqual(["Hello", "Hi", "Back again"]);
		expect((await ReadThread(Blocked.Sender, Blocked.ConversationId)).Messages.filter((Item) => Item.IsSeen).map((Item) => Item.Body)).toEqual(["Hello"]);
	});

	describe("a declined request", () => {
		const Decline = async (Count = 1) => {
			const [Stranger, Receiver] = [await MakeUser(), await MakeMember(Home)];
			const { ConversationId } = await Start(Stranger, Receiver);
			await AnswerRequest(Receiver, ConversationId, false);
			for (let Sent = 1; Sent < Count; Sent++) await Send(Stranger, ConversationId, `Unseen ${Sent}`);
			return { Stranger, Receiver, ConversationId };
		};
		const Bodies = async (Reader: Viewer, ConversationId: string) => (await ReadThread(Reader, ConversationId)).Messages.map((Item) => Item.Body);

		it("is lifted when both later share a community, without the earlier unseen messages", async () => {
			for (const Write of [(From: Viewer, To: Viewer, _Id: string) => Start(From, To, { Body: "We are neighbors now" }), (From: Viewer, _To: Viewer, Id: string) => Send(From, Id, "We are neighbors now")]) {
				const { Stranger, Receiver, ConversationId } = await Decline(3);
				await expect(Write(Stranger, Receiver, ConversationId)).rejects.toThrow("accept your request");
				await Join(Stranger, Home);
				expect((await ReadThread(Stranger, ConversationId)).IsPending).toBe(false);
				expect((await ListConversations(Receiver)).Items).toHaveLength(0);
				await Write(Stranger, Receiver, ConversationId);
				expect((await ListConversations(Receiver)).Items.map((Item) => Item.Preview)).toEqual(["We are neighbors now"]);
				expect(await Bodies(Receiver, ConversationId)).toEqual(["Hello", "We are neighbors now"]);
				expect((await CountUnread(Receiver.Id)).Messages).toBe(1);
			}
		});

		it("comes back as a request for someone who takes no messages", async () => {
			const { Stranger, Receiver, ConversationId } = await Decline(3);
			await Allow(Receiver, "nobody");
			await Join(Stranger, Home);
			await Start(Stranger, Receiver, { Body: "Again" });
			expect((await ListConversations(Receiver, "requests")).Items.map((Item) => Item.Id)).toEqual([ConversationId]);
			expect((await ReadThread(Stranger, ConversationId)).IsPending).toBe(true);
		});

		it("is lifted when the person who declined writes first, in any conversation", async () => {
			const { Stranger, Receiver, ConversationId } = await Decline(2);
			const Lamp = { ListingId: await MakeListing(Receiver) };
			const Second = await Start(Receiver, Stranger, { Body: "About the lamp", Context: Lamp }).catch(() => Start(Receiver, Stranger, { Body: "About the lamp" }));
			expect(Second.ConversationId).not.toBe(ConversationId);
			await Send(Stranger, ConversationId, "Thank you");
			expect(await Bodies(Receiver, ConversationId)).toEqual(["Hello", "Thank you"]);
		});

		it("stays when they already shared a community at the time", async () => {
			const Receiver = await MakeMember(Home);
			await Allow(Receiver, "requests");
			const { ConversationId } = await Start(Ana, Receiver);
			await AnswerRequest(Receiver, ConversationId, false);
			await Send(Ana, ConversationId, "Hello?");
			expect(await Bodies(Receiver, ConversationId)).toEqual(["Hello"]);
			expect((await ReadThread(Ana, ConversationId)).IsPending).toBe(true);
		});

		it("does not get past a block", async () => {
			const { Stranger, Receiver, ConversationId } = await Decline(1);
			await Db.insert(Tables.Blocks).values({ BlockerId: Receiver.Id, BlockedId: Stranger.Id });
			await Join(Stranger, Home);
			await Send(Stranger, ConversationId, "Hello?");
			expect(await Bodies(Receiver, ConversationId)).toEqual(["Hello"]);
			expect((await CountUnread(Receiver.Id)).Messages).toBe(0);
		});
	});

	it("keeps an old conversation usable after a request about something else was declined", async () => {
		const { ConversationId } = await Start(Ana, Ben);
		await Send(Ben, ConversationId, "Hi");
		await Allow(Ben, "requests");
		const [Room] = await Db.insert(Tables.Conversations).values({ PairKey: crypto.randomUUID() }).returning();
		await Db.insert(Tables.ConversationMembers).values([{ ConversationId: Room!.Id, UserId: Ana.Id }, { ConversationId: Room!.Id, UserId: Ben.Id, State: "declined" }]);
		await Start(Ana, Ben, { Body: "Still here" });
		expect((await ReadThread(Ben, ConversationId)).Messages.map((Item) => Item.Body)).toEqual(["Hello", "Hi", "Still here"]);
	});

	it("separates blocked people in both directions", async () => {
		const { ConversationId } = await Start(Ana, Ben);
		await Db.insert(Tables.Blocks).values({ BlockerId: Ben.Id, BlockedId: Ana.Id });
		await Send(Ana, ConversationId, "Into silence");
		await expect(Send(Ben, ConversationId)).rejects.toMatchObject({ Code: "forbidden" });
		await expect(Start(Ben, Ana)).rejects.toMatchObject({ Code: "forbidden" });
		expect((await ListConversations(Ben)).Items).toHaveLength(0);
		expect((await CountUnread(Ben.Id)).Messages).toBe(0);
		expect((await ReadThread(Ana, ConversationId)).Closed).toBeNull();
		expect((await ReadThread(Ben, ConversationId)).Messages.map((Item) => Item.Body)).toEqual(["Hello"]);
		expect((await ReadThread(Ben, ConversationId)).Closed).toBe("blocked");
	});

	it("refuses suspended and unconfirmed people, and writing to yourself", async () => {
		await expect(Start({ ...Ana, SuspendedUntil: new Date(Date.now() + 1000) }, Ben)).rejects.toMatchObject({ Code: "forbidden" });
		await expect(Start({ ...Ana, EmailVerified: false }, Ben)).rejects.toMatchObject({ Code: "forbidden" });
		await expect(Start(Ana, Ana)).rejects.toThrow("yourself");
	});

	it("limits first contacts more strictly than replies", async () => {
		const Spammer = await MakeUser();
		for (let Position = 0; Position < 8; Position++) await Start(Spammer, await MakeUser());
		await expect(Start(Spammer, await MakeUser())).rejects.toMatchObject({ Code: "rate_limited" });
	});
});

describe("one conversation per pair and subject", () => {
	const Subjects = async (Person: Viewer) => (await ListConversations(Person)).Items.map((Item) => Item.Subject).sort();

	it("keeps each listing and the general chat apart", async () => {
		const [Mine, Theirs] = [await MakeListing(Ana), await MakeListing(Ben)];
		await Db.update(Tables.Listings).set({ Title: "Clothes" }).where(eq(Tables.Listings.Id, Mine));
		const Clothes = await Start(Ben, Ana, { Context: { ListingId: Mine } });
		const Lamp = await Start(Ana, Ben, { Context: { ListingId: Theirs } });
		const General = await Start(Ana, Ben);
		expect(new Set([Clothes, Lamp, General].map((Item) => Item.ConversationId)).size).toBe(3);
		expect((await Start(Ana, Ben, { Context: { ListingId: Theirs } })).ConversationId).toBe(Lamp.ConversationId);
		expect((await ReadThread(Ana, Clothes.ConversationId)).Subject?.Title).toBe("Clothes");
		expect((await ReadThread(Ana, Lamp.ConversationId)).Subject?.Title).toBe("Desk lamp");
		expect((await ReadThread(Ana, General.ConversationId)).Subject).toBeNull();
		expect(await Subjects(Ben)).toEqual(["Clothes", "Desk lamp", null]);
	});

	it("does not split a subject when both write first at once", async () => {
		const Context = { ListingId: await MakeListing(Ben) };
		const [First, Second] = await Promise.all([Start(Ana, Ben, { Context }), Start(Ben, Ana, { Context })]);
		expect(First.ConversationId).toBe(Second.ConversationId);
	});

	it("does not let a new subject get around a refusal or the limit for requests", async () => {
		await Allow(Ben, "requests");
		await Start(Ana, Ben);
		const First = await Start(Ana, Ben, { Context: { ListingId: await MakeListing(Ana) } });
		await Start(Ana, Ben, { Context: { ListingId: await MakeListing(Ana) } });
		await expect(Start(Ana, Ben, { Context: { ListingId: await MakeListing(Ana) } })).rejects.toThrow("accept your request");
		await AnswerRequest(Ben, First.ConversationId, false);
		await expect(Start(Ana, Ben)).rejects.toThrow("accept your request");
		await expect(Start(Ana, Ben, { Context: { ListingId: await MakeListing(Ana) } })).rejects.toThrow("accept your request");
	});

	it("puts a new subject after a refusal into silence", async () => {
		await Allow(Ben, "requests");
		await AnswerRequest(Ben, (await Start(Ana, Ben)).ConversationId, false);
		const Other = await Start(Ana, Ben, { Context: { ListingId: await MakeListing(Ana) } });
		expect((await ReadThread(Ana, Other.ConversationId)).IsPending).toBe(true);
		expect((await ReadThread(Ben, Other.ConversationId)).Messages).toEqual([]);
		expect((await ListConversations(Ben, "requests")).Items).toEqual([]);
		const Invited = await Start(Ana, Ben, { Context: { ListingId: await MakeListing(Ben) } });
		expect((await ListConversations(Ben, "requests")).Items.map((Item) => Item.Id)).toEqual([Invited.ConversationId]);
	});

	it("lets someone who wrote back be reached about something else", async () => {
		await Allow(Ben, "nobody");
		const Lamp = await Start(Ana, Ben, { Context: { ListingId: await MakeListing(Ben) } });
		await expect(Start(Ana, Ben)).rejects.toMatchObject({ Code: "forbidden" });
		await Send(Ben, Lamp.ConversationId);
		expect((await ReadThread(Ben, (await Start(Ana, Ben)).ConversationId)).State).toBe("accepted");
	});
});

describe("inside a conversation", () => {
	it("is invisible to outsiders", async () => {
		const { ConversationId } = await Start(Ana, Ben);
		const Outsider = await MakeMember(Home);
		for (const Attempt of [() => ReadThread(Outsider, ConversationId), () => Send(Outsider, ConversationId), () => ClearThread(Outsider, ConversationId), () => MuteThread(Outsider, ConversationId, true), () => AnswerRequest(Outsider, ConversationId, true)]) await expect(Attempt()).rejects.toMatchObject({ Code: "not_found" });
		const Message = (await ReadThread(Ana, ConversationId)).Messages[0]!;
		await expect(DeleteMessage(Ben, Message.Id)).rejects.toMatchObject({ Code: "not_found" });
		await expect(ReadThread(Ana, "nonsense")).rejects.toMatchObject({ Code: "not_found" });
	});

	it("sends a retried message once", async () => {
		const { ConversationId } = await Start(Ana, Ben);
		const Id = crypto.randomUUID();
		await Promise.all([Send(Ana, ConversationId, "Once", Id), Send(Ana, ConversationId, "Once", Id)]);
		await Send(Ana, ConversationId, "Once", Id);
		expect((await ReadThread(Ben, ConversationId)).Messages.filter((Item) => Item.Body === "Once")).toHaveLength(1);
		await expect(Send(Ben, ConversationId, "Taken", Id)).rejects.toMatchObject({ Code: "conflict" });
	});

	it("shows read status only when both people allow it", async () => {
		const { ConversationId } = await Start(Ana, Ben);
		const Message = (await ReadThread(Ben, ConversationId)).Messages[0]!;
		expect((await CountUnread(Ben.Id)).Messages).toBe(1);
		await MarkThreadRead(Ben, ConversationId, Message.Id);
		expect((await CountUnread(Ben.Id)).Messages).toBe(0);
		expect((await ReadThread(Ana, ConversationId)).Messages[0]!.IsSeen).toBe(true);
		for (const Person of [Ana, Ben]) {
			await Db.update(Tables.Profiles).set({ ShowReadStatus: false }).where(eq(Tables.Profiles.UserId, Person.Id));
			expect((await ReadThread(Ana, ConversationId)).Messages[0]!.IsSeen).toBe(false);
			await Db.update(Tables.Profiles).set({ ShowReadStatus: true }).where(eq(Tables.Profiles.UserId, Person.Id));
		}
	});

	it("pages upward without gaps or repeats", async () => {
		const { ConversationId } = await Start(Ana, Ben);
		for (let Position = 0; Position < 35; Position++) {
			await Send(Ana, ConversationId, `Note ${Position}`);
			await Db.delete(Tables.RateLimits);
		}
		const Latest = await ReadThread(Ben, ConversationId);
		const Older = await ReadThread(Ben, ConversationId, Latest.Messages[0]!.Id);
		expect([Latest.Messages.length, Latest.HasOlder, Older.Messages.length, Older.HasOlder]).toEqual([30, true, 6, false]);
		expect([...Older.Messages, ...Latest.Messages].map((Item) => Item.Body)).toEqual(["Hello", ...Array.from({ length: 35 }, (_Unused, Position) => `Note ${Position}`)]);
	});

	it("clears for one person only, and purges once both have cleared", async () => {
		const { ConversationId } = await Start(Ana, Ben);
		await ClearThread(Ben, ConversationId);
		expect((await ReadThread(Ben, ConversationId)).Messages).toHaveLength(0);
		expect((await ListConversations(Ben)).Items).toHaveLength(0);
		expect((await ReadThread(Ana, ConversationId)).Messages).toHaveLength(1);
		await PurgeClearedMessages();
		expect((await ReadThread(Ana, ConversationId)).Messages).toHaveLength(1);
		await Send(Ana, ConversationId, "After");
		expect((await ListConversations(Ben)).Items[0]!.Preview).toBe("After");
		await ClearThread(Ana, ConversationId);
		await ClearThread(Ben, ConversationId);
		await PurgeClearedMessages();
		expect(await Db.$count(Tables.Messages, eq(Tables.Messages.ConversationId, ConversationId))).toBe(0);
	});

	it("deletes the text, but keeps evidence of a reported message out of sight", async () => {
		const { ConversationId } = await Start(Ana, Ben);
		await Send(Ana, ConversationId, "Secret");
		const [First, Second] = (await ReadThread(Ana, ConversationId)).Messages;
		await Db.insert(Tables.Reports).values({ MessageId: Second!.Id, ReporterId: Ben.Id, TargetUserId: Ana.Id, Reason: "harassment" });
		await DeleteMessage(Ana, First!.Id);
		await DeleteMessage(Ana, Second!.Id);
		expect((await ReadThread(Ben, ConversationId)).Messages.map((Item) => [Item.IsDeleted, Item.Body])).toEqual([[true, ""], [true, ""]]);
		const Stored = await Db.select().from(Tables.Messages).where(eq(Tables.Messages.ConversationId, ConversationId)).orderBy(Tables.Messages.CreatedAt);
		expect(Stored.map((Row) => Row.Body)).toEqual(["", "Secret"]);
	});

	it("scopes photos to the conversation", async () => {
		const { ConversationId } = await Start(Ana, Ben);
		const MediaId = await MakePhoto(Ana);
		await expect(SendMessage(Ben, { ConversationId, Id: crypto.randomUUID(), Body: "", MediaId })).rejects.toThrow("no longer available");
		await SendMessage(Ana, { ConversationId, Id: crypto.randomUUID(), Body: "", MediaId });
		const [Row] = await Db.select().from(Tables.Media).where(eq(Tables.Media.Id, MediaId));
		expect([Row!.Scope, Row!.ScopeId]).toEqual(["conversation", ConversationId]);
		expect(await ReadMedia(MediaId, await MakeMember(Home), null)).toBeNull();
		await DeleteMessage(Ana, (await ReadThread(Ana, ConversationId)).Messages.at(-1)!.Id);
		expect(await Db.$count(Tables.Media, eq(Tables.Media.Id, MediaId))).toBe(0);
	});

	it("notifies once per unread conversation, never with the text, and not when muted", async () => {
		const { ConversationId } = await Start(Ana, Ben, { Body: "Private words" });
		await Send(Ana, ConversationId);
		const Mine = and(eq(Tables.Notifications.UserId, Ben.Id), eq(Tables.Notifications.Kind, "message"));
		const Rows = await Db.select().from(Tables.Notifications).where(Mine);
		expect(Rows).toHaveLength(1);
		expect(JSON.stringify(Rows)).not.toContain("Private words");
		await MarkThreadRead(Ben, ConversationId, (await ReadThread(Ben, ConversationId)).Messages.at(-1)!.Id);
		await MuteThread(Ben, ConversationId, true);
		await Send(Ana, ConversationId);
		expect(await Db.$count(Tables.Notifications, Mine)).toBe(1);
		expect((await CountUnread(Ben.Id)).Messages).toBe(0);
		expect((await ListConversations(Ben, "unread")).Items).toHaveLength(1);
	});

	it("hides the subject from someone who left its community", async () => {
		const ListingId = await MakeListing(Ben);
		const { ConversationId } = await Start(Ana, Ben, { Context: { ListingId } });
		expect((await ReadThread(Ana, ConversationId)).Subject?.Title).toBe("Desk lamp");
		expect((await ListConversations(Ana)).Items[0]!.Subject).toBe("Desk lamp");
		await Db.delete(Tables.Memberships).where(eq(Tables.Memberships.UserId, Ana.Id));
		expect((await ReadThread(Ana, ConversationId)).Subject).toBeNull();
		expect((await ListConversations(Ana)).Items[0]!.Subject).toBeNull();
	});

	it("survives an account that no longer exists", async () => {
		const { ConversationId } = await Start(Ana, Ben);
		await Db.delete(Tables.user).where(eq(Tables.user.id, Ana.Id));
		const Thread = await ReadThread(Ben, ConversationId);
		expect([Thread.Person, Thread.Closed, Thread.Messages.length]).toEqual([null, "left", 1]);
		expect((await ListConversations(Ben)).Items[0]!.Name).toBeNull();
		await expect(Send(Ben, ConversationId)).rejects.toMatchObject({ Code: "not_found" });
	});
});
