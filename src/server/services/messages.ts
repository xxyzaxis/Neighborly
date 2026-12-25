import "server-only";

import { and, eq, inArray, isNull, ne, or, sql, type SQL } from "drizzle-orm";
import { z } from "zod";

import { Track } from "../audit";
import { Db, Tables, type Executor, type Transaction } from "../db";
import { AppError } from "../errors";
import { AttachMedia, DeleteMediaFiles } from "../media";
import { Notify } from "../notify";
import { FindMembership, HasBlocked, NotBlockedBy, RequireGoodStanding } from "../permissions";
import { RateLimit } from "../ratelimit";
import type { Viewer } from "../session";

export type MessageContext = { ListingId: string } | { EventId: string } | { HelpRequestId: string } | { BusinessId: string };
export type ConversationFilter = "all" | "unread" | "requests";
export type SubjectView = { Kind: "listing" | "event" | "help" | "business"; Title: string; Href: string; MediaId: string | null; Status: string | null; PriceCents: number | null; Currency: string; StartsAt: Date | null };
export type MessageView = { Id: string; IsMine: boolean; Body: string; MediaId: string | null; Width: number | null; Height: number | null; IsDeleted: boolean; IsSeen: boolean; CreatedAt: Date };

const Body = z.string().trim().max(4000, "Keep the message under 4,000 characters.");
const StartInput = z.object({
	UserId: z.string().min(1).max(100),
	Context: z.union([z.strictObject({ ListingId: z.uuid() }), z.strictObject({ EventId: z.uuid() }), z.strictObject({ HelpRequestId: z.uuid() }), z.strictObject({ BusinessId: z.uuid() })]).nullish(),
	Body: Body.min(1, "Write a message first."),
});
const SendInput = z.object({ ConversationId: z.uuid(), Id: z.uuid(), Body, MediaId: z.uuid().nullish() }).refine((Value) => Value.Body.length > 0 || Value.MediaId, { message: "Write a message first.", path: ["Body"] });

async function FindSubject(Actor: Viewer, PersonId: string, Context: MessageContext) {
	const Missing = () => new AppError("What you are writing about is no longer available.", "not_found");
	if ("BusinessId" in Context) {
		const [Found] = await Db.select().from(Tables.Businesses).where(and(eq(Tables.Businesses.Id, Context.BusinessId), isNull(Tables.Businesses.RemovedAt)));
		if (!Found || (Found.OwnerId !== PersonId && Found.OwnerId !== Actor.Id)) throw Missing();
		return { CommunityId: null, IsInvited: Found.OwnerId === PersonId };
	}
	const Load = async () => {
		if ("ListingId" in Context) {
			const [Found] = await Db.select().from(Tables.Listings).where(and(eq(Tables.Listings.Id, Context.ListingId), isNull(Tables.Listings.RemovedAt), isNull(Tables.Listings.DeletedAt)));
			return Found && { CommunityId: Found.CommunityId, OwnerId: Found.SellerId, IsPublic: false, IsOpen: ["available", "reserved"].includes(Found.Status) && Found.ExpiresAt > new Date() };
		}
		if ("EventId" in Context) {
			const [Found] = await Db.select().from(Tables.Events).where(and(eq(Tables.Events.Id, Context.EventId), isNull(Tables.Events.RemovedAt)));
			return Found && { CommunityId: Found.CommunityId, OwnerId: Found.OrganizerId, IsPublic: Found.Visibility === "public", IsOpen: Found.EndsAt.getTime() > Date.now() - 7 * 86_400_000 };
		}
		const [Found] = await Db.select().from(Tables.HelpRequests).where(and(eq(Tables.HelpRequests.Id, Context.HelpRequestId), isNull(Tables.HelpRequests.RemovedAt), isNull(Tables.HelpRequests.DeletedAt)));
		if (!Found) return undefined;
		const [Response] = await Db.select().from(Tables.HelpResponses).where(and(eq(Tables.HelpResponses.HelpRequestId, Found.Id), eq(Tables.HelpResponses.UserId, PersonId), isNull(Tables.HelpResponses.WithdrawnAt)));
		return { CommunityId: Found.CommunityId, OwnerId: Found.AuthorId === Actor.Id && Response ? PersonId : Found.AuthorId, IsPublic: false, IsOpen: !["completed", "cancelled"].includes(Found.Status) };
	};
	const Found = await Load();
	if (!Found || (Found.OwnerId !== PersonId && Found.OwnerId !== Actor.Id)) throw Missing();
	if (!Found.IsPublic && (await FindMembership(Actor.Id, Found.CommunityId))?.Membership.Status !== "active") throw Missing();
	return { CommunityId: Found.CommunityId, IsInvited: Found.OwnerId === PersonId && Found.IsOpen };
}

