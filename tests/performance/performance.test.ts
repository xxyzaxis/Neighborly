import { readFileSync } from "node:fs";

import { eq, inArray, sql } from "drizzle-orm";
import { Pool } from "pg";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { Cached, ForgetCached } from "@/server/cached";
import { Db, Tables } from "@/server/db";
import { QueueEmail } from "@/server/email";
import { Env } from "@/server/env";
import { Notify } from "@/server/notify";
import { NotBlocked, NotMuted } from "@/server/permissions";
import { GetOverview } from "@/server/services/community-analytics";
import { DeliverNotifications, SendEmails, UnsubscribeUrl } from "@/server/services/delivery";
import { ExpireListings } from "@/server/services/listings";
import { GetMetrics } from "@/server/services/metrics";
import { GetPlatformOverview } from "@/server/services/platform";
import { RemoveStaleNotifications } from "@/server/services/retention";
import { SearchEverything } from "@/server/services/search";

import { BuildIndexes, FillSearchText } from "../../scripts/online";
import { MakeCommunity, MakeMember, MakePost, MakeUser } from "../support/factory";

const Mail = vi.hoisted(() => ({ Sent: [] as { to: string; subject: string }[], Error: null as object | null, Tries: 0, Open: 0, Most: 0 }));
vi.mock("nodemailer", () => ({ default: { createTransport: () => ({ sendMail: async (Item: { to: string; subject: string }) => {
	Mail.Tries++;
	Mail.Open++;
	Mail.Most = Math.max(Mail.Most, Mail.Open);
	await new Promise((Resolve) => setTimeout(Resolve, 1));
	Mail.Open--;
	if (Mail.Error) throw Mail.Error;
	Mail.Sent.push(Item);
} }) } }));

const Mutable = Env as Record<string, unknown>;

beforeEach(async () => {
	await Db.execute(sql`truncate email_outbox, notifications`);
	Object.assign(Mail, { Sent: [], Error: null, Tries: 0, Open: 0, Most: 0 });
	Mutable.SMTP_URL = undefined;
	ForgetCached();
});
afterEach(() => {
	vi.restoreAllMocks();
	Mutable.SMTP_URL = undefined;
});

describe("block and mute checks", () => {
	it("give the same answer as a row by row check, in every direction and for missing authors", async () => {
		const [Viewer, Blocked, Blocker, Muted, Muter, Stranger, Lonely] = await Promise.all(Array.from({ length: 7 }, () => MakeUser()));
		await Db.insert(Tables.Blocks).values([{ BlockerId: Viewer!.Id, BlockedId: Blocked!.Id }, { BlockerId: Blocker!.Id, BlockedId: Viewer!.Id }, { BlockerId: Stranger!.Id, BlockedId: Blocked!.Id }]);
		await Db.insert(Tables.Mutes).values([{ MuterId: Viewer!.Id, MutedId: Muted!.Id }, { MuterId: Muter!.Id, MutedId: Viewer!.Id }]);
		const Ids = [Viewer, Blocked, Blocker, Muted, Muter, Stranger, Lonely].map((Person) => Person!.Id);
		const Compare = async (Id: string) => (await Db.execute<{ who: string | null; block: boolean; old_block: boolean; mute: boolean; old_mute: boolean }>(sql`
			select a.who, ${NotBlocked(Id, sql`a.who`)} as block, not exists (select 1 from blocks where (blocker_id = ${Id} and blocked_id = a.who) or (blocker_id = a.who and blocked_id = ${Id})) as old_block,
				${NotMuted(Id, sql`a.who`)} as mute, not exists (select 1 from mutes where muter_id = ${Id} and muted_id = a.who) as old_mute
			from unnest(${sql.param([...Ids, null])}::text[]) as a(who)`)).rows;
		for (const Id of Ids) for (const Row of await Compare(Id)) expect([Row.block, Row.mute], `${Id} ${Row.who}`).toEqual([Row.old_block, Row.old_mute]);
		const Mine = await Compare(Viewer!.Id);
		expect(Mine.filter((Row) => !Row.block).map((Row) => Row.who).sort()).toEqual([Blocked!.Id, Blocker!.Id].sort());
		expect(Mine.filter((Row) => !Row.mute).map((Row) => Row.who)).toEqual([Muted!.Id]);
		expect(Mine.find((Row) => Row.who === null)).toMatchObject({ block: true, mute: true });
	});
});

