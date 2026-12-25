import "server-only";

import { createHmac, timingSafeEqual } from "node:crypto";

import { and, eq, inArray, isNotNull, isNull, lt, or, sql } from "drizzle-orm";
import nodemailer, { type Transporter } from "nodemailer";
import { sendNotification, WebPushError } from "web-push";

import { MakeT } from "@/i18n";
import { NotificationDefaults, NotificationKinds, type NotificationKind } from "@/lib/catalog";

import { Db, Tables } from "../db";
import { QueueEmail } from "../email";
import { Env } from "../env";
import { SaveDigest } from "./notifications";

export type EmailTopic = NotificationKind | "digest" | "all";

function Sign(UserId: string, Topic: string) {
	return createHmac("sha256", Env.AUTH_SECRET).update(`unsubscribe:${Topic}:${UserId}`).digest("base64url");
}

export function UnsubscribeUrl(UserId: string, Topic: EmailTopic) {
	return `${Env.APP_URL}/api/unsubscribe?${new URLSearchParams({ u: UserId, t: Topic, s: Sign(UserId, Topic) })}`;
}

export async function ReadUnsubscribe(Link: URL) {
	const [UserId, Topic, Given] = [Link.searchParams.get("u") ?? "", Link.searchParams.get("t") ?? "", Buffer.from(Link.searchParams.get("s") ?? "")];
	const Expected = Buffer.from(Sign(UserId, Topic));
	if (Given.length !== Expected.length || !timingSafeEqual(Given, Expected)) return null;
	if (Topic !== "digest" && Topic !== "all" && !Object.hasOwn(NotificationKinds, Topic)) return null;
	const [Profile] = await Db.select({ Language: Tables.Profiles.Language }).from(Tables.Profiles).where(eq(Tables.Profiles.UserId, UserId));
	return Profile ? { UserId, Topic: Topic as EmailTopic, Language: Profile.Language === "sk" ? ("sk" as const) : ("en" as const) } : null;
}

export async function ApplyUnsubscribe(UserId: string, Topic: EmailTopic) {
	if (Topic === "digest" || Topic === "all") await SaveDigest(UserId, "off");
	if (Topic === "digest") return;
	const Kinds = Topic === "all" ? (Object.keys(NotificationKinds) as NotificationKind[]) : [Topic];
	await Db.insert(Tables.NotificationPreferences).values(Kinds.map((Kind) => ({ UserId, Kind, ...NotificationDefaults[Kind], Email: false }))).onConflictDoUpdate({ target: [Tables.NotificationPreferences.UserId, Tables.NotificationPreferences.Kind], set: { Email: false } });
}

async function InBatches<Item>(Items: Item[], Size: number, Work: (Item: Item) => Promise<void>) {
	for (let Start = 0; Start < Items.length; Start += Size) await Promise.all(Items.slice(Start, Start + Size).map(Work));
}