async function ShareCommunity(First: string, Second: string) {
	const Rows = await Db.execute(sql`
		select 1 from memberships a join memberships b on b.community_id = a.community_id and b.user_id = ${Second} and b.status = 'active'
		join communities c on c.id = a.community_id and c.deleted_at is null
		where a.user_id = ${First} and a.status = 'active' limit 1`);
	return Rows.rows.length > 0;
}

async function Append(Connection: Transaction, Actor: Viewer, Message: { Id: string; ConversationId: string; Body: string; MediaId?: string | null; IsWithheld: boolean }) {
	const [Added] = await Connection.insert(Tables.Messages).values({ ...Message, SenderId: Actor.Id, CreatedAt: sql`clock_timestamp()` as never }).onConflictDoNothing().returning();
	if (!Added) {
		const [Same] = await Connection.select().from(Tables.Messages).where(and(eq(Tables.Messages.Id, Message.Id), eq(Tables.Messages.ConversationId, Message.ConversationId), eq(Tables.Messages.SenderId, Actor.Id)));
		if (!Same) throw new AppError("This message could not be sent. Write it again.", "conflict");
		return false;
	}
	await Connection.update(Tables.Conversations).set({ LastMessageAt: sql`(select created_at from messages where id = ${Message.Id})` as never }).where(eq(Tables.Conversations.Id, Message.ConversationId));
	await Connection.update(Tables.ConversationMembers).set({ State: "accepted", LastReadAt: sql`(select created_at from messages where id = ${Message.Id})` as never }).where(and(eq(Tables.ConversationMembers.ConversationId, Message.ConversationId), eq(Tables.ConversationMembers.UserId, Actor.Id)));
	return true;
}

async function Announce(Actor: Viewer, ConversationId: string) {
	const [Other] = await Db.select().from(Tables.ConversationMembers).where(and(eq(Tables.ConversationMembers.ConversationId, ConversationId), ne(Tables.ConversationMembers.UserId, Actor.Id)));
	if (!Other || Other.MutedAt || Other.State === "declined") return;
	await Notify([Other.UserId], {
		Kind: "message",
		...(Other.State === "request" ? { Template: "{name} would like to write to you" } : { Template: "{name} sent you a message" }),
		Params: { name: Actor.Name },
		Href: `/messages/${ConversationId}`,
		ActorId: Actor.Id,
		GroupKey: `conversation:${ConversationId}`,
	});
}

function ReachesReader(ReaderId: string, Message: SQL = sql`x`) {
	return sql`(not ${Message}.is_withheld or ${Message}.sender_id = ${ReaderId})`;
}

async function RequirePendingRoom(Connection: Transaction, Actor: Viewer, OtherId: string) {
	const Sent = await Connection.execute<{ total: number }>(sql`
		select count(*)::int as total from messages x join conversation_members o on o.conversation_id = x.conversation_id and o.user_id = ${OtherId} and o.state <> 'accepted' where x.sender_id = ${Actor.Id} and (o.state = 'declined' or x.created_at > coalesce(o.declined_at, '-infinity'))`);
	if (Sent.rows[0]!.total >= 3) throw new AppError("You can write more once they accept your request.", "forbidden");
}

async function ListRooms(Actor: Viewer, OtherId: string) {
	const Found = await Db.execute<{ pair_key: string; state: "accepted" | "request" | "declined"; has_replied: boolean }>(sql`
		select c.pair_key, o.state, exists (select 1 from messages x where x.conversation_id = c.id and x.sender_id = ${OtherId}) as has_replied
		from conversation_members m join conversation_members o on o.conversation_id = m.conversation_id and o.user_id = ${OtherId} join conversations c on c.id = m.conversation_id
		where m.user_id = ${Actor.Id}`);
	return Found.rows;
}

