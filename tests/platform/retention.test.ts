import { access, mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

import { eq, inArray } from "drizzle-orm";
import { describe, expect, it } from "vitest";

import { Db, Tables } from "@/server/db";
import { Env } from "@/server/env";
import { RemoveExpiredRecords, RemoveOrphanedMedia, RemoveStaleNotifications } from "@/server/services/retention";

import { MakeCommunity, MakeMember, MakePost, MakeUser, Reload } from "../support/factory";

const Ago = (Days: number) => new Date(Date.now() - Days * 86_400_000);

async function MakeMedia(OwnerId: string, Overrides: Partial<typeof Tables.Media.$inferInsert> = {}) {
	const Id = crypto.randomUUID();
	const Key = `${Id.slice(0, 2)}/${Id}.webp`;
	await mkdir(path.dirname(path.join(Env.STORAGE_DIR, Key)), { recursive: true });
	for (const Name of [Key, Key.replace(".webp", "-480.webp")]) await writeFile(path.join(Env.STORAGE_DIR, Name), "x");
	await Db.insert(Tables.Media).values({ Id, OwnerId, Key, Mime: "image/webp", Bytes: 1, CreatedAt: Ago(3), ...Overrides });
	return { Id, Key };
}
const IsThere = (Key: string) => access(path.join(Env.STORAGE_DIR, Key)).then(() => true, () => false);

describe("retention", () => {
	it("removes private uploads older than 48 hours with every file, and nothing that is used", async () => {
		const Person = await MakeUser();
		const Old = await MakeMedia(Person.Id);
		const Fresh = await MakeMedia(Person.Id, { CreatedAt: Ago(1) });
		const Public = await MakeMedia(Person.Id, { Scope: "public" });
		const Evidence = await MakeMedia(Person.Id);
		const Settled = await MakeMedia(Person.Id);
		const [Shop] = await Db.insert(Tables.Businesses).values({ Slug: crypto.randomUUID(), Name: "Shop", Category: "food" }).returning();
		await Db.insert(Tables.BusinessClaims).values([{ BusinessId: Shop!.Id, UserId: Person.Id, Evidence: "I own it", DocumentId: Evidence.Id }, { BusinessId: Shop!.Id, UserId: Person.Id, Evidence: "I own it", DocumentId: Settled.Id, Status: "rejected", DecidedAt: Ago(40) }]);
		expect(await RemoveOrphanedMedia()).toBeGreaterThanOrEqual(2);
		const Left = (await Db.select({ Id: Tables.Media.Id }).from(Tables.Media).where(inArray(Tables.Media.Id, [Old.Id, Fresh.Id, Public.Id, Evidence.Id, Settled.Id]))).map((Row) => Row.Id);
		expect(Left.sort()).toEqual([Fresh.Id, Public.Id, Evidence.Id].sort());
		expect([await IsThere(Old.Key), await IsThere(Old.Key.replace(".webp", "-480.webp")), await IsThere(Fresh.Key), await IsThere(Evidence.Key)]).toEqual([false, false, true, true]);
	});

	it("removes expired records and keeps current ones", async () => {
		const Person = await MakeUser();
		const Tag = Person.Id;
		await Db.insert(Tables.RateLimits).values([{ Key: `${Tag}-old`, Count: 1, ResetAt: Ago(1) }, { Key: `${Tag}-new`, Count: 1, ResetAt: Ago(-1) }]);
		await Db.insert(Tables.session).values([{ id: `${Tag}-old`, token: `${Tag}-old`, userId: Tag, expiresAt: Ago(1) }, { id: `${Tag}-new`, token: `${Tag}-new`, userId: Tag, expiresAt: Ago(-1) }]);
		await Db.insert(Tables.verification).values([{ id: `${Tag}-old`, identifier: Tag, value: "x", expiresAt: Ago(1) }, { id: `${Tag}-new`, identifier: Tag, value: "x", expiresAt: Ago(-1) }]);
		const Mail = { ToAddress: `${Tag}@example.test`, Subject: "s", Text: "t", Html: "h" };
		await Db.insert(Tables.EmailOutbox).values([{ ...Mail, SentAt: Ago(15) }, { ...Mail, SentAt: Ago(13) }, { ...Mail, CreatedAt: Ago(100) }]);
		await Db.insert(Tables.ErrorLogs).values([{ Source: Tag, Message: "old", CreatedAt: Ago(61) }, { Source: Tag, Message: "new", CreatedAt: Ago(59) }]);
		const Notice = { UserId: Tag, Kind: "reply", Template: "x", Href: "/home" };
		await Db.insert(Tables.Notifications).values([{ ...Notice, ReadAt: Ago(181), CreatedAt: Ago(200) }, { ...Notice, ReadAt: Ago(10), CreatedAt: Ago(200) }, { ...Notice, CreatedAt: Ago(200) }]);
		await RemoveExpiredRecords();
		expect(await Db.select().from(Tables.RateLimits).where(inArray(Tables.RateLimits.Key, [`${Tag}-old`, `${Tag}-new`]))).toHaveLength(1);
		expect(await Db.select().from(Tables.session).where(eq(Tables.session.userId, Tag))).toHaveLength(1);
		expect(await Db.select().from(Tables.verification).where(eq(Tables.verification.identifier, Tag))).toHaveLength(1);
		expect(await Db.select().from(Tables.EmailOutbox).where(eq(Tables.EmailOutbox.ToAddress, Mail.ToAddress))).toHaveLength(2);
		expect(await Db.select().from(Tables.ErrorLogs).where(eq(Tables.ErrorLogs.Source, Tag))).toHaveLength(1);
		expect(await Db.select().from(Tables.Notifications).where(eq(Tables.Notifications.UserId, Tag))).toHaveLength(2);
	});

	it("removes notifications about deleted things, but never moderation decisions", async () => {
		const Community = await MakeCommunity();
		const Person = await MakeMember(Community.Id);
		const [Kept, Gone] = [await MakePost(Person, Community.Id), await MakePost(Person, Community.Id, { DeletedAt: new Date() })];
		const Make = (Href: string, Kind = "reply") => ({ UserId: Person.Id, Kind, Template: "x", Href });
		await Db.insert(Tables.Notifications).values([Make(`/p/${Kept.Id}#comment-1`), Make(`/p/${Gone.Id}`), Make(`/p/${crypto.randomUUID()}`), Make(`/p/${Gone.Id}`, "moderation"), Make("/events/new"), Make(`/events/${crypto.randomUUID()}`), Make("/home")]);
		expect(await RemoveStaleNotifications()).toBeGreaterThanOrEqual(3);
		expect((await Db.select().from(Tables.Notifications).where(eq(Tables.Notifications.UserId, Person.Id))).map((Row) => Row.Href).sort()).toEqual([`/p/${Kept.Id}#comment-1`, `/p/${Gone.Id}`, "/events/new", "/home"].sort());
		expect((await Reload<{ Id: string }>("Posts", Kept.Id)).Id).toBe(Kept.Id);
	});
});
