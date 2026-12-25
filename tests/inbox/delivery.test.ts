import { eq, sql } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { MakeT } from "@/i18n";
import { Db, Tables } from "@/server/db";
import { QueueEmail } from "@/server/email";
import { Env } from "@/server/env";
import { Notify } from "@/server/notify";
import { ApplyUnsubscribe, DeliverNotifications, ReadUnsubscribe, SendEmails, UnsubscribeUrl } from "@/server/services/delivery";
import { BuildDigest, ComposeDigestEmail, SendDigests } from "@/server/services/digest";
import { ListNotifications, MarkAllRead, MarkOpened, ReadPreferences, RemovePushSubscription, SavePreference, SavePushSubscription, SetNotificationRead } from "@/server/services/notifications";
import { MarkAnnouncement } from "@/server/services/posts";
import type { Viewer } from "@/server/session";
import { CountUnread } from "@/server/shell";

import { MakeCommunity, MakeMember, MakePost, MakeUser } from "../support/factory";

const Sent = vi.hoisted(() => ({ Push: [] as { Endpoint: string; Payload: string }[], PushStatus: 0, Mail: [] as Record<string, unknown>[], MailError: null as object | null }));
vi.mock("web-push", () => {
	class WebPushError extends Error {
		constructor(public statusCode: number) {
			super("push");
		}
	}
	const sendNotification = async (Device: { endpoint: string }, Payload: string) => {
		if (Sent.PushStatus) throw new WebPushError(Sent.PushStatus);
		Sent.Push.push({ Endpoint: Device.endpoint, Payload });
	};
	return { sendNotification, WebPushError };
});
vi.mock("nodemailer", () => ({ default: { createTransport: () => ({ sendMail: async (Mail: Record<string, unknown>) => {
	if (Sent.MailError) throw Sent.MailError;
	Sent.Mail.push(Mail);
} }) } }));

const Device = (Name: string) => ({ endpoint: `https://fcm.googleapis.com/fcm/send/${Name}`, keys: { p256dh: "B".repeat(87), auth: "a".repeat(22) } });
const Mutable = Env as Record<string, unknown>;
const Row = async (UserId: string) => (await Db.select().from(Tables.Notifications).where(eq(Tables.Notifications.UserId, UserId)))[0]!;
let Person: Viewer;
let Home: string;

beforeEach(async () => {
	await Db.execute(sql`truncate email_outbox, notifications, push_subscriptions`);
	Object.assign(Sent, { Push: [], PushStatus: 0, Mail: [], MailError: null });
	Object.assign(Mutable, { VAPID_PUBLIC_KEY: "public", VAPID_PRIVATE_KEY: "private", SMTP_URL: undefined });
	Home = (await MakeCommunity({ Name: "Lipová" })).Id;
	Person = await MakeMember(Home);
});

