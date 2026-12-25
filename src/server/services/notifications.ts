import "server-only";

import { and, desc, eq, inArray, isNull, ne, sql } from "drizzle-orm";
import { z } from "zod";

import { PostHref } from "@/features/feed/types";
import { NotificationDefaults, NotificationKinds, type NotificationKind } from "@/lib/catalog";

import { Db, Tables } from "../db";
import { Env } from "../env";
import { AppError } from "../errors";
import { NotBlocked } from "../permissions";
import { RateLimit } from "../ratelimit";
import type { Viewer } from "../session";

const Groups = {
	all: null,
	unread: null,
	announcements: ["announcement", "safety"],
	discussions: ["reply", "mention"],
	events: ["event", "invitation"],
	exchange: ["listing", "help", "business"],
	account: ["membership", "moderation"],
} satisfies Record<string, NotificationKind[] | null>;
export type NotificationFilter = keyof typeof Groups;
const Kinds = Object.keys(NotificationKinds) as NotificationKind[];

export function IsNotificationFilter(Value: unknown): Value is NotificationFilter {
	return typeof Value === "string" && Object.hasOwn(Groups, Value);
}

export const LeadsSomewhere = sql`(${Tables.Notifications.Kind} = 'moderation' or ${Tables.Notifications.Href} !~ '^/p/[0-9a-f-]{36}' or exists (select 1 from posts p where p.id = substring(${Tables.Notifications.Href} from '^/p/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})')::uuid and p.deleted_at is null and p.removed_at is null))`;

export async function ListNotifications(Actor: Viewer, Filter: NotificationFilter = "all", Before?: string) {
	const Wanted = Groups[Filter];
	const Rows = await Db.select({ Row: Tables.Notifications, ActorName: Tables.user.name, ActorImage: Tables.user.image, CommunityName: Tables.Communities.Name })
		.from(Tables.Notifications)
		.leftJoin(Tables.user, eq(Tables.user.id, Tables.Notifications.ActorId))
		.leftJoin(Tables.Communities, eq(Tables.Communities.Id, Tables.Notifications.CommunityId))
		.where(and(
			eq(Tables.Notifications.UserId, Actor.Id),
			eq(Tables.Notifications.InApp, true),
			ne(Tables.Notifications.Kind, "message"),
			NotBlocked(Actor.Id, Tables.Notifications.ActorId),
			LeadsSomewhere,
			Wanted ? inArray(Tables.Notifications.Kind, Wanted) : undefined,
			Filter === "unread" ? isNull(Tables.Notifications.ReadAt) : undefined,
			Before && z.uuid().safeParse(Before).success ? sql`(${Tables.Notifications.CreatedAt}, ${Tables.Notifications.Id}) < (select created_at, id from notifications where id = ${Before} and user_id = ${Actor.Id})` : undefined,
		))
		.orderBy(desc(Tables.Notifications.CreatedAt), desc(Tables.Notifications.Id))
		.limit(31);
	return {
		Items: Rows.slice(0, 30).map(({ Row, ActorName, ActorImage, CommunityName }) => ({
			Id: Row.Id,
			Kind: (Object.hasOwn(NotificationKinds, Row.Kind) ? Row.Kind : "membership") as NotificationKind,
			Template: Row.Template,
			Params: Row.Params,
			Href: /^\/(?![/\\])/.test(Row.Href) ? Row.Href : "/home",
			Priority: Row.Priority,
			IsRead: Row.ReadAt !== null,
			ActorName,
			ActorImage,
			CommunityName,
			CreatedAt: Row.CreatedAt,
		})),
		HasMore: Rows.length > 30,
	};
}

export type NotificationPage = Awaited<ReturnType<typeof ListNotifications>>;
export type NotificationItem = NotificationPage["Items"][number];

export async function SetNotificationRead(Actor: Viewer, NotificationId: string, IsRead: boolean) {
	z.uuid().parse(NotificationId);
	await Db.update(Tables.Notifications).set({ ReadAt: IsRead ? new Date() : null }).where(and(eq(Tables.Notifications.Id, NotificationId), eq(Tables.Notifications.UserId, Actor.Id)));
}

export async function MarkOpened(Actor: Viewer, Address: string) {
	const [Path, Query] = z.string().max(500).parse(Address).split("#")[0]!.split("?");
	const Places = [Path!, ...(Query ? [`${Path}?${Query}`] : [])];
	const [, Area, Id] = /^\/(p|market|events|help|issues|lost)\/([0-9a-f-]{36})$/.exec(Path!) ?? [];
	if (Area && z.uuid().safeParse(Id).success) {
		const Column = { p: Tables.Posts.Id, market: Tables.Posts.ListingId, events: Tables.Posts.EventId, help: Tables.Posts.HelpRequestId, issues: Tables.Posts.IssueId, lost: Tables.Posts.LostItemId }[Area as "p"];
		for (const Post of await Db.select().from(Tables.Posts).where(eq(Column, Id!)).limit(5)) Places.push(`/p/${Post.Id}`, PostHref(Post));
	}
	const Target = sql`regexp_replace(${Tables.Notifications.Href}, '([?]comment=[^#]*)?(#.*)?$', '')`;
	const Changed = await Db.update(Tables.Notifications).set({ ReadAt: new Date() }).where(and(eq(Tables.Notifications.UserId, Actor.Id), isNull(Tables.Notifications.ReadAt), ne(Tables.Notifications.Kind, "message"), inArray(Target, Places)));
	return { Changed: Changed.rowCount ?? 0 };
}

