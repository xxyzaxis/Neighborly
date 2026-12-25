import "server-only";

import { and, asc, count, desc, eq, inArray, isNull, ne, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { z } from "zod";

import { HelpCategories } from "@/lib/catalog";

import { Track } from "../audit";
import { Db, Tables, type Transaction } from "../db";
import { AppError } from "../errors";
import { Notify } from "../notify";
import { NotBlocked, RequireGoodStanding, RequireMember, RequireWriter } from "../permissions";
import { RateLimit } from "../ratelimit";
import type { Viewer } from "../session";
import { IsReadablePost, MatchesText, ParseId } from "./listings";
import { CreateCompanionPost, UpdateCompanionPost } from "./spine";

const { HelpRequests, HelpResponses, Posts, Communities, Memberships, user } = Tables;
const Helper = alias(user, "helper");

const Input = z.object({
	Direction: z.enum(["request", "offer"]),
	Title: z.string().trim().min(3, "Say in a few words what this is about.").max(100, "Keep the title under 100 characters."),
	Description: z.string().trim().max(3000, "Keep the description under 3,000 characters.").default(""),
	Category: z.enum(Object.keys(HelpCategories) as [keyof typeof HelpCategories], "Choose a category."),
	Reward: z.string().trim().max(80, "Keep the thank-you under 80 characters.").default(""),
	Timing: z.string().trim().max(80, "Keep the timing under 80 characters.").default(""),
	Area: z.string().trim().max(80, "Keep the area under 80 characters.").default(""),
});
export type HelpInput = z.input<typeof Input>;

const Filter = z.object({
	CommunityIds: z.array(z.uuid()).max(200),
	Direction: z.enum(["request", "offer"]),
	Category: z.enum(Object.keys(HelpCategories) as [keyof typeof HelpCategories]).optional().catch(undefined),
	Query: z.string().trim().max(80).optional().catch(undefined),
	Page: z.number().int().min(1).max(200).catch(1).default(1),
});

function CountResponses(Actor: Viewer) {
	return sql<number>`(select count(*)::int from help_responses r where r.help_request_id = ${HelpRequests.Id} and r.withdrawn_at is null and ${NotBlocked(Actor.Id, sql`r.user_id`)})`;
}

const Fields = {
	Id: HelpRequests.Id,
	Direction: HelpRequests.Direction,
	Title: HelpRequests.Title,
	Description: HelpRequests.Description,
	Category: HelpRequests.Category,
	Reward: HelpRequests.Reward,
	Timing: HelpRequests.Timing,
	Area: HelpRequests.Area,
	Status: HelpRequests.Status,
	CreatedAt: HelpRequests.CreatedAt,
	ClosedAt: HelpRequests.ClosedAt,
	AuthorId: HelpRequests.AuthorId,
	AuthorName: user.name,
	AuthorImage: user.image,
	CommunityId: HelpRequests.CommunityId,
	CommunityName: Communities.Name,
};

function Readable(Actor: Viewer) {
	return and(isNull(HelpRequests.RemovedAt), isNull(HelpRequests.DeletedAt), IsReadablePost(Actor.Id), NotBlocked(Actor.Id, HelpRequests.AuthorId));
}

export type HelpCard = Awaited<ReturnType<typeof ListHelp>>["Items"][number];

export async function ListHelp(Actor: Viewer, Raw: z.input<typeof Filter>) {
	const Query = Filter.parse(Raw);
	if (Query.CommunityIds.length === 0) return { Items: [], HasMore: false };
	const Rows = await Db.select({ ...Fields, ResponseCount: CountResponses(Actor) })
		.from(HelpRequests)
		.innerJoin(Posts, eq(Posts.HelpRequestId, HelpRequests.Id))
		.innerJoin(user, eq(user.id, HelpRequests.AuthorId))
		.innerJoin(Communities, eq(Communities.Id, HelpRequests.CommunityId))
		.where(
			and(
				Readable(Actor),
				inArray(HelpRequests.CommunityId, Query.CommunityIds),
				eq(HelpRequests.Direction, Query.Direction),
				inArray(HelpRequests.Status, ["open", "responses", "in_progress"]),
				Query.Category ? eq(HelpRequests.Category, Query.Category) : undefined,
				Query.Query ? MatchesText(Query.Query, HelpRequests.Title, HelpRequests.Description) : undefined,
			),
		)
		.orderBy(sql`${HelpRequests.Status} = 'in_progress'`, desc(HelpRequests.CreatedAt), desc(HelpRequests.Id))
		.limit(21)
		.offset((Query.Page - 1) * 20);
	return { Items: Rows.slice(0, 20), HasMore: Rows.length > 20 };
}

export async function ListMyHelp(Actor: Viewer) {
	const Rows = await Db.select({ ...Fields, ResponseCount: CountResponses(Actor), HelperId: HelpRequests.HelperId })
		.from(HelpRequests)
		.innerJoin(Posts, eq(Posts.HelpRequestId, HelpRequests.Id))
		.innerJoin(user, eq(user.id, HelpRequests.AuthorId))
		.innerJoin(Communities, eq(Communities.Id, HelpRequests.CommunityId))
		.where(and(Readable(Actor), inArray(HelpRequests.Status, ["open", "responses", "in_progress"]), sql`(${HelpRequests.AuthorId} = ${Actor.Id} or exists (select 1 from help_responses r where r.help_request_id = ${HelpRequests.Id} and r.user_id = ${Actor.Id} and r.withdrawn_at is null))`))
		.orderBy(desc(HelpRequests.CreatedAt))
		.limit(8);
	return Rows.map((Row) => ({ ...Row, IsMine: Row.AuthorId === Actor.Id }));
}

export async function ListThanks(Actor: Viewer, CommunityIds: string[]) {
	if (CommunityIds.length === 0) return { Notes: [], Finished: 0 };
	const Where = and(Readable(Actor), inArray(HelpRequests.CommunityId, CommunityIds), eq(HelpRequests.Status, "completed"));
	const [Notes, [Finished]] = await Promise.all([
		Db.select({ Id: HelpRequests.Id, Title: HelpRequests.Title, Note: HelpRequests.ThanksNote, ClosedAt: HelpRequests.ClosedAt, AuthorName: user.name, HelperName: Helper.name, HelperImage: Helper.image })
			.from(HelpRequests)
			.innerJoin(Posts, eq(Posts.HelpRequestId, HelpRequests.Id))
			.innerJoin(user, eq(user.id, HelpRequests.AuthorId))
			.innerJoin(Helper, eq(Helper.id, HelpRequests.HelperId))
			.where(and(Where, ne(HelpRequests.ThanksNote, ""), NotBlocked(Actor.Id, HelpRequests.HelperId)))
			.orderBy(desc(HelpRequests.ClosedAt))
			.limit(4),
		Db.select({ Total: count() }).from(HelpRequests).innerJoin(Posts, eq(Posts.HelpRequestId, HelpRequests.Id)).where(and(Where, sql`${HelpRequests.ClosedAt} > now() - interval '90 days'`)),
	]);
	return { Notes, Finished: Finished!.Total };
}

export async function GetHelp(Actor: Viewer, RawId: string) {
	const Id = ParseId(RawId);
	const [Row] = await Db.select({ ...Fields, ResponseCount: CountResponses(Actor), ThanksNote: HelpRequests.ThanksNote, HelperId: HelpRequests.HelperId, HelperName: Helper.name, HelperImage: Helper.image, PostId: Posts.Id, IsAuthorVerified: sql<boolean>`exists (select 1 from memberships v where v.community_id = ${HelpRequests.CommunityId} and v.user_id = ${HelpRequests.AuthorId} and v.verified_at is not null)` })
		.from(HelpRequests)
		.innerJoin(Posts, eq(Posts.HelpRequestId, HelpRequests.Id))
		.innerJoin(user, eq(user.id, HelpRequests.AuthorId))
		.leftJoin(Helper, eq(Helper.id, HelpRequests.HelperId))
		.innerJoin(Communities, eq(Communities.Id, HelpRequests.CommunityId))
		.where(and(eq(HelpRequests.Id, Id), Readable(Actor)));
	if (!Row) throw new AppError("Not found.", "not_found");
	const IsMine = Row.AuthorId === Actor.Id;
	const Responses = await Db.select({ Id: HelpResponses.Id, UserId: HelpResponses.UserId, Name: user.name, Image: user.image, Message: HelpResponses.Message, AcceptedAt: HelpResponses.AcceptedAt, CreatedAt: HelpResponses.CreatedAt, IsVerified: sql<boolean>`${Memberships.VerifiedAt} is not null` })
		.from(HelpResponses)
		.innerJoin(user, eq(user.id, HelpResponses.UserId))
		.innerJoin(Memberships, and(eq(Memberships.UserId, HelpResponses.UserId), eq(Memberships.CommunityId, Row.CommunityId), eq(Memberships.Status, "active")))
		.where(and(eq(HelpResponses.HelpRequestId, Id), isNull(HelpResponses.WithdrawnAt), IsMine ? NotBlocked(Actor.Id, HelpResponses.UserId) : eq(HelpResponses.UserId, Actor.Id)))
		.orderBy(sql`${HelpResponses.AcceptedAt} is null`, asc(HelpResponses.CreatedAt))
		.limit(50);
	const IsInvolved = IsMine || Row.HelperId === Actor.Id;
	return { ...Row, HelperId: IsInvolved || Row.Status === "completed" ? Row.HelperId : null, HelperName: IsInvolved || Row.Status === "completed" ? Row.HelperName : null, HelperImage: IsInvolved || Row.Status === "completed" ? Row.HelperImage : null, IsMine, Responses };
}

export async function CreateHelp(Actor: Viewer, Raw: HelpInput & { CommunityId: string }) {
	const CommunityId = ParseId(Raw.CommunityId);
	await RequireWriter(Actor, CommunityId);
	const Values = Input.parse(Raw);
	await RateLimit(`help:${Actor.Id}`, 10, 86_400);
	const Request = await Db.transaction(async (Work) => {
		const [Row] = await Work.insert(HelpRequests).values({ ...Values, CommunityId, AuthorId: Actor.Id }).returning();
		await CreateCompanionPost(Work, Actor, { CommunityId, Category: "help", Title: Values.Title, Body: Values.Description, Area: Values.Area, HelpRequestId: Row!.Id });
		return Row!;
	});
	await Track("help_created", Actor, CommunityId);
	return { Id: Request.Id };
}

async function Lock(Work: Transaction, RawId: string) {
	const [Row] = await Work.select({ Request: HelpRequests })
		.from(HelpRequests)
		.innerJoin(Posts, eq(Posts.HelpRequestId, HelpRequests.Id))
		.where(and(eq(HelpRequests.Id, ParseId(RawId)), isNull(HelpRequests.RemovedAt), isNull(HelpRequests.DeletedAt), isNull(Posts.RemovedAt)))
		.for("update", { of: HelpRequests });
	if (!Row) throw new AppError("Not found.", "not_found");
	return Row.Request;
}

async function LockOwn(Work: Transaction, Actor: Viewer, Id: string) {
	const Request = await Lock(Work, Id);
	if (Request.AuthorId !== Actor.Id) throw new AppError("Not found.", "not_found");
	return Request;
}

async function StatusWithoutHelper(Work: Transaction, Id: string) {
	const [Left] = await Work.select({ Total: count() }).from(HelpResponses).where(and(eq(HelpResponses.HelpRequestId, Id), isNull(HelpResponses.WithdrawnAt)));
	return Left!.Total > 0 ? ("responses" as const) : ("open" as const);
}

export async function UpdateHelp(Actor: Viewer, Id: string, Raw: HelpInput) {
	const Values = Input.parse(Raw);
	await RateLimit(`help-step:${Actor.Id}`, 60, 3600);
	await Db.transaction(async (Work) => {
		const Request = await LockOwn(Work, Actor, Id);
		await RequireWriter(Actor, Request.CommunityId);
		if (!["open", "responses", "in_progress"].includes(Request.Status)) throw new AppError("This is already closed.", "conflict");
		await Work.update(HelpRequests).set({ ...Values, Direction: Request.Direction }).where(eq(HelpRequests.Id, Request.Id));
		await UpdateCompanionPost(Work, { HelpRequestId: Request.Id }, { Title: Values.Title, Body: Values.Description, Area: Values.Area });
	});
	return { Id };
}

export async function RespondToHelp(Actor: Viewer, Id: string, RawMessage: string) {
	const Message = z.string().trim().min(2, "Write a short message.").max(1000, "Keep the message under 1,000 characters.").parse(RawMessage);
	const Visible = await GetHelp(Actor, Id);
	await RequireWriter(Actor, Visible.CommunityId);
	if (Visible.IsMine) throw new AppError("This one is yours. Neighbors will answer here.");
	await RateLimit(`help-response:${Actor.Id}`, 30, 86_400);
	await Db.transaction(async (Work) => {
		const Request = await Lock(Work, Id);
		if (!["open", "responses"].includes(Request.Status)) throw new AppError(Request.Status === "in_progress" ? "Someone is already on it. Thank you for wanting to help." : "This is already closed.", "conflict");
		const [Before] = await Work.select().from(HelpResponses).where(and(eq(HelpResponses.HelpRequestId, Request.Id), eq(HelpResponses.UserId, Actor.Id)));
		if (Before && !Before.WithdrawnAt) throw new AppError("You already answered this one.", "conflict");
		await Work.insert(HelpResponses)
			.values({ HelpRequestId: Request.Id, UserId: Actor.Id, Message })
			.onConflictDoUpdate({ target: [HelpResponses.HelpRequestId, HelpResponses.UserId], set: { Message, WithdrawnAt: null, AcceptedAt: null, CreatedAt: new Date() } });
		await Work.update(HelpRequests).set({ Status: "responses" }).where(eq(HelpRequests.Id, Request.Id));
		const Details = { Kind: "help" as const, Params: { name: Actor.Name, title: Request.Title }, Href: `/help/${Request.Id}`, ActorId: Actor.Id, CommunityId: Request.CommunityId };
		if (Request.Direction === "request") await Notify([Request.AuthorId], { ...Details, Template: "{name} can help you with {title}." }, Work);
		else await Notify([Request.AuthorId], { ...Details, Template: "{name} would like to take up your offer: {title}." }, Work);
	});
	await Track("help_response", Actor, Visible.CommunityId, true);
}

export async function WithdrawResponse(Actor: Viewer, Id: string) {
	await RateLimit(`help-step:${Actor.Id}`, 60, 3600);
	await Db.transaction(async (Work) => {
		const Request = await Lock(Work, Id);
		const [Gone] = await Work.update(HelpResponses).set({ WithdrawnAt: new Date(), AcceptedAt: null }).where(and(eq(HelpResponses.HelpRequestId, Request.Id), eq(HelpResponses.UserId, Actor.Id), isNull(HelpResponses.WithdrawnAt))).returning();
		if (!Gone) throw new AppError("Not found.", "not_found");
		if (!["responses", "in_progress"].includes(Request.Status)) throw new AppError("This is already closed.", "conflict");
		const WasHelper = Request.HelperId === Actor.Id;
		if (WasHelper || Request.Status === "responses") await Work.update(HelpRequests).set({ HelperId: null, Status: await StatusWithoutHelper(Work, Request.Id) }).where(eq(HelpRequests.Id, Request.Id));
		if (WasHelper) await Notify([Request.AuthorId], { Kind: "help", Template: "{name} can no longer make it for {title}. It is open to others again.", Params: { name: Actor.Name, title: Request.Title }, Href: `/help/${Request.Id}`, ActorId: Actor.Id, CommunityId: Request.CommunityId }, Work);
	});
}

export async function AcceptHelper(Actor: Viewer, Id: string, ResponseId: string) {
	RequireGoodStanding(Actor);
	await RateLimit(`help-step:${Actor.Id}`, 60, 3600);
	await Db.transaction(async (Work) => {
		const Request = await LockOwn(Work, Actor, Id);
		await RequireMember(Actor, Request.CommunityId);
		if (Request.Status !== "responses") throw new AppError("This has already changed. Refresh the page.", "conflict");
		const [Chosen] = await Work.update(HelpResponses)
			.set({ AcceptedAt: new Date() })
			.where(and(eq(HelpResponses.Id, ParseId(ResponseId)), eq(HelpResponses.HelpRequestId, Request.Id), isNull(HelpResponses.WithdrawnAt), NotBlocked(Actor.Id, HelpResponses.UserId), sql`exists (select 1 from memberships m where m.community_id = ${Request.CommunityId} and m.user_id = ${HelpResponses.UserId} and m.status = 'active')`))
			.returning();
		if (!Chosen) throw new AppError("That person has withdrawn. Choose someone else.", "conflict");
		await Work.update(HelpRequests).set({ Status: "in_progress", HelperId: Chosen.UserId }).where(eq(HelpRequests.Id, Request.Id));
		await Notify([Chosen.UserId], { Kind: "help", Template: "{name} said yes to you for {title}. Agree on the details in messages.", Params: { name: Actor.Name, title: Request.Title }, Href: `/help/${Request.Id}`, ActorId: Actor.Id, CommunityId: Request.CommunityId }, Work);
	});
}

export async function ReopenHelp(Actor: Viewer, Id: string) {
	await RateLimit(`help-step:${Actor.Id}`, 60, 3600);
	await Db.transaction(async (Work) => {
		const Request = await LockOwn(Work, Actor, Id);
		await RequireWriter(Actor, Request.CommunityId);
		if (!["in_progress", "cancelled"].includes(Request.Status)) throw new AppError("This has already changed. Refresh the page.", "conflict");
		await Work.update(HelpResponses).set({ AcceptedAt: null }).where(eq(HelpResponses.HelpRequestId, Request.Id));
		await Work.update(HelpRequests).set({ HelperId: null, ClosedAt: null, Status: await StatusWithoutHelper(Work, Request.Id) }).where(eq(HelpRequests.Id, Request.Id));
		if (Request.HelperId) await Notify([Request.HelperId], { Kind: "help", Template: "{name} opened {title} to others again.", Params: { name: Actor.Name, title: Request.Title }, Href: `/help/${Request.Id}`, ActorId: Actor.Id, CommunityId: Request.CommunityId }, Work);
	});
}

export async function CompleteHelp(Actor: Viewer, Id: string, RawNote: string) {
	const Note = z.string().trim().max(400, "Keep the note under 400 characters.").parse(RawNote);
	RequireGoodStanding(Actor);
	await RateLimit(`help-step:${Actor.Id}`, 60, 3600);
	const Request = await Db.transaction(async (Work) => {
		const Current = await LockOwn(Work, Actor, Id);
		if (Note) await RequireWriter(Actor, Current.CommunityId);
		if (!["open", "responses", "in_progress"].includes(Current.Status)) throw new AppError("This is already closed.", "conflict");
		await Work.update(HelpRequests).set({ Status: "completed", ThanksNote: Current.HelperId ? Note : "", ClosedAt: new Date() }).where(eq(HelpRequests.Id, Current.Id));
		const Details = { Kind: "help" as const, Params: { name: Actor.Name, title: Current.Title, note: Note }, Href: `/help/${Current.Id}`, ActorId: Actor.Id, CommunityId: Current.CommunityId };
		if (Current.HelperId && Note) await Notify([Current.HelperId], { ...Details, Template: "{name} thanks you for {title}: {note}" }, Work);
		else if (Current.HelperId) await Notify([Current.HelperId], { ...Details, Template: "{name} marked {title} as done. Thank you for helping." }, Work);
		return Current;
	});
	await Track("help_completed", Actor, Request.CommunityId, Boolean(Request.HelperId));
}

export async function CancelHelp(Actor: Viewer, Id: string) {
	await RateLimit(`help-step:${Actor.Id}`, 60, 3600);
	await Db.transaction(async (Work) => {
		const Request = await LockOwn(Work, Actor, Id);
		if (!["open", "responses", "in_progress"].includes(Request.Status)) throw new AppError("This is already closed.", "conflict");
		await Work.update(HelpRequests).set({ Status: "cancelled", ClosedAt: new Date() }).where(eq(HelpRequests.Id, Request.Id));
		const Waiting = await Work.select({ UserId: HelpResponses.UserId }).from(HelpResponses).where(and(eq(HelpResponses.HelpRequestId, Request.Id), isNull(HelpResponses.WithdrawnAt)));
		await Notify(Waiting.map((Row) => Row.UserId), { Kind: "help", Template: "{name} no longer needs an answer about {title}. Thank you for replying.", Params: { name: Actor.Name, title: Request.Title }, Href: `/help/${Request.Id}`, ActorId: Actor.Id, CommunityId: Request.CommunityId }, Work);
	});
}

export async function DeleteHelp(Actor: Viewer, Id: string) {
	await Db.transaction(async (Work) => {
		const Request = await LockOwn(Work, Actor, Id);
		if (Request.Status === "in_progress") throw new AppError("Someone is helping you with this. Cancel it first so they know.", "conflict");
		await Work.update(HelpRequests).set({ DeletedAt: new Date() }).where(eq(HelpRequests.Id, Request.Id));
		await UpdateCompanionPost(Work, { HelpRequestId: Request.Id }, { DeletedAt: new Date() });
	});
}