describe("notifications", () => {
	it("follows the preferences of each person", async () => {
		await SavePreference(Person.Id, { Kind: "reply", Channel: "InApp", IsOn: false });
		await SavePreference(Person.Id, { Kind: "reply", Channel: "Push", IsOn: true });
		await Notify([Person.Id], { Kind: "reply", Template: "Hidden", Href: "/p/1" });
		expect((await ListNotifications(Person)).Items).toHaveLength(0);
		expect((await CountUnread(Person.Id)).Notifications).toBe(0);
		await SavePushSubscription(Person, Device("a"));
		await DeliverNotifications();
		expect(Sent.Push).toHaveLength(1);
		await SavePreference(Person.Id, { Kind: "reply", Channel: "Push", IsOn: false });
		await Notify([Person.Id], { Kind: "reply", Template: "Nothing", Href: "/p/1" });
		expect(await Db.$count(Tables.Notifications)).toBe(1);
	});

	it("keeps moderation decisions in the app no matter what", async () => {
		await expect(SavePreference(Person.Id, { Kind: "moderation", Channel: "InApp", IsOn: false })).rejects.toThrow("always appear");
		expect((await ReadPreferences(Person)).Kinds.find((Item) => Item.Kind === "moderation")!.InApp).toBe(true);
	});

	it("filters, pages, and marks only your own as read", async () => {
		for (let Position = 0; Position < 33; Position++) await Notify([Person.Id], { Kind: Position % 2 ? "event" : "reply", Template: `Item ${Position}`, Href: "/home" });
		const First = await ListNotifications(Person);
		const Second = await ListNotifications(Person, "all", First.Items.at(-1)!.Id);
		expect([First.Items.length, First.HasMore, Second.Items.length, Second.HasMore]).toEqual([30, true, 3, false]);
		expect((await ListNotifications(Person, "events")).Items.every((Item) => Item.Kind === "event")).toBe(true);
		const Outsider = await MakeUser();
		await SetNotificationRead(Outsider, First.Items[0]!.Id, true);
		await MarkAllRead(Outsider);
		expect((await CountUnread(Person.Id)).Notifications).toBe(33);
		await SetNotificationRead(Person, First.Items[0]!.Id, true);
		expect((await ListNotifications(Person, "unread")).Items[0]!.Id).toBe(First.Items[1]!.Id);
		await MarkAllRead(Person);
		expect((await CountUnread(Person.Id)).Notifications).toBe(0);
	});

	it("clears what a person has opened themselves, by its address or its subject", async () => {
		const Author = await MakeMember(Home);
		const [Listing] = await Db.insert(Tables.Listings).values({ CommunityId: Home, SellerId: Author.Id, Type: "sale", Title: "Lamp", Category: "home", ExpiresAt: new Date(Date.now() + 86_400_000) }).returning();
		const Post = await MakePost(Author, Home, { ListingId: Listing!.Id });
		const Notice = await MakePost(Author, Home, { IsOfficial: true });
		const Other = await MakeMember(Home);
		const Unread = async (Who = Person) => (await ListNotifications(Who, "unread")).Items.map((Item) => Item.Template).sort();
		const Send = (Template: string, Href: string) => Notify([Person.Id, Other.Id], { Kind: "reply", Template, Href });
		await Send("Comment", `/market/${Listing!.Id}?comment=${crypto.randomUUID()}#comment-1`);
		await Send("Mention", `/p/${Post.Id}`);
		await Send("Official", `/p/${Notice.Id}`);
		await Send("Reports", "/c/lipova/manage/moderation");
		await Send("Appeals", "/c/lipova/manage/moderation?view=appeals");
		await MarkOpened(Person, `/market/${Listing!.Id}`);
		expect(await Unread()).toEqual(["Appeals", "Official", "Reports"]);
		await MarkAnnouncement(Person, Notice.Id, true);
		expect(await Unread()).toEqual(["Appeals", "Reports"]);
		await MarkOpened(Person, "/c/lipova/manage/moderation");
		expect(await Unread()).toEqual(["Appeals"]);
		await MarkOpened(Person, "/c/lipova/manage/moderation?view=appeals");
		expect(await Unread()).toEqual([]);
		expect(await Unread(Other)).toHaveLength(5);
	});

	it("never links outside the app and hides blocked people", async () => {
		const Other = await MakeMember(Home);
		await Notify([Person.Id], { Kind: "reply", Template: "Odd", Href: "//evil.example", ActorId: Other.Id });
		expect((await ListNotifications(Person)).Items[0]!.Href).toBe("/home");
		await Db.insert(Tables.Blocks).values({ BlockerId: Person.Id, BlockedId: Other.Id });
		expect((await ListNotifications(Person)).Items).toHaveLength(0);
	});
});