async function IsLifted(Actor: Viewer, OtherId: string, Connection: Executor = Db) {
	const Found = await Connection.execute<{ is_lifted: boolean }>(sql`
		with declined as (
			select max(coalesce(o.declined_at, c.created_at)) as at from conversation_members m join conversation_members o on o.conversation_id = m.conversation_id and o.user_id = ${OtherId} and o.state = 'declined' join conversations c on c.id = m.conversation_id
			where m.user_id = ${Actor.Id})
		select exists (
			select 1 from memberships a join memberships b on b.community_id = a.community_id and b.user_id = ${OtherId} and b.status = 'active' join communities c on c.id = a.community_id and c.deleted_at is null
			where a.user_id = ${Actor.Id} and a.status = 'active' and greatest(a.created_at, b.created_at) > d.at
		) or exists (
			select 1 from messages x join conversation_members m on m.conversation_id = x.conversation_id and m.user_id = ${Actor.Id} where x.sender_id = ${OtherId} and x.created_at > d.at
		) as is_lifted from declined d where d.at is not null`);
	return Found.rows[0]?.is_lifted ?? false;
}

export async function StartConversation(Actor: Viewer, Input: { UserId: string; Context?: MessageContext | null; Body: string }) {
	const Data = StartInput.parse(Input);
	RequireGoodStanding(Actor);
	if (Data.UserId === Actor.Id) throw new AppError("You cannot send a message to yourself.");
	await RateLimit(`message:start:${Actor.Id}`, 20, 3600);
	const [Person] = await Db.select({ AllowMessages: Tables.Profiles.AllowMessages }).from(Tables.Profiles).where(eq(Tables.Profiles.UserId, Data.UserId));
	if (!Person) throw new AppError("This person is no longer on Neighborly.", "not_found");
	const Refused = () => new AppError("This person is not taking messages from you.", "forbidden");
	if (await HasBlocked(Actor.Id, Data.UserId)) throw new AppError("You blocked this person. Unblock them to write.", "forbidden");
	const IsIgnored = await HasBlocked(Data.UserId, Actor.Id);
	const Context = Data.Context ?? null;
	const Subject = Context ? await FindSubject(Actor, Data.UserId, Context) : null;
	const PairKey = [...[Actor.Id, Data.UserId].sort(), ...Object.entries(Context ?? {}).flat()].join(":");
	const Rooms = await ListRooms(Actor, Data.UserId);
	const WasDeclined = Rooms.some((Room) => Room.state === "declined");
	const IsReopened = WasDeclined && (await IsLifted(Actor, Data.UserId));
	const IsDeclined = WasDeclined && !IsReopened;
	const Known = await ShareCommunity(Actor.Id, Data.UserId);
	const IsDirect = Rooms.some((Room) => Room.state === "accepted" && Room.has_replied) || Person.AllowMessages === "everyone" || (Subject?.IsInvited && (Known || "BusinessId" in Context!)) || (Person.AllowMessages === "neighbors" && Known);
	const IsNew = !Rooms.some((Room) => Room.pair_key === PairKey);
	if (IsNew) {
		if (Person.AllowMessages === "nobody" && !Subject?.IsInvited && !IsDirect) throw Refused();
		if (Rooms.length === 0) await RateLimit(`message:first:${Actor.Id}`, 25, 86_400);
		if (!IsDirect) await RateLimit(`message:request:${Actor.Id}`, 8, 86_400);
	}
	const { ConversationId, IsWithheld } = await Db.transaction(async (Connection) => {
		await Connection.execute(sql`select pg_advisory_xact_lock(hashtextextended(${[Actor.Id, Data.UserId].sort().join(":")}, 0))`);
		const [Created] = await Connection.insert(Tables.Conversations).values({ PairKey, ...Context }).onConflictDoNothing().returning();
		const Room = Created ?? (await Connection.select().from(Tables.Conversations).where(eq(Tables.Conversations.PairKey, PairKey)).for("update"))[0]!;
		let State: "accepted" | "request" | "declined";
		if (Created) {
			State = IsDeclined && !Subject?.IsInvited ? "declined" : IsDirect && !IsDeclined ? "accepted" : "request";
			if (State !== "accepted") await RequirePendingRoom(Connection, Actor, Data.UserId);
			await Connection.insert(Tables.ConversationMembers).values([{ ConversationId: Room.Id, UserId: Actor.Id }, { ConversationId: Room.Id, UserId: Data.UserId, State }]);
		} else {
			const [Other] = await Connection.select().from(Tables.ConversationMembers).where(and(eq(Tables.ConversationMembers.ConversationId, Room.Id), eq(Tables.ConversationMembers.UserId, Data.UserId)));
			if (!Other) throw new AppError("This person is no longer on Neighborly.", "not_found");
			State = Other.State === "declined" ? (IsReopened ? (IsDirect ? "accepted" : "request") : Subject?.IsInvited && !IsIgnored ? "request" : "declined") : Other.State === "request" && IsDirect ? "accepted" : Other.State;
			if (State !== Other.State) await SetState(Connection, Room.Id, Data.UserId, State, IsReopened);
			if (State !== "accepted") await RequirePendingRoom(Connection, Actor, Data.UserId);
		}
		const IsWithheld = IsIgnored || State === "declined";
		await Append(Connection, Actor, { Id: crypto.randomUUID(), ConversationId: Room.Id, Body: Data.Body, IsWithheld });
		return { ConversationId: Room.Id, IsWithheld };
	});
	if (!IsWithheld) await Announce(Actor, ConversationId);
	if (IsNew) await Track("conversation_started", Actor, Subject?.CommunityId ?? null);
	return { ConversationId };
}