describe("email queue", () => {
	it("sends password resets first, then urgent notices, and digests last", async () => {
		const Person = await MakeUser();
		const Digest = { ToAddress: "digest@example.test", Subject: "Digest", Text: "x", Html: "x", UnsubscribeUrl: UnsubscribeUrl(Person.Id, "digest"), Priority: 3 };
		await Db.insert(Tables.EmailOutbox).values(Array.from({ length: 120 }, () => ({ ...Digest, CreatedAt: new Date(Date.now() - 3_600_000) })));
		await QueueEmail(null, "normal@example.test", { Subject: "Normal", Intro: "x" }, "en");
		await QueueEmail(null, "urgent@example.test", { Subject: "Urgent", Intro: "x", Urgency: "urgent" }, "en");
		await QueueEmail(null, "reset@example.test", { Subject: "Reset", Intro: "x", Urgency: "account" }, "en");
		Mutable.SMTP_URL = "smtp://localhost";
		expect(await SendEmails()).toBe(123);
		const Place = (Address: string) => Mail.Sent.findIndex((Item) => Item.to === `${Address}@example.test`);
		expect(Math.max(Place("reset"), Place("urgent"), Place("normal"))).toBeLessThan(10);
		expect(await Db.$count(Tables.EmailOutbox, sql`sent_at is null`)).toBe(0);
	});

	it("lets a new password reset overtake digests that are already going out", async () => {
		await Db.insert(Tables.EmailOutbox).values(Array.from({ length: 200 }, () => ({ ToAddress: "digest@example.test", Subject: "Digest", Text: "x", Html: "x", Priority: 3 })));
		Mutable.SMTP_URL = "smtp://localhost";
		const Work = SendEmails();
		await vi.waitUntil(() => Mail.Sent.length > 0, { interval: 1 });
		await QueueEmail(null, "reset@example.test", { Subject: "Reset", Intro: "x", Urgency: "account" }, "en");
		await Work;
		await vi.waitUntil(async () => (await Db.$count(Tables.EmailOutbox, sql`sent_at is null`)) === 0);
		expect(Mail.Sent.findIndex((Item) => Item.to === "reset@example.test")).toBeLessThan(150);
		expect(Mail.Sent).toHaveLength(201);
	});

	it("never opens more than ten deliveries at once, however often it is called", async () => {
		await Db.insert(Tables.EmailOutbox).values(Array.from({ length: 80 }, () => ({ ToAddress: "a@example.test", Subject: "x", Text: "x", Html: "x" })));
		Mutable.SMTP_URL = "smtp://localhost";
		await Promise.all(Array.from({ length: 20 }, () => SendEmails()));
		expect([Mail.Sent.length, Mail.Most <= 10]).toEqual([80, true]);
	});

	it("stops after one batch when the mail server is down", async () => {
		await Db.insert(Tables.EmailOutbox).values(Array.from({ length: 120 }, () => ({ ToAddress: "a@example.test", Subject: "x", Text: "x", Html: "x" })));
		Mutable.SMTP_URL = "smtp://localhost";
		Mail.Error = { code: "ECONNREFUSED" };
		expect(await SendEmails()).toBe(0);
		expect(Mail.Tries).toBe(50);
	});

	it("marks account emails, notices, and digests with their own place in the queue", () => {
		const Auth = readFileSync("src/server/auth.ts", "utf8");
		expect(Auth.match(/QueueEmail\(/g)!.length).toBe(Auth.match(/Urgency: "account"/g)!.length);
		expect(readFileSync("src/server/services/digest.ts", "utf8")).toContain("Priority: EmailOrder.digest");
	});
});

describe("notifications to many people", () => {
	it("handles more than one batch in a single run and writes urgent emails first", async () => {
		const Community = await MakeCommunity();
		const Tag = crypto.randomUUID();
		const Ids = Array.from({ length: 1100 }, (_Unused, Position) => `${Tag}-${Position}`);
		await Db.insert(Tables.user).values(Ids.map((id) => ({ id, name: "Neighbor", email: `${id}@example.test`, emailVerified: true })));
		await Db.insert(Tables.Profiles).values(Ids.map((UserId) => ({ UserId })));
		await Notify([Ids[0]!], { Kind: "announcement", Template: "Older news", Href: "/a", CommunityId: Community.Id, Priority: "important" });
		await Notify(Ids.slice(1), { Kind: "announcement", Template: "Water is off", Href: "/b", CommunityId: Community.Id, Priority: "urgent" });
		await DeliverNotifications();
		expect(await Db.$count(Tables.Notifications, sql`delivered_at is null`)).toBe(0);
		const Emails = await Db.select({ Subject: Tables.EmailOutbox.Subject, Priority: Tables.EmailOutbox.Priority }).from(Tables.EmailOutbox);
		expect([Emails.length, Emails.filter((Item) => Item.Priority === 1).length, Emails.find((Item) => Item.Subject === "Older news")!.Priority]).toEqual([1100, 1099, 2]);
	});

	it("tells sellers about ended listings with their own preferences and muted communities", async () => {
		const [Home, Quiet] = [await MakeCommunity(), await MakeCommunity()];
		const [Seller, Silent] = [await MakeMember(Home.Id), await MakeMember(Home.Id)];
		await Db.insert(Tables.Memberships).values({ CommunityId: Quiet.Id, UserId: Seller.Id, Muted: true });
		await Db.insert(Tables.NotificationPreferences).values({ UserId: Silent.Id, Kind: "listing", InApp: false, Push: false, Email: false });
		const Listing = (CommunityId: string, SellerId: string, Title: string) => ({ CommunityId, SellerId, Title, Type: "sale" as const, Category: "home", ExpiresAt: new Date(Date.now() - 1000) });
		await Db.insert(Tables.Listings).values([Listing(Home.Id, Seller.Id, "Lamp"), Listing(Home.Id, Seller.Id, "Chair"), Listing(Quiet.Id, Seller.Id, "Drill"), Listing(Home.Id, Silent.Id, "Table")]);
		expect(await ExpireListings()).toBeGreaterThanOrEqual(4);
		const Notices = await Db.select().from(Tables.Notifications).where(inArray(Tables.Notifications.UserId, [Seller.Id, Silent.Id]));
		expect(Notices.map((Row) => [Row.UserId, Row.Params.title, Row.Kind, Row.InApp]).sort()).toEqual([[Seller.Id, "Chair", "listing", true], [Seller.Id, "Lamp", "listing", true]]);
	});
});

describe("search text", () => {
	const Texts = async (Id: string) => (await Db.execute<{ search_text: string | null; search_title: string | null }>(sql`select search_text, search_title from posts where id = ${Id}`)).rows[0]!;

	it("follows every change of the title and the text", async () => {
		const Community = await MakeCommunity();
		const Author = await MakeMember(Community.Id);
		const Post = await MakePost(Author, Community.Id, { Title: "Čierna Mačka", Body: "Stratená" });
		expect(await Texts(Post.Id)).toEqual({ search_text: "cierna macka stratena", search_title: "cierna macka" });
		await Db.update(Tables.Posts).set({ Body: "Nájdená" }).where(eq(Tables.Posts.Id, Post.Id));
		expect((await Texts(Post.Id)).search_text).toBe("cierna macka najdena");
		expect(Object.keys((await Db.select().from(Tables.Posts).where(eq(Tables.Posts.Id, Post.Id)))[0]!).some((Name) => /search/i.test(Name))).toBe(false);
	});

	it("fills rows from before the migration in batches and can be repeated", async () => {
		const Community = await MakeCommunity();
		const Author = await MakeMember(Community.Id);
		const Posts = await Promise.all(Array.from({ length: 5 }, (_Unused, Position) => MakePost(Author, Community.Id, { Title: `Žltý bicykel ${Position}` })));
		const Ids = Posts.map((Post) => Post.Id);
		await Db.execute(sql`update posts set search_text = null, search_title = null where id = any(${sql.param(Ids)}::uuid[])`);
		const Connection = new Pool({ connectionString: process.env.DATABASE_URL, max: 1 });
		expect(await FillSearchText(Connection, 2)).toBe(5);
		expect(await FillSearchText(Connection, 2)).toBe(0);
		await BuildIndexes(Connection);
		await Connection.end();
		for (const Id of Ids) expect((await Texts(Id)).search_title).toMatch(/^zlty bicykel \d$/);
		const Broken = await Db.execute(sql`select 1 from pg_index where not indisvalid`);
		expect(Broken.rows).toHaveLength(0);
	});

	it("forgives typos in titles and finds words of one or two letters", async () => {
		const Community = await MakeCommunity();
		const [Author, Reader] = [await MakeMember(Community.Id), await MakeMember(Community.Id)];
		const Post = await MakePost(Author, Community.Id, { Title: "Trampoline for the courtyard", Body: "Bus 7 stops at tv tower" });
		const Find = async (Text: string) => (await SearchEverything(Reader, { Text, Type: "posts" })).Groups[0]!.Hits.map((Hit) => Hit.Id);
		for (const Text of ["trampolline", "tv", "7", "7 tv"]) expect(await Find(Text), Text).toEqual([Post.Id]);
	});

	it("keeps connections free while many people search", async () => {
		const Community = await MakeCommunity();
		const Readers = await Promise.all(Array.from({ length: 10 }, () => MakeMember(Community.Id)));
		const Shared = globalThis as unknown as { NeighborlyPool: Pool };
		let Most = 0;
		const Timer = setInterval(() => (Most = Math.max(Most, Shared.NeighborlyPool.waitingCount)), 1);
		await Promise.all(Readers.map((Reader) => SearchEverything(Reader, { Text: "garden tools" })));
		clearInterval(Timer);
		expect(Most).toBe(0);
	});
});

describe("cached numbers", () => {
	it("are forgotten after five minutes at most, and errors are never kept", async () => {
		const Work = vi.fn(async () => Work.mock.calls.length);
		expect([await Cached("test", Work, 9999), await Cached("test", Work, 9999)]).toEqual([1, 1]);
		const Now = Date.now();
		vi.spyOn(Date, "now").mockReturnValue(Now + 301_000);
		expect(await Cached("test", Work, 9999)).toBe(2);
		await expect(Cached("bad", async () => Promise.reject(new Error("no")))).rejects.toThrow("no");
		expect(await Cached("bad", async () => "fine")).toBe("fine");
	});

	it("still check the rights of everyone who asks", async () => {
		const Staff = { ...(await MakeUser()), PlatformRole: "support" as const };
		await GetMetrics(Staff);
		await GetPlatformOverview(Staff);
		const Person = await MakeUser();
		await expect(GetMetrics(Person)).rejects.toMatchObject({ Code: "not_found" });
		await expect(GetPlatformOverview(Person)).rejects.toMatchObject({ Code: "not_found" });
		const Community = await MakeCommunity();
		const [Admin, Moderator, Member] = [await MakeMember(Community.Id, "admin"), await MakeMember(Community.Id, "moderator"), await MakeMember(Community.Id)];
		const Full = await GetOverview(Admin, Community.Id);
		expect([Full.Health !== null, Full.Checklist.length > 0]).toEqual([true, true]);
		const Limited = await GetOverview(Moderator, Community.Id);
		expect([Limited.Health, Limited.Checklist]).toEqual([null, []]);
		await expect(GetOverview(Member, Community.Id)).rejects.toMatchObject({ Code: "forbidden" });
		await Db.update(Tables.Memberships).set({ Role: "member" }).where(eq(Tables.Memberships.UserId, Admin.Id));
		await expect(GetOverview(Admin, Community.Id)).rejects.toMatchObject({ Code: "forbidden" });
	});

	it("never delay work that is waiting", async () => {
		const Community = await MakeCommunity();
		const Admin = await MakeMember(Community.Id, "admin");
		expect((await GetOverview(Admin, Community.Id)).Pending.Requests).toBe(0);
		await MakeMember(Community.Id, "member", { Status: "pending" });
		await Db.insert(Tables.Events).values({ CommunityId: Community.Id, OrganizerId: Admin.Id, Title: "Barbecue", StartsAt: new Date(Date.now() + 86_400_000), EndsAt: new Date(Date.now() + 90_000_000) });
		const Later = await GetOverview(Admin, Community.Id);
		expect([Later.Pending.Requests, Later.Events.Next?.Title, Later.Checklist.find((Item) => Item.Key === "event")!.IsDone]).toEqual([1, "Barbecue", true]);
	});
});

describe("cleanup", () => {
	it("recognizes the record behind a notification and leaves other addresses alone", async () => {
		const Community = await MakeCommunity();
		const Person = await MakeMember(Community.Id);
		const Post = await MakePost(Person, Community.Id);
		const Gone = crypto.randomUUID();
		const Kept = [`/p/${Post.Id}`, `/p/${Post.Id}?from=mail#comment-1`, "/p/short", "/events/new", "/events?view=calendar", "/market/saved-searches-and-other-long-words-here", "/help"];
		const Removed = [`/p/${Gone}`, `/p/${Gone}?x=1#comment-2`, `/events/${Gone}`, `/market/${Gone}`, `/help/${Gone}`, `/messages/${Gone}`];
		await Db.insert(Tables.Notifications).values([...Kept, ...Removed].map((Href) => ({ UserId: Person.Id, Kind: "reply", Template: "x", Href })));
		expect(await RemoveStaleNotifications()).toBe(Removed.length);
		expect((await Db.select({ Href: Tables.Notifications.Href }).from(Tables.Notifications)).map((Row) => Row.Href).sort()).toEqual([...Kept].sort());
	});
});

describe("Slovak dictionary", () => {
	it("is loaded by the browser only on demand", () => {
		expect(readFileSync("src/i18n/index.ts", "utf8")).toMatch(/^import "server-only";/);
		expect(readFileSync("src/i18n/core.ts", "utf8")).not.toContain("import ");
		const Client = readFileSync("src/i18n/client.tsx", "utf8");
		expect(Client).toContain('await import("./sk")');
		expect(Client).not.toMatch(/from "\.\/sk"|from "\."|from "@\/i18n"/);
	});
});