describe("push", () => {
	it("accepts only known push services", async () => {
		for (const endpoint of ["http://fcm.googleapis.com/x", "https://localhost/x", "https://169.254.169.254/x", "https://fcm.googleapis.com.evil.example/x", "https://fcm.googleapis.com:8443/x"]) await expect(SavePushSubscription(Person, { ...Device("x"), endpoint })).rejects.toThrow();
		await SavePushSubscription(Person, Device("a"));
		const Next = await MakeUser();
		await SavePushSubscription(Next, Device("a"));
		expect((await Db.select().from(Tables.PushSubscriptions)).map((Item) => Item.UserId)).toEqual([Next.Id]);
		await RemovePushSubscription(Device("a").endpoint);
		expect(await Db.$count(Tables.PushSubscriptions)).toBe(0);
	});

	it("sends once, translated, and skips what was already read", async () => {
		await Db.update(Tables.Profiles).set({ Language: "sk" }).where(eq(Tables.Profiles.UserId, Person.Id));
		await SavePushSubscription(Person, Device("a"));
		await Notify([Person.Id], { Kind: "mention", Template: "{name} sent you a message", Params: { name: "Eva" }, Href: "/p/1", CommunityId: Home });
		await DeliverNotifications();
		await DeliverNotifications();
		expect(Sent.Push).toHaveLength(1);
		expect(JSON.parse(Sent.Push[0]!.Payload)).toMatchObject({ Title: "Lipová", Url: "/p/1", Body: MakeT("sk")("{name} sent you a message", { name: "Eva" }) });
		await Notify([Person.Id], { Kind: "mention", Template: "Read", Href: "/p/2" });
		await MarkAllRead(Person);
		await DeliverNotifications();
		expect(Sent.Push).toHaveLength(1);
	});

	it("backs off on trouble, gives up in the end, and forgets dead devices", async () => {
		await SavePushSubscription(Person, Device("a"));
		await Notify([Person.Id], { Kind: "mention", Template: "Hi", Href: "/p/1" });
		Sent.PushStatus = 503;
		await DeliverNotifications();
		expect(await Row(Person.Id)).toMatchObject({ Attempts: 1, DeliveredAt: null });
		await DeliverNotifications();
		expect((await Row(Person.Id)).Attempts).toBe(1);
		for (let Attempt = 0; Attempt < 5; Attempt++) {
			await Db.update(Tables.Notifications).set({ DeliverAfter: null });
			await DeliverNotifications();
		}
		expect((await Row(Person.Id)).DeliveredAt).not.toBeNull();
		await Notify([Person.Id], { Kind: "mention", Template: "Again", Href: "/p/1" });
		Sent.PushStatus = 410;
		await DeliverNotifications();
		expect(await Db.$count(Tables.PushSubscriptions)).toBe(0);
	});

	it("stays quiet without keys", async () => {
		Object.assign(Mutable, { VAPID_PUBLIC_KEY: undefined });
		await expect(SavePushSubscription(Person, Device("a"))).rejects.toThrow("not available");
		await Notify([Person.Id], { Kind: "mention", Template: "Hi", Href: "/p/1" });
		await DeliverNotifications();
		expect((await Row(Person.Id)).DeliveredAt).not.toBeNull();
	});
});

describe("email", () => {
	it("waits before writing, bundles what is waiting, and sends important things at once", async () => {
		await Notify([Person.Id], { Kind: "invitation", Template: "First", Href: "/a" });
		await Notify([Person.Id], { Kind: "business", Template: "Second", Href: "/b" });
		await DeliverNotifications();
		expect(await Db.$count(Tables.EmailOutbox)).toBe(0);
		await Db.execute(sql`update notifications set created_at = now() - interval '20 minutes'`);
		await DeliverNotifications();
		const [Bundle] = await Db.select().from(Tables.EmailOutbox);
		expect(Bundle!.Text).toContain("First");
		expect(Bundle!.Text).toContain("Second");
		await Notify([Person.Id], { Kind: "announcement", Template: "Water is off", Href: "/c", Priority: "urgent" });
		await DeliverNotifications();
		expect((await Db.select().from(Tables.EmailOutbox)).map((Item) => Item.Subject)).toContain("Water is off");
		await DeliverNotifications();
		expect(await Db.$count(Tables.EmailOutbox)).toBe(2);
	});

	it("does not write about read items or to unconfirmed addresses", async () => {
		const Unconfirmed = await MakeUser({ EmailVerified: false });
		await Notify([Person.Id, Unconfirmed.Id], { Kind: "announcement", Template: "News", Href: "/a", Priority: "important" });
		await MarkAllRead(Person);
		await DeliverNotifications();
		expect(await Db.$count(Tables.EmailOutbox)).toBe(0);
	});

	it("keeps mail queued without SMTP, then sends it with a one-click header", async () => {
		await QueueEmail(Person.Id, Person.Email, { Subject: "Hi", Intro: "Hello", UnsubscribeUrl: UnsubscribeUrl(Person.Id, "event") });
		expect(await SendEmails()).toBe(0);
		Mutable.SMTP_URL = "smtp://localhost";
		await Promise.all([SendEmails(), SendEmails()]);
		expect(Sent.Mail).toHaveLength(1);
		expect(Sent.Mail[0]!.headers).toMatchObject({ "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" });
	});

	it("retries later on a temporary failure and stops on a permanent one", async () => {
		await QueueEmail(Person.Id, Person.Email, { Subject: "Hi", Intro: "Hello" });
		Mutable.SMTP_URL = "smtp://localhost";
		Sent.MailError = { responseCode: 451, code: "EENVELOPE" };
		await SendEmails();
		await SendEmails();
		expect((await Db.select().from(Tables.EmailOutbox))[0]).toMatchObject({ Attempts: 1, SentAt: null });
		await Db.update(Tables.EmailOutbox).set({ NextAttemptAt: null });
		Sent.MailError = { responseCode: 550, code: "EENVELOPE" };
		await SendEmails();
		expect((await Db.select().from(Tables.EmailOutbox))[0]).toMatchObject({ Attempts: 6, Error: "EENVELOPE 550" });
	});

	it("unsubscribes only with a valid signature", async () => {
		const Link = new URL(UnsubscribeUrl(Person.Id, "event"));
		expect(await ReadUnsubscribe(Link)).toMatchObject({ UserId: Person.Id, Topic: "event" });
		for (const [Key, Value] of [["t", "all"], ["u", (await MakeUser()).Id], ["s", "x"]] as const) {
			const Forged = new URL(Link);
			Forged.searchParams.set(Key, Value);
			expect(await ReadUnsubscribe(Forged)).toBeNull();
		}
		await ApplyUnsubscribe(Person.Id, "all");
		const Now = await ReadPreferences(Person);
		expect([Now.Digest, Now.Kinds.some((Item) => Item.Email), Now.Kinds.find((Item) => Item.Kind === "event")!.InApp]).toEqual(["off", false, true]);
	});
});