async function SetState(Connection: Executor, ConversationId: string, UserId: string, State: "accepted" | "request" | "declined", IsReopened = false) {
	await Connection.update(Tables.ConversationMembers).set({ State, DeclinedAt: State === "declined" || (State === "request" && IsReopened) ? (sql`clock_timestamp()` as never) : null }).where(and(eq(Tables.ConversationMembers.ConversationId, ConversationId), eq(Tables.ConversationMembers.UserId, UserId)));
}

async function RequireSeat(Actor: Viewer, ConversationId: string) {
	if (!z.uuid().safeParse(ConversationId).success) throw new AppError("Not found.", "not_found");
	const [Seat] = await Db.select().from(Tables.ConversationMembers).where(and(eq(Tables.ConversationMembers.ConversationId, ConversationId), eq(Tables.ConversationMembers.UserId, Actor.Id)));
	if (!Seat) throw new AppError("Not found.", "not_found");
	return Seat;
}

async function ReadReopened(Actor: Viewer, OtherId: string) {
	const [Person] = await Db.select({ AllowMessages: Tables.Profiles.AllowMessages }).from(Tables.Profiles).where(eq(Tables.Profiles.UserId, OtherId));
	const IsOpen = Person?.AllowMessages === "everyone" || (Person?.AllowMessages === "neighbors" && (await ShareCommunity(Actor.Id, OtherId))) || (await ListRooms(Actor, OtherId)).some((Room) => Room.has_replied);
	return IsOpen ? ("accepted" as const) : ("request" as const);
}

export async function SendMessage(Actor: Viewer, Input: z.input<typeof SendInput>) {
	const Data = SendInput.parse(Input);
	RequireGoodStanding(Actor);
	await RequireSeat(Actor, Data.ConversationId);
	await RateLimit(`message:send:${Actor.Id}`, 40, 60);
	await RateLimit(`message:hour:${Actor.Id}`, 400, 3600);
	const [Partner] = await Db.select({ Id: Tables.ConversationMembers.UserId }).from(Tables.ConversationMembers).where(and(eq(Tables.ConversationMembers.ConversationId, Data.ConversationId), ne(Tables.ConversationMembers.UserId, Actor.Id)));
	if (Partner && (await HasBlocked(Actor.Id, Partner.Id))) throw new AppError("You can no longer write in this conversation.", "forbidden");
	const IsDelivered = await Db.transaction(async (Connection) => {
		await Connection.select().from(Tables.Conversations).where(eq(Tables.Conversations.Id, Data.ConversationId)).for("update");
		const [Other] = await Connection.select().from(Tables.ConversationMembers).where(and(eq(Tables.ConversationMembers.ConversationId, Data.ConversationId), ne(Tables.ConversationMembers.UserId, Actor.Id)));
		if (!Other) throw new AppError("This person is no longer on Neighborly.", "not_found");
		if (Other.State === "declined" && (await IsLifted(Actor, Other.UserId, Connection))) {
			Other.State = await ReadReopened(Actor, Other.UserId);
			await SetState(Connection, Data.ConversationId, Other.UserId, Other.State, true);
		}
		const [Already] = await Connection.select({ Id: Tables.Messages.Id }).from(Tables.Messages).where(eq(Tables.Messages.Id, Data.Id));
		if (Other.State !== "accepted" && !Already) {
			if (Data.MediaId) throw new AppError("You can send photos once they accept your request.", "forbidden");
			await RequirePendingRoom(Connection, Actor, Other.UserId);
		}
		if (Data.MediaId && !Already) await AttachMedia(Actor, [Data.MediaId], "conversation", Data.ConversationId, Connection);
		const IsWithheld = Other.State === "declined" || (await HasBlocked(Other.UserId, Actor.Id));
		return (await Append(Connection, Actor, { ...Data, IsWithheld })) && !IsWithheld;
	});
	if (IsDelivered) await Announce(Actor, Data.ConversationId);
}