export async function MarkAllRead(Actor: Viewer) {
	await Db.update(Tables.Notifications).set({ ReadAt: new Date() }).where(and(eq(Tables.Notifications.UserId, Actor.Id), isNull(Tables.Notifications.ReadAt), ne(Tables.Notifications.Kind, "message")));
}

export async function ReadPreferences(Actor: Viewer) {
	const [Stored, [Profile]] = await Promise.all([
		Db.select().from(Tables.NotificationPreferences).where(eq(Tables.NotificationPreferences.UserId, Actor.Id)),
		Db.select({ Digest: Tables.Profiles.Digest }).from(Tables.Profiles).where(eq(Tables.Profiles.UserId, Actor.Id)),
	]);
	return {
		Kinds: Kinds.map((Kind) => {
			const { InApp, Push, Email } = Stored.find((Row) => Row.Kind === Kind) ?? NotificationDefaults[Kind];
			return { Kind, InApp: InApp || Kind === "moderation" || Kind === "message", Push, Email };
		}),
		Digest: (["off", "daily", "weekly"].includes(Profile?.Digest ?? "") ? Profile!.Digest : "weekly") as "off" | "daily" | "weekly",
		PushKey: Env.VAPID_PUBLIC_KEY && Env.VAPID_PRIVATE_KEY ? Env.VAPID_PUBLIC_KEY : null,
		HasEmail: Boolean(Env.SMTP_URL),
	};
}

export type Preferences = Awaited<ReturnType<typeof ReadPreferences>>;

export async function SavePreference(UserId: string, Input: { Kind: NotificationKind; Channel: "InApp" | "Push" | "Email"; IsOn: boolean }) {
	const Data = z.object({ Kind: z.enum(Kinds as [NotificationKind]), Channel: z.enum(["InApp", "Push", "Email"]), IsOn: z.boolean() }).parse(Input);
	if (Data.Kind === "moderation" && Data.Channel === "InApp") throw new AppError("Moderation decisions always appear in your notifications, so you can appeal them.");
	await RateLimit(`preferences:${UserId}`, 200, 3600);
	await Db.insert(Tables.NotificationPreferences).values({ UserId, Kind: Data.Kind, ...NotificationDefaults[Data.Kind], [Data.Channel]: Data.IsOn }).onConflictDoUpdate({ target: [Tables.NotificationPreferences.UserId, Tables.NotificationPreferences.Kind], set: { [Data.Channel]: Data.IsOn } });
}

export async function SaveDigest(UserId: string, Frequency: "off" | "daily" | "weekly") {
	await Db.update(Tables.Profiles).set({ Digest: z.enum(["off", "daily", "weekly"]).parse(Frequency) }).where(eq(Tables.Profiles.UserId, UserId));
}

const PushHosts = /^(fcm\.googleapis\.com|android\.googleapis\.com|[a-z0-9.-]+\.push\.services\.mozilla\.com|[a-z0-9.-]+\.push\.apple\.com|[a-z0-9.-]+\.notify\.windows\.com)$/;
const Endpoint = z.url().max(1000).refine((Value) => {
	const Target = new URL(Value);
	return Target.protocol === "https:" && Target.port === "" && !Target.username && PushHosts.test(Target.hostname);
}, "This browser uses a push service that is not supported.");
const Subscription = z.object({ endpoint: Endpoint, keys: z.object({ p256dh: z.string().regex(/^[\w-]{80,100}=*$/), auth: z.string().regex(/^[\w-]{16,32}=*$/) }) });

export async function SavePushSubscription(Actor: Viewer, Input: unknown) {
	if (!Env.VAPID_PUBLIC_KEY || !Env.VAPID_PRIVATE_KEY) throw new AppError("Push notifications are not available on this server yet.");
	const Data = Subscription.parse(Input);
	await RateLimit(`push:${Actor.Id}`, 30, 3600);
	const Values = { UserId: Actor.Id, P256dh: Data.keys.p256dh, Auth: Data.keys.auth };
	await Db.insert(Tables.PushSubscriptions).values({ Endpoint: Data.endpoint, ...Values }).onConflictDoUpdate({ target: Tables.PushSubscriptions.Endpoint, set: Values });
	await Db.execute(sql`delete from push_subscriptions where user_id = ${Actor.Id} and endpoint not in (select endpoint from push_subscriptions where user_id = ${Actor.Id} order by created_at desc limit 10)`);
}

export async function RemovePushSubscription(Value: unknown) {
	const Target = z.string().max(1000).parse(Value);
	await Db.delete(Tables.PushSubscriptions).where(eq(Tables.PushSubscriptions.Endpoint, Target));
}