describe("digest", () => {
	const Friday = new Date("2026-07-10T06:00:00Z");
	const Hours = (Amount: number) => new Date(Friday.getTime() + Amount * 3_600_000);
	const Confirm = (Digest: "off" | "daily" | "weekly") => Db.update(Tables.Profiles).set({ Digest, CreatedAt: Hours(-900), Interests: ["pets"] }).where(eq(Tables.Profiles.UserId, Person.Id));

	it("collects what matters and leaves out the rest", async () => {
		const Neighbor = await MakeMember(Home, "admin", { CreatedAt: Hours(-900) });
		const Blocked = await MakeMember(Home, "member", { CreatedAt: Hours(-20) });
		await Db.insert(Tables.Blocks).values({ BlockerId: Person.Id, BlockedId: Blocked.Id });
		const Elsewhere = await MakeCommunity();
		const Official = { Category: "announcement" as const, IsOfficial: true, PublishAt: Hours(-30), LastActivityAt: Hours(-1) };
		await MakePost(Neighbor, Home, { ...Official, Title: "Normal news" });
		const Urgent = await MakePost(Neighbor, Home, { ...Official, Title: "Water off", Priority: "urgent", PublishAt: Hours(-60) });
		await MakePost(Neighbor, Home, { ...Official, Title: "Scheduled", PublishAt: Hours(5) });
		await MakePost(Neighbor, Home, { ...Official, Title: "Removed", RemovedAt: Hours(-1) });
		await MakePost(Neighbor, Home, { ...Official, Title: "Last month", PublishAt: Hours(-500) });
		await MakePost(await MakeUser(), Elsewhere.Id, { ...Official, Title: "Not my community" });
		const Question = await MakePost(Person, Home, { Title: "Who fixes boilers?", Category: "question", PublishAt: Hours(-20), LastActivityAt: Hours(-2) });
		await Db.insert(Tables.Comments).values([{ PostId: Question.Id, AuthorId: Neighbor.Id, Body: "Ask Milan", CreatedAt: Hours(-2), HelpfulCount: 2 }, { PostId: Question.Id, AuthorId: Blocked.Id, Body: "Spam", CreatedAt: Hours(-2), HelpfulCount: 9 }]);
		const Trees = await MakePost(Person, Home, { Title: "Free trees", Category: "marketplace", PublishAt: Hours(-20), LastActivityAt: Hours(-2) });
		await Db.insert(Tables.Comments).values({ PostId: Trees.Id, AuthorId: Neighbor.Id, Body: "I will take them", CreatedAt: Hours(-2) });
		const Event = { CommunityId: Home, OrganizerId: Neighbor.Id, StartsAt: Hours(40), EndsAt: Hours(42) };
		await Db.insert(Tables.Events).values([{ ...Event, Title: "Barbecue" }, { ...Event, Title: "Called off", CancelledAt: Hours(-1) }, { ...Event, Title: "Far away", StartsAt: Hours(900), EndsAt: Hours(901) }]);
		await Db.insert(Tables.HelpRequests).values([{ CommunityId: Home, AuthorId: Neighbor.Id, Title: "Carry a sofa", Category: "carrying", CreatedAt: Hours(-5) }, { CommunityId: Home, AuthorId: Neighbor.Id, Title: "Done already", Category: "carrying", Status: "completed", CreatedAt: Hours(-5) }]);
		const Listing = { CommunityId: Home, SellerId: Neighbor.Id, Type: "sale" as const, ExpiresAt: Hours(500), CreatedAt: Hours(-5) };
		await Db.insert(Tables.Listings).values([{ ...Listing, Title: "Dog bed", Category: "pets" }, { ...Listing, Title: "Drill", Category: "tools" }]);
		const Digest = await BuildDigest({ Id: Person.Id, Interests: ["pets"] }, "weekly", Friday);
		expect(Digest.Announcements.map((Item) => Item.Title)).toEqual(["Water off", "Normal news"]);
		await MarkAnnouncement(Person, Urgent.Id, false);
		expect((await BuildDigest({ Id: Person.Id, Interests: [] }, "weekly", Friday)).Announcements.map((Item) => Item.State)).toEqual(["unconfirmed", "new"]);
		await MarkAnnouncement(Person, Urgent.Id, true);
		expect((await BuildDigest({ Id: Person.Id, Interests: [] }, "weekly", Friday)).Announcements.map((Item) => Item.State)).toEqual(["confirmed", "new"]);
		await Db.delete(Tables.AnnouncementReads);
		expect(Digest.Events.map((Item) => Item.Title)).toEqual(["Barbecue"]);
		expect(Digest.Answers).toMatchObject([{ Relation: "mine", Replies: 1, Answer: "Ask Milan" }]);
		expect(Digest.Help.map((Item) => Item.Title)).toEqual(["Carry a sofa"]);
		expect(Digest.Listings.map((Item) => Item.Title)).toEqual(["Dog bed"]);
		const Email = ComposeDigestEmail(Digest, { Id: Person.Id, Name: "<b>Eve</b> Adams" }, MakeT("en"))!;
		expect(Email.Subject).toBe("Your week nearby: Water off");
		expect(Email.Html).not.toContain("<b>Eve");
		expect(Email.Text).toContain("Carry a sofa");
	});

	it("goes out once on Friday morning, in the right language, and never empty", async () => {
		await Confirm("weekly");
		expect(await SendDigests(Hours(-30))).toBe(0);
		expect(await SendDigests(Friday)).toBe(0);
		expect(await Db.$count(Tables.EmailOutbox)).toBe(0);
		const Neighbor = await MakeMember(Home, "admin", { CreatedAt: Hours(-900) });
		await MakePost(Neighbor, Home, { Title: "Meeting", Category: "announcement", IsOfficial: true, PublishAt: Hours(100) });
		await SendDigests(Hours(1));
		expect(await Db.$count(Tables.EmailOutbox)).toBe(0);
		await Db.update(Tables.Profiles).set({ Language: "sk" }).where(eq(Tables.Profiles.UserId, Person.Id));
		await SendDigests(Hours(168));
		await SendDigests(Hours(169));
		const Mails = (await Db.select().from(Tables.EmailOutbox)).filter((Item) => Item.ToAddress === Person.Email);
		expect(Mails).toHaveLength(1);
		expect(Mails[0]!.Subject).toBe(MakeT("sk")("Your week nearby: {title}", { title: "Meeting" }));
		expect(Mails[0]!.UnsubscribeUrl).toContain("t=digest");
	});

	it("respects off and skips a morning that is long gone", async () => {
		const Neighbor = await MakeMember(Home, "admin");
		await MakePost(Neighbor, Home, { Title: "Meeting", Category: "announcement", IsOfficial: true, PublishAt: Hours(-3) });
		const Mine = async () => (await Db.select().from(Tables.EmailOutbox)).filter((Item) => Item.ToAddress === Person.Email).length;
		await Confirm("off");
		await SendDigests(Friday);
		expect(await Mine()).toBe(0);
		await Confirm("daily");
		await SendDigests(Hours(9));
		expect(await Mine()).toBe(0);
		await SendDigests(Hours(1));
		expect(await Mine()).toBe(1);
	});
});