export async function ReadThread(Actor: Viewer, ConversationId: string, Before?: string) {
	const Seat = await RequireSeat(Actor, ConversationId);
	if (Before && !z.uuid().safeParse(Before).success) throw new AppError("Not found.", "not_found");
	const [[Room], [Other], Rows] = await Promise.all([
		Db.select().from(Tables.Conversations).where(eq(Tables.Conversations.Id, ConversationId)),
		Db.select({ Id: Tables.user.id, Name: Tables.user.name, Image: Tables.user.image, State: Tables.ConversationMembers.State, LastReadAt: Tables.ConversationMembers.LastReadAt, ShowReadStatus: Tables.Profiles.ShowReadStatus, IsBlockedByMe: sql<boolean>`exists (select 1 from blocks where blocker_id = ${Actor.Id} and blocked_id = ${Tables.user.id})` })
			.from(Tables.ConversationMembers)
			.innerJoin(Tables.user, eq(Tables.user.id, Tables.ConversationMembers.UserId))
			.innerJoin(Tables.Profiles, eq(Tables.Profiles.UserId, Tables.user.id))
			.where(and(eq(Tables.ConversationMembers.ConversationId, ConversationId), ne(Tables.ConversationMembers.UserId, Actor.Id))),
		Db.select({ Message: Tables.Messages, Width: Tables.Media.Width, Height: Tables.Media.Height, IsSeen: sql<boolean>`coalesce(${Tables.Messages.CreatedAt} <= (select last_read_at from conversation_members where conversation_id = ${ConversationId} and user_id <> ${Actor.Id}), false)` })
			.from(Tables.Messages)
			.leftJoin(Tables.Media, eq(Tables.Media.Id, Tables.Messages.MediaId))
			.where(and(
				eq(Tables.Messages.ConversationId, ConversationId),
				ReachesReader(Actor.Id, sql`messages`),
				sql`${Tables.Messages.CreatedAt} > coalesce((select cleared_at from conversation_members where conversation_id = ${ConversationId} and user_id = ${Actor.Id}), '-infinity')`,
				Before ? sql`(${Tables.Messages.CreatedAt}, ${Tables.Messages.Id}) < (select created_at, id from messages where id = ${Before} and conversation_id = ${ConversationId})` : undefined,
			))
			.orderBy(sql`${Tables.Messages.CreatedAt} desc, ${Tables.Messages.Id} desc`)
			.limit(31),
	]);
	const [Mine] = await Db.select({ ShowReadStatus: Tables.Profiles.ShowReadStatus }).from(Tables.Profiles).where(eq(Tables.Profiles.UserId, Actor.Id));
	const ShowsSeen = Boolean(Mine?.ShowReadStatus && Other?.ShowReadStatus && Other.State === "accepted" && !Other.IsBlockedByMe);
	const IsReopened = Other?.State === "declined" && (await IsLifted(Actor, Other.Id)) && (await ReadReopened(Actor, Other.Id)) === "accepted";
	const Closed = !Other ? "left" : Other.IsBlockedByMe ? "blocked" : null;
	return {
		Id: ConversationId,
		Person: Other ? { Id: Other.Id, Name: Other.Name, Image: Other.Image } : null,
		State: Seat.State,
		IsPending: Boolean(Other && Other.State !== "accepted" && !IsReopened),
		IsMuted: Seat.MutedAt !== null,
		Closed: Closed as "left" | "blocked" | null,
		Subject: Before ? null : await LoadSubject(Actor, Room!),
		Messages: Rows.slice(0, 30).reverse().map(({ Message, Width, Height, IsSeen }): MessageView => {
			const IsMine = Message.SenderId === Actor.Id;
			const IsDeleted = Message.DeletedAt !== null;
			return { Id: Message.Id, IsMine, Body: IsDeleted ? "" : Message.Body, MediaId: IsDeleted ? null : Message.MediaId, Width, Height, IsDeleted, IsSeen: IsMine && ShowsSeen && IsSeen && !Message.IsWithheld, CreatedAt: Message.CreatedAt };
		}),
		HasOlder: Rows.length > 30,
	};
}

export type ThreadView = Awaited<ReturnType<typeof ReadThread>>;