async function PushNotifications() {
	const Rows = await Db.select({ Notice: Tables.Notifications, Language: Tables.Profiles.Language, CommunityName: Tables.Communities.Name })
		.from(Tables.Notifications)
		.innerJoin(Tables.Profiles, eq(Tables.Profiles.UserId, Tables.Notifications.UserId))
		.leftJoin(Tables.Communities, eq(Tables.Communities.Id, Tables.Notifications.CommunityId))
		.where(and(isNull(Tables.Notifications.DeliveredAt), eq(Tables.Notifications.WantsPush, true), or(isNull(Tables.Notifications.DeliverAfter), lt(Tables.Notifications.DeliverAfter, sql`now()`))))
		.orderBy(sql`${Tables.Notifications.Priority} desc, ${Tables.Notifications.CreatedAt}`)
		.limit(500);
	if (Rows.length === 0) return 0;
	const IsReady = Boolean(Env.VAPID_PUBLIC_KEY && Env.VAPID_PRIVATE_KEY);
	const Devices = IsReady ? await Db.select().from(Tables.PushSubscriptions).where(inArray(Tables.PushSubscriptions.UserId, [...new Set(Rows.map((Row) => Row.Notice.UserId))])) : [];
	const Done: string[] = [];
	let Sent = 0;
	await InBatches(Rows, 25, async ({ Notice, Language, CommunityName }) => {
		const Mine = Notice.ReadAt ? [] : Devices.filter((Device) => Device.UserId === Notice.UserId);
		const T = MakeT(Language === "sk" ? "sk" : "en");
		const Payload = JSON.stringify({ Title: CommunityName ?? "Neighborly", Body: T(Notice.Template, Notice.Params).slice(0, 300), Url: Notice.Href, Tag: Notice.GroupKey ?? Notice.Id, IsUrgent: Notice.Priority === "urgent" });
		let NeedsRetry = false;
		await Promise.all(Mine.map(async (Device) => {
			try {
				await sendNotification({ endpoint: Device.Endpoint, keys: { p256dh: Device.P256dh, auth: Device.Auth } }, Payload, { vapidDetails: { subject: Env.VAPID_SUBJECT, publicKey: Env.VAPID_PUBLIC_KEY!, privateKey: Env.VAPID_PRIVATE_KEY! }, TTL: 86_400, timeout: 10_000, urgency: Notice.Priority === "normal" ? "normal" : "high" });
				Sent++;
			} catch (Caught) {
				const Status = Caught instanceof WebPushError ? Caught.statusCode : 0;
				if (Status === 404 || Status === 410) await Db.delete(Tables.PushSubscriptions).where(eq(Tables.PushSubscriptions.Endpoint, Device.Endpoint));
				else if (Status === 0 || Status === 429 || Status >= 500) NeedsRetry = true;
			}
		}));
		if (NeedsRetry && Notice.Attempts < 4) await Db.update(Tables.Notifications).set({ Attempts: Notice.Attempts + 1, DeliverAfter: new Date(Date.now() + 2 ** Notice.Attempts * 60_000) }).where(eq(Tables.Notifications.Id, Notice.Id));
		else Done.push(Notice.Id);
	});
	if (Done.length > 0) await Db.update(Tables.Notifications).set({ WantsPush: false }).where(inArray(Tables.Notifications.Id, Done));
	return Sent;
}

async function EmailNotifications() {
	const Waiting = and(isNull(Tables.Notifications.DeliveredAt), eq(Tables.Notifications.WantsEmail, true));
	await Db.update(Tables.Notifications).set({ WantsEmail: false }).where(and(Waiting, isNotNull(Tables.Notifications.ReadAt)));
	const Due = await Db.selectDistinct({ UserId: Tables.Notifications.UserId }).from(Tables.Notifications).where(and(Waiting, sql`(${Tables.Notifications.Priority} <> 'normal' or ${Tables.Notifications.CreatedAt} < now() - interval '15 minutes')`)).limit(200);
	let Queued = 0;
	await InBatches(Due, 10, async ({ UserId }) => {
		const [Person] = await Db.select({ Email: Tables.user.email, IsVerified: Tables.user.emailVerified, Language: Tables.Profiles.Language }).from(Tables.user).innerJoin(Tables.Profiles, eq(Tables.Profiles.UserId, Tables.user.id)).where(eq(Tables.user.id, UserId));
		const Notices = await Db.update(Tables.Notifications).set({ WantsEmail: false }).where(and(Waiting, eq(Tables.Notifications.UserId, UserId))).returning();
		if (!Person?.IsVerified || Notices.length === 0) return;
		const T = MakeT(Person.Language === "sk" ? "sk" : "en");
		const Kinds = new Set(Notices.map((Row) => Row.Kind));
		const Link = UnsubscribeUrl(UserId, Kinds.size === 1 ? (Notices[0]!.Kind as NotificationKind) : "all");
		const Shared = { UnsubscribeUrl: Link, Outro: "You get this because of your notification settings. You can change them in Neighborly at any time." };
		const [First] = Notices;
		if (Notices.length === 1) await QueueEmail(UserId, Person.Email, { ...Shared, Subject: First!.Template, Intro: First!.Template, Values: First!.Params, Action: "Open in Neighborly", Url: `${Env.APP_URL}${First!.Href}` });
		else await QueueEmail(UserId, Person.Email, { ...Shared, Subject: "News from your neighborhood", Intro: "Here is what is waiting for you.", Lines: [{ Heading: "New for you", Items: Notices.sort((A, B) => B.CreatedAt.getTime() - A.CreatedAt.getTime()).slice(0, 12).map((Row) => ({ Text: T(Row.Template, Row.Params), Url: `${Env.APP_URL}${Row.Href}` })) }], Action: "See all notifications", Url: `${Env.APP_URL}/notifications` });
		Queued++;
	});
	return Queued;
}

