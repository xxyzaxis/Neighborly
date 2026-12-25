import "server-only";

import { and, eq, inArray, isNull, sql } from "drizzle-orm";

import { NotificationDefaults, type NotificationKind } from "@/lib/catalog";

import { Db, Tables, type Executor } from "./db";

export type Notice = { Kind: NotificationKind; Template: string; Params?: Record<string, string>; Href: string; ActorId?: string; CommunityId?: string; GroupKey?: string; Priority?: "normal" | "important" | "urgent" };

export async function Notify(UserIds: string[], Notice: Notice, Connection: Executor = Db) {
	const Recipients = [...new Set(UserIds)].filter((Id) => Id !== Notice.ActorId);
	if (Recipients.length === 0) return;
	const Ignoring = Notice.ActorId
		? await Connection.execute<{ id: string }>(sql`select blocker_id as id from blocks where blocked_id = ${Notice.ActorId} union select blocked_id from blocks where blocker_id = ${Notice.ActorId} union select muter_id from mutes where muted_id = ${Notice.ActorId}`)
		: { rows: [] };
	const Ignored = new Set(Ignoring.rows.map((Row) => Row.id));
	const Quiet = Notice.CommunityId && !["announcement", "safety", "moderation"].includes(Notice.Kind)
		? await Connection.select({ Id: Tables.Memberships.UserId }).from(Tables.Memberships).where(and(eq(Tables.Memberships.CommunityId, Notice.CommunityId), eq(Tables.Memberships.Muted, true)))
		: [];
	for (const Row of Quiet) Ignored.add(Row.Id);
	const Allowed = Recipients.filter((Id) => !Ignored.has(Id));
	for (let Start = 0; Start < Allowed.length; Start += 500) {
		const Batch = Allowed.slice(Start, Start + 500);
		const Stored = await Connection.select().from(Tables.NotificationPreferences).where(and(inArray(Tables.NotificationPreferences.UserId, Batch), eq(Tables.NotificationPreferences.Kind, Notice.Kind)));
		const Already = Notice.GroupKey
			? await Connection.select({ Id: Tables.Notifications.UserId }).from(Tables.Notifications).where(and(inArray(Tables.Notifications.UserId, Batch), eq(Tables.Notifications.GroupKey, Notice.GroupKey), isNull(Tables.Notifications.ReadAt)))
			: [];
		const Pending = new Set(Already.map((Row) => Row.Id));
		if (Pending.size > 0) await Connection.update(Tables.Notifications).set({ Template: Notice.Template, Params: Notice.Params ?? {}, ActorId: Notice.ActorId, Href: Notice.Href, CreatedAt: new Date() }).where(and(inArray(Tables.Notifications.UserId, [...Pending]), eq(Tables.Notifications.GroupKey, Notice.GroupKey!), isNull(Tables.Notifications.ReadAt)));
		const Rows = Batch.filter((Id) => !Pending.has(Id)).flatMap((UserId) => {
			const Choice = Stored.find((Row) => Row.UserId === UserId) ?? NotificationDefaults[Notice.Kind];
			const IsMandatory = Notice.Kind === "moderation" || Notice.Priority === "urgent";
			if (!Choice.InApp && !Choice.Push && !Choice.Email && !IsMandatory) return [];
			return [{ UserId, ActorId: Notice.ActorId, CommunityId: Notice.CommunityId, Kind: Notice.Kind, Template: Notice.Template, Params: Notice.Params ?? {}, Href: Notice.Href, GroupKey: Notice.GroupKey, Priority: Notice.Priority ?? ("normal" as const), WantsPush: Choice.Push || Notice.Priority === "urgent", WantsEmail: Choice.Email, InApp: Choice.InApp || IsMandatory }];
		});
		if (Rows.length > 0) await Connection.insert(Tables.Notifications).values(Rows);
	}
}

export async function NotifyEach(Items: { UserId: string; Params: Record<string, string>; Href: string; CommunityId: string }[], Notice: { Kind: NotificationKind; Template: string }, Connection: Executor = Db) {
	for (let Start = 0; Start < Items.length; Start += 500) {
		const Batch = Items.slice(Start, Start + 500);
		const People = [...new Set(Batch.map((Item) => Item.UserId))];
		const Stored = await Connection.select().from(Tables.NotificationPreferences).where(and(inArray(Tables.NotificationPreferences.UserId, People), eq(Tables.NotificationPreferences.Kind, Notice.Kind)));
		const Quiet = await Connection.select({ UserId: Tables.Memberships.UserId, CommunityId: Tables.Memberships.CommunityId }).from(Tables.Memberships).where(and(inArray(Tables.Memberships.UserId, People), eq(Tables.Memberships.Muted, true)));
		const Muted = new Set(Quiet.map((Row) => `${Row.UserId} ${Row.CommunityId}`));
		const Choices = new Map(Stored.map((Row) => [Row.UserId, Row]));
		const Rows = Batch.flatMap((Item) => {
			const Choice = Choices.get(Item.UserId) ?? NotificationDefaults[Notice.Kind];
			if (Muted.has(`${Item.UserId} ${Item.CommunityId}`) || (!Choice.InApp && !Choice.Push && !Choice.Email)) return [];
			return [{ ...Item, ...Notice, WantsPush: Choice.Push, WantsEmail: Choice.Email, InApp: Choice.InApp }];
		});
		if (Rows.length > 0) await Connection.insert(Tables.Notifications).values(Rows);
	}
}

export async function ListMemberIds(CommunityId: string, Minimum: "member" | "moderator" | "admin" = "member", Connection: Executor = Db) {
	const Roles = Minimum === "member" ? (["member", "moderator", "admin", "owner"] as const) : Minimum === "moderator" ? (["moderator", "admin", "owner"] as const) : (["admin", "owner"] as const);
	const Rows = await Connection.select({ Id: Tables.Memberships.UserId }).from(Tables.Memberships).where(and(eq(Tables.Memberships.CommunityId, CommunityId), eq(Tables.Memberships.Status, "active"), inArray(Tables.Memberships.Role, [...Roles])));
	return Rows.map((Row) => Row.Id);
}