async function LoadSubject(Actor: Viewer, Room: typeof Tables.Conversations.$inferSelect): Promise<SubjectView | null> {
	const Blank = { MediaId: null, Status: null, PriceCents: null, Currency: "EUR", StartsAt: null };
	const CanSee = async (CommunityId: string) => (await FindMembership(Actor.Id, CommunityId))?.Membership.Status === "active";
	if (Room.ListingId) {
		const [Found] = await Db.select({ Row: Tables.Listings, MediaId: sql<string | null>`(select media_id from listing_media where listing_id = ${Tables.Listings.Id} order by position limit 1)` }).from(Tables.Listings).where(and(eq(Tables.Listings.Id, Room.ListingId), isNull(Tables.Listings.RemovedAt), isNull(Tables.Listings.DeletedAt)));
		if (!Found || !(await CanSee(Found.Row.CommunityId))) return null;
		return { ...Blank, Kind: "listing", Title: Found.Row.Title, Href: `/market/${Found.Row.Id}`, MediaId: Found.MediaId, Status: Found.Row.Status, PriceCents: Found.Row.PriceCents, Currency: Found.Row.Currency };
	}
	if (Room.EventId) {
		const [Found] = await Db.select().from(Tables.Events).where(and(eq(Tables.Events.Id, Room.EventId), isNull(Tables.Events.RemovedAt)));
		if (!Found || (Found.Visibility !== "public" && !(await CanSee(Found.CommunityId)))) return null;
		return { ...Blank, Kind: "event", Title: Found.Title, Href: `/events/${Found.Id}`, MediaId: Found.CoverId, StartsAt: Found.StartsAt };
	}
	if (Room.HelpRequestId) {
		const [Found] = await Db.select().from(Tables.HelpRequests).where(and(eq(Tables.HelpRequests.Id, Room.HelpRequestId), isNull(Tables.HelpRequests.RemovedAt), isNull(Tables.HelpRequests.DeletedAt)));
		if (!Found || !(await CanSee(Found.CommunityId))) return null;
		return { ...Blank, Kind: "help", Title: Found.Title, Href: `/help/${Found.Id}`, Status: Found.Status };
	}
	if (Room.BusinessId) {
		const [Found] = await Db.select().from(Tables.Businesses).where(and(eq(Tables.Businesses.Id, Room.BusinessId), isNull(Tables.Businesses.RemovedAt)));
		return Found ? { ...Blank, Kind: "business", Title: Found.Name, Href: `/directory/${Found.Slug}`, MediaId: Found.LogoId } : null;
	}
	return null;
}

export async function ListConversations(Actor: Viewer, Filter: ConversationFilter = "all", Before?: string) {
	const Cursor = Before && /^[\d :.+-]{10,40}$/.test(Before) ? Before : null;
	const Unread = sql`exists (select 1 from messages u where u.conversation_id = c.id and u.sender_id is distinct from ${Actor.Id} and not u.is_withheld and u.deleted_at is null and u.created_at > greatest(coalesce(m.last_read_at, '-infinity'), coalesce(m.cleared_at, '-infinity')))`;
	const Found = await Db.execute<{ id: string; person_id: string | null; name: string | null; image: string | null; body: string; has_image: boolean; is_deleted: boolean; is_mine: boolean; is_unread: boolean; is_muted: boolean; subject: string | null; at: string; cursor: string }>(sql`
		select c.id, p.id as person_id, p.name, p.image, left(last.body, 140) as body, last.media_id is not null as has_image, last.deleted_at is not null as is_deleted, last.sender_id is not distinct from ${Actor.Id} as is_mine,
			${Unread} as is_unread, m.muted_at is not null as is_muted, last.created_at as at, last.created_at::text as cursor,
			coalesce(
				(select l.title from listings l join memberships s on s.community_id = l.community_id and s.user_id = ${Actor.Id} and s.status = 'active' where l.id = c.listing_id and l.removed_at is null and l.deleted_at is null),
				(select e.title from events e where e.id = c.event_id and e.removed_at is null and (e.visibility = 'public' or exists (select 1 from memberships s where s.community_id = e.community_id and s.user_id = ${Actor.Id} and s.status = 'active'))),
				(select h.title from help_requests h join memberships s on s.community_id = h.community_id and s.user_id = ${Actor.Id} and s.status = 'active' where h.id = c.help_request_id and h.removed_at is null and h.deleted_at is null),
				(select b.name from businesses b where b.id = c.business_id and b.removed_at is null)) as subject
		from conversation_members m
		join conversations c on c.id = m.conversation_id
		left join conversation_members o on o.conversation_id = c.id and o.user_id <> ${Actor.Id}
		left join "user" p on p.id = o.user_id
		join lateral (select x.* from messages x where x.conversation_id = c.id and ${ReachesReader(Actor.Id)} and x.created_at > coalesce(m.cleared_at, '-infinity') order by x.created_at desc, x.id desc limit 1) last on true
		where m.user_id = ${Actor.Id} and m.state = ${Filter === "requests" ? "request" : "accepted"} and ${NotBlockedBy(Actor.Id, sql`o.user_id`)}
			${Filter === "unread" ? sql`and ${Unread}` : sql``} ${Cursor ? sql`and last.created_at < ${Cursor}::timestamptz` : sql``}
		order by last.created_at desc limit 31`);
	const Rows = Found.rows.slice(0, 30);
	return {
		Items: Rows.map((Row) => ({ Id: Row.id, Name: Row.name, PersonId: Row.person_id, Image: Row.image, Preview: Row.is_deleted ? "" : Row.body, HasImage: Row.has_image, IsDeleted: Row.is_deleted, IsMine: Row.is_mine, IsUnread: Row.is_unread, IsMuted: Row.is_muted, Subject: Row.subject, At: new Date(Row.at) })),
		Next: Found.rows.length > 30 ? Rows.at(-1)!.cursor : null,
		Requests: await CountRequests(Actor),
	};
}