export async function DeliverNotifications() {
	const Finish = () => Db.update(Tables.Notifications).set({ DeliveredAt: new Date() }).where(and(isNull(Tables.Notifications.DeliveredAt), sql`((not ${Tables.Notifications.WantsPush} and not ${Tables.Notifications.WantsEmail}) or ${Tables.Notifications.CreatedAt} < now() - interval '1 day')`));
	await Finish();
	const Sent = (await PushNotifications()) + (await EmailNotifications());
	await Finish();
	return Sent;
}

let Mailer: Transporter | null = null;

export async function SendEmails() {
	if (!Env.SMTP_URL) return 0;
	const Claimed = await Db.execute<{ id: string; to_address: string; subject: string; text: string; html: string; attempts: number; unsubscribe_url: string | null }>(sql`
		update email_outbox set next_attempt_at = now() + interval '5 minutes' where id in (
			select id from email_outbox where sent_at is null and attempts < 6 and created_at > now() - interval '2 days' and (next_attempt_at is null or next_attempt_at <= now())
			order by created_at limit 50 for update skip locked)
		returning id, to_address, subject, text, html, attempts, unsubscribe_url`);
	if (Claimed.rows.length === 0) return 0;
	Mailer ??= nodemailer.createTransport(Env.SMTP_URL, { connectionTimeout: 15_000, socketTimeout: 30_000 } as never);
	const Sender = Mailer;
	let Sent = 0;
	await InBatches(Claimed.rows, 5, async (Item) => {
		try {
			await Sender.sendMail({ from: Env.EMAIL_FROM, to: Item.to_address, subject: Item.subject, text: Item.text, html: Item.html, headers: Item.unsubscribe_url ? { "List-Unsubscribe": `<${Item.unsubscribe_url}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" } : {} });
			await Db.update(Tables.EmailOutbox).set({ SentAt: new Date(), Attempts: Item.attempts + 1, Error: null }).where(eq(Tables.EmailOutbox.Id, Item.id));
			Sent++;
		} catch (Caught) {
			const Failure = Caught as { responseCode?: number; code?: string };
			const IsPermanent = (Failure.responseCode ?? 0) >= 500 && Failure.code !== "EAUTH";
			await Db.update(Tables.EmailOutbox).set({ Attempts: IsPermanent ? 6 : Item.attempts + 1, NextAttemptAt: new Date(Date.now() + 4 ** Item.attempts * 60_000), Error: [Failure.code, Failure.responseCode].filter(Boolean).join(" ") || "unknown" }).where(eq(Tables.EmailOutbox.Id, Item.id));
		}
	});
	return Sent;
}

let CleanedAt = 0;

export async function CleanInbox() {
	if (Date.now() - CleanedAt < 6 * 3_600_000) return 0;
	CleanedAt = Date.now();
	const Emails = await Db.delete(Tables.EmailOutbox).where(lt(Tables.EmailOutbox.CreatedAt, sql`now() - interval '30 days'`));
	const Notices = await Db.delete(Tables.Notifications).where(lt(Tables.Notifications.CreatedAt, sql`now() - interval '180 days'`));
	const { PurgeClearedMessages } = await import("./messages");
	return (Emails.rowCount ?? 0) + (Notices.rowCount ?? 0) + (await PurgeClearedMessages());
}