export type ConversationPage = Awaited<ReturnType<typeof ListConversations>>;

export async function ListConversationsWith(Actor: Viewer, PersonId: string) {
	const [Person] = await Db.select({ Id: Tables.user.id, Name: Tables.user.name }).from(Tables.user).where(eq(Tables.user.id, PersonId));
	if (!Person) throw new AppError("Not found.", "not_found");
	const Found = await Db.execute<{ id: string; at: string; said: { Id: string; Body: string; CreatedAt: string }[] }>(sql`
		select c.id, last.created_at as at, coalesce((
			select json_agg(json_build_object('Id', s.id, 'Body', left(s.body, 300), 'CreatedAt', s.created_at) order by s.created_at desc)
			from (select x.* from messages x where x.conversation_id = c.id and x.sender_id = ${PersonId} and not x.is_withheld and x.deleted_at is null and x.created_at > coalesce(m.cleared_at, '-infinity') order by x.created_at desc limit 60) s), '[]') as said
		from conversation_members m
		join conversation_members o on o.conversation_id = m.conversation_id and o.user_id = ${PersonId}
		join conversations c on c.id = m.conversation_id
		join lateral (select x.created_at from messages x where x.conversation_id = c.id and ${ReachesReader(Actor.Id)} and x.created_at > coalesce(m.cleared_at, '-infinity') order by x.created_at desc limit 1) last on true
		where m.user_id = ${Actor.Id} and o.user_id <> m.user_id
		order by last.created_at desc limit 50`);
	const Rooms = Found.rows.length > 0 ? await Db.select().from(Tables.Conversations).where(inArray(Tables.Conversations.Id, Found.rows.map((Row) => Row.id))) : [];
	const Subjects = new Map(await Promise.all(Rooms.map(async (Room) => [Room.Id, (await LoadSubject(Actor, Room))?.Title ?? null] as const)));
	return {
		Person,
		Items: Found.rows.map((Row) => ({ Id: Row.id, Subject: Subjects.get(Row.id) ?? null, At: new Date(Row.at), Said: Row.said.map((Item) => ({ ...Item, CreatedAt: new Date(Item.CreatedAt) })) })),
	};
}

async function CountRequests(Actor: Viewer) {
	const Found = await Db.execute<{ total: string }>(sql`
		select count(*) as total from conversation_members m join conversation_members o on o.conversation_id = m.conversation_id and o.user_id <> m.user_id
		where m.user_id = ${Actor.Id} and m.state = 'request' and ${NotBlockedBy(Actor.Id, sql`o.user_id`)}
			and exists (select 1 from messages x where x.conversation_id = m.conversation_id and ${ReachesReader(Actor.Id)} and x.created_at > coalesce(m.cleared_at, '-infinity'))`);
	return Number(Found.rows[0]!.total);
}

export async function AnswerRequest(Actor: Viewer, ConversationId: string, IsAccepted: boolean) {
	if (IsAccepted) RequireGoodStanding(Actor);
	const Seat = await RequireSeat(Actor, ConversationId);
	if (Seat.State === "accepted") return;
	await SetState(Db, ConversationId, Actor.Id, IsAccepted ? "accepted" : "declined");
	if (!IsAccepted) return;
	const [Other] = await Db.select().from(Tables.ConversationMembers).where(and(eq(Tables.ConversationMembers.ConversationId, ConversationId), ne(Tables.ConversationMembers.UserId, Actor.Id)));
	if (Other && !Other.MutedAt) await Notify([Other.UserId], { Kind: "message", Template: "{name} accepted your message request", Params: { name: Actor.Name }, Href: `/messages/${ConversationId}`, ActorId: Actor.Id, GroupKey: `conversation:${ConversationId}` });
}

export async function MarkThreadRead(Actor: Viewer, ConversationId: string, MessageId: string) {
	await RequireSeat(Actor, ConversationId);
	z.uuid().parse(MessageId);
	await Db.execute(sql`
		update conversation_members set last_read_at = greatest(coalesce(last_read_at, '-infinity'), x.created_at)
		from messages x where x.id = ${MessageId} and x.conversation_id = ${ConversationId} and conversation_members.conversation_id = ${ConversationId} and conversation_members.user_id = ${Actor.Id}
			and not exists (select 1 from conversation_members o join blocks b on b.blocker_id = ${Actor.Id} and b.blocked_id = o.user_id where o.conversation_id = ${ConversationId})`);
	await Db.update(Tables.Notifications).set({ ReadAt: new Date() }).where(and(eq(Tables.Notifications.UserId, Actor.Id), eq(Tables.Notifications.GroupKey, `conversation:${ConversationId}`), isNull(Tables.Notifications.ReadAt)));
}

export async function MuteThread(Actor: Viewer, ConversationId: string, IsMuted: boolean) {
	await RequireSeat(Actor, ConversationId);
	await Db.update(Tables.ConversationMembers).set({ MutedAt: IsMuted ? new Date() : null }).where(and(eq(Tables.ConversationMembers.ConversationId, ConversationId), eq(Tables.ConversationMembers.UserId, Actor.Id)));
}

export async function ClearThread(Actor: Viewer, ConversationId: string) {
	await RequireSeat(Actor, ConversationId);
	await Db.update(Tables.ConversationMembers).set({ ClearedAt: sql`clock_timestamp()` as never }).where(and(eq(Tables.ConversationMembers.ConversationId, ConversationId), eq(Tables.ConversationMembers.UserId, Actor.Id)));
}

export async function DeleteMessage(Actor: Viewer, MessageId: string) {
	z.uuid().parse(MessageId);
	const [Found] = await Db.select().from(Tables.Messages).where(and(eq(Tables.Messages.Id, MessageId), eq(Tables.Messages.SenderId, Actor.Id)));
	if (!Found) throw new AppError("Not found.", "not_found");
	if (Found.DeletedAt) return;
	const IsEvidence = (await Db.$count(Tables.Reports, or(eq(Tables.Reports.MessageId, MessageId), Found.MediaId ? sql`${Tables.Reports.Snapshot}->'MediaIds' ? ${Found.MediaId}` : undefined))) > 0;
	await Db.update(Tables.Messages).set({ DeletedAt: new Date(), ...(IsEvidence ? {} : { Body: "", MediaId: null }) }).where(eq(Tables.Messages.Id, MessageId));
	if (!Found.MediaId) return;
	if (IsEvidence) await Db.update(Tables.Media).set({ Scope: "private", ScopeId: null }).where(eq(Tables.Media.Id, Found.MediaId));
	else await RemoveFiles([Found.MediaId]);
}

async function RemoveFiles(MediaIds: string[]) {
	const Removed = await Db.delete(Tables.Media).where(and(sql`${Tables.Media.Id} = any(${sql.param(MediaIds)}::uuid[])`, eq(Tables.Media.Scope, "conversation"), sql`not exists (select 1 from messages where media_id = ${Tables.Media.Id})`)).returning({ Key: Tables.Media.Key });
	await DeleteMediaFiles(Removed.map((Row) => Row.Key));
}

export async function PurgeClearedMessages() {
	const Removed = await Db.execute<{ media_id: string | null }>(sql`
		delete from messages where id in (
			select x.id from messages x where x.created_at <= (select min(coalesce(m.cleared_at, '-infinity')) from conversation_members m where m.conversation_id = x.conversation_id)
			and not exists (select 1 from reports r where r.message_id = x.id) limit 1000)
		returning media_id`);
	const MediaIds = Removed.rows.flatMap((Row) => (Row.media_id ? [Row.media_id] : []));
	if (MediaIds.length > 0) await RemoveFiles(MediaIds);
	const Empty = await Db.execute(sql`delete from conversations c where c.last_message_at < now() - interval '1 day' and not exists (select 1 from messages x where x.conversation_id = c.id)`);
	return Removed.rows.length + (Empty.rowCount ?? 0);
}
