import "server-only";

import { and, asc, desc, eq, inArray, isNull, ne, or, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { z } from "zod";

import { Track } from "../audit";
import { Db, Tables, type Transaction } from "../db";
import { AppError } from "../errors";
import { Notify } from "../notify";
import { IsBlockedBetween, RequireGoodStanding, RequireMember, RequireWriter } from "../permissions";
import { RateLimit } from "../ratelimit";
import type { Viewer } from "../session";
import { GetListing, ParseId } from "./listings";

const { Loans, Listings, Posts, user } = Tables;

export function LocalDay(Offset = 0) {
	const Today = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Bratislava", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
	return new Date(Date.parse(`${Today}T00:00:00Z`) + Offset * 86_400_000).toISOString().slice(0, 10);
}

const Request = z.object({
	FromDate: z.iso.date("Choose the first day."),
	DueDate: z.iso.date("Choose the day you will return it."),
	Message: z.string().trim().max(500, "Keep the message under 500 characters.").default(""),
});
const EndsOn = sql`case when ${Loans.Status} = 'lent' then greatest(${Loans.DueDate}, (now() at time zone 'Europe/Bratislava')::date) else ${Loans.DueDate} end`;

async function LockListing(Work: Transaction, ListingId: string) {
	const [Row] = await Work.select().from(Listings).where(eq(Listings.Id, ListingId)).for("update");
	if (!Row || Row.RemovedAt || Row.DeletedAt) throw new AppError("Not found.", "not_found");
	return Row;
}

async function IsTaken(Work: Transaction, ListingId: string, From: string, Due: string, IgnoreId?: string) {
	const [Clash] = await Work.select({ Id: Loans.Id })
		.from(Loans)
		.where(and(eq(Loans.ListingId, ListingId), inArray(Loans.Status, ["approved", "lent"]), sql`${Loans.FromDate} <= ${Due}::date and ${EndsOn} >= ${From}::date`, IgnoreId ? ne(Loans.Id, IgnoreId) : undefined))
		.limit(1);
	return Boolean(Clash);
}

export async function RequestLoan(Actor: Viewer, RawId: string, Raw: z.input<typeof Request>) {
	const Fields = Request.parse(Raw);
	const Listing = await GetListing(Actor, RawId);
	await RequireWriter(Actor, Listing.CommunityId);
	if (Listing.IsMine) throw new AppError("This is your own listing.");
	if (Listing.Type !== "borrow") throw new AppError("This listing is not for borrowing.");
	if (Fields.FromDate < LocalDay()) throw new AppError("The first day cannot be in the past.", "invalid", "FromDate");
	if (Fields.FromDate > LocalDay(90)) throw new AppError("Choose a day within the next 90 days.", "invalid", "FromDate");
	if (Fields.DueDate < Fields.FromDate) throw new AppError("The return day must be on or after the first day.", "invalid", "DueDate");
	if (Date.parse(Fields.DueDate) - Date.parse(Fields.FromDate) > 30 * 86_400_000) throw new AppError("You can borrow for up to 30 days at a time.", "invalid", "DueDate");
	await RateLimit(`loan:${Actor.Id}`, 20, 86_400);
	return Db.transaction(async (Work) => {
		const Current = await LockListing(Work, Listing.Id);
		if (Current.Status !== "available") throw new AppError("The owner is not lending this right now.", "conflict");
		if (await IsTaken(Work, Listing.Id, Fields.FromDate, Fields.DueDate)) throw new AppError("Someone already has it for some of those days. Choose other dates.", "conflict", "FromDate");
		const [Own] = await Work.select({ Id: Loans.Id }).from(Loans).where(and(eq(Loans.ListingId, Listing.Id), eq(Loans.BorrowerId, Actor.Id), eq(Loans.Status, "requested"))).limit(1);
		if (Own) throw new AppError("You already asked for this. Wait for an answer, or cancel the first request.", "conflict");
		const [Loan] = await Work.insert(Loans).values({ ...Fields, ListingId: Listing.Id, BorrowerId: Actor.Id }).returning();
		await Notify([Listing.Seller.Id], { Kind: "listing", Template: "{name} would like to borrow {title}.", Params: { name: Actor.Name, title: Listing.Title }, Href: `/market/${Listing.Id}`, ActorId: Actor.Id, CommunityId: Listing.CommunityId }, Work);
		return { Id: Loan!.Id };
	});
}

const Steps = {
	approve: { From: ["requested"], To: "approved", By: "owner", Template: "{name} agreed to lend you {title}." },
	decline: { From: ["requested"], To: "declined", By: "owner", Template: "{name} cannot lend you {title} this time." },
	lend: { From: ["approved"], To: "lent", By: "owner", Template: "{name} marked {title} as handed over to you." },
	return: { From: ["lent"], To: "returned", By: "owner", Template: "{title} is back with {name}. Thank you for returning it." },
	cancel: { From: ["requested", "approved"], To: "cancelled", By: "either", Template: "{name} cancelled the loan of {title}." },
} as const;
export type LoanStep = keyof typeof Steps;

export async function MoveLoan(Actor: Viewer, RawId: string, Name: LoanStep) {
	const Step = Object.hasOwn(Steps, Name) ? Steps[Name] : null;
	if (!Step) throw new AppError("Not found.", "not_found");
	RequireGoodStanding(Actor);
	await RateLimit(`loan-step:${Actor.Id}`, 60, 3600);
	const Id = ParseId(RawId);
	const [Found] = await Db.select({ ListingId: Loans.ListingId }).from(Loans).where(eq(Loans.Id, Id));
	if (!Found) throw new AppError("Not found.", "not_found");
	const CommunityId = await Db.transaction(async (Work) => {
		const Listing = await LockListing(Work, Found.ListingId);
		const [Loan] = await Work.select().from(Loans).where(eq(Loans.Id, Id)).for("update");
		const IsOwner = Listing.SellerId === Actor.Id;
		const IsBorrower = Loan!.BorrowerId === Actor.Id;
		if (!IsOwner && !IsBorrower) throw new AppError("Not found.", "not_found");
		if (Step.By === "owner" && !IsOwner) throw new AppError("Only the owner can do that.", "forbidden");
		if (Name === "approve" || Name === "lend") await RequireMember(Actor, Listing.CommunityId);
		if (!(Step.From as readonly string[]).includes(Loan!.Status)) throw new AppError("This loan has already changed. Refresh the page.", "conflict");
		if (Name === "approve") {
			if (await IsBlockedBetween(Listing.SellerId, Loan!.BorrowerId)) throw new AppError("You cannot lend to this person.", "forbidden");
			if (Loan!.DueDate < LocalDay()) throw new AppError("Those dates have passed.", "conflict");
			if (await IsTaken(Work, Listing.Id, Loan!.FromDate, Loan!.DueDate, Id)) throw new AppError("You already promised it to someone else for some of those days.", "conflict");
		}
		if (Name === "lend") {
			const [Out] = await Work.select({ Id: Loans.Id }).from(Loans).where(and(eq(Loans.ListingId, Listing.Id), eq(Loans.Status, "lent"))).limit(1);
			if (Out) throw new AppError("It is still with someone else. Mark that loan as returned first.", "conflict");
		}
		await Work.update(Loans).set({ Status: Step.To, ...(Name === "return" ? { ReturnedAt: new Date() } : {}) }).where(eq(Loans.Id, Id));
		const Other = IsOwner ? Loan!.BorrowerId : Listing.SellerId;
		await Notify([Other], { Kind: "listing", ...(Name === "cancel" && Loan!.Status === "requested" ? { Template: "{name} withdrew the request to borrow {title}." } : { Template: Step.Template }), Params: { name: Actor.Name, title: Listing.Title }, Href: IsOwner ? "/market/loans" : `/market/${Listing.Id}`, ActorId: Actor.Id, CommunityId: Listing.CommunityId }, Work);
		if (Name === "approve") {
			const Clashing = await Work.update(Loans)
				.set({ Status: "declined" })
				.where(and(eq(Loans.ListingId, Listing.Id), eq(Loans.Status, "requested"), sql`${Loans.FromDate} <= ${Loan!.DueDate}::date and ${Loans.DueDate} >= ${Loan!.FromDate}::date`))
				.returning({ BorrowerId: Loans.BorrowerId });
			await Notify(Clashing.map((Row) => Row.BorrowerId), { Kind: "listing", Template: "{title} is taken for the days you asked for. Try other dates.", Params: { title: Listing.Title }, Href: `/market/${Listing.Id}`, ActorId: Actor.Id, CommunityId: Listing.CommunityId }, Work);
		}
		return Listing.CommunityId;
	});
	if (Name === "return") await Track("loan_completed", Actor, CommunityId, true);
}

const Borrower = alias(user, "borrower");
const Lender = alias(user, "lender");

function SelectLoans() {
	return Db.select({
		Id: Loans.Id,
		Status: Loans.Status,
		Message: Loans.Message,
		FromDate: Loans.FromDate,
		DueDate: Loans.DueDate,
		CreatedAt: Loans.CreatedAt,
		ListingId: Listings.Id,
		Title: Listings.Title,
		CoverId: sql<string | null>`(select media_id from listing_media where listing_id = ${Listings.Id} order by position limit 1)`,
		BorrowerId: Loans.BorrowerId,
		BorrowerName: Borrower.name,
		BorrowerImage: Borrower.image,
		LenderId: Listings.SellerId,
		LenderName: Lender.name,
		LenderImage: Lender.image,
	})
		.from(Loans)
		.innerJoin(Listings, eq(Listings.Id, Loans.ListingId))
		.innerJoin(Posts, eq(Posts.ListingId, Listings.Id))
		.innerJoin(Borrower, eq(Borrower.id, Loans.BorrowerId))
		.innerJoin(Lender, eq(Lender.id, Listings.SellerId))
		.$dynamic();
}

export type Loan = Awaited<ReturnType<typeof ListMyLoans>>[number];

export async function ListMyLoans(Actor: Viewer) {
	return SelectLoans()
		.where(and(or(eq(Loans.BorrowerId, Actor.Id), eq(Listings.SellerId, Actor.Id)), isNull(Listings.RemovedAt), isNull(Posts.RemovedAt)))
		.orderBy(sql`case ${Loans.Status} when 'lent' then 0 when 'requested' then 1 when 'approved' then 2 else 3 end`, asc(sql`case when ${Loans.Status} in ('lent', 'requested', 'approved') then ${Loans.DueDate} end`), desc(Loans.CreatedAt))
		.limit(100);
}

export async function ListListingLoans(Actor: Viewer, RawId: string) {
	const Listing = await GetListing(Actor, RawId);
	const Rows = await SelectLoans().where(and(eq(Loans.ListingId, Listing.Id), inArray(Loans.Status, ["requested", "approved", "lent"]))).orderBy(asc(Loans.FromDate)).limit(50);
	return {
		Busy: Rows.filter((Row) => Row.Status !== "requested").map((Row) => ({ From: Row.FromDate, Due: Row.Status === "lent" && Row.DueDate < LocalDay() ? LocalDay() : Row.DueDate, IsOut: Row.Status === "lent" })),
		Mine: Rows.filter((Row) => Row.BorrowerId === Actor.Id),
		Incoming: Listing.IsMine ? Rows : [],
	};
}

export async function RemindLoans() {
	return Db.transaction(async (Work) => {
		const Stale = await Work.update(Loans).set({ Status: "cancelled" }).where(and(inArray(Loans.Status, ["requested", "approved"]), sql`${Loans.DueDate} < ${LocalDay()}::date`)).returning({ Id: Loans.Id });
		const Due = await Work.select({ Id: Loans.Id, DueDate: Loans.DueDate, BorrowerId: Loans.BorrowerId, Title: Listings.Title, CommunityId: Listings.CommunityId, SellerName: user.name })
			.from(Loans)
			.innerJoin(Listings, eq(Listings.Id, Loans.ListingId))
			.innerJoin(user, eq(user.id, Listings.SellerId))
			.where(and(eq(Loans.Status, "lent"), sql`${Loans.DueDate} <= ${LocalDay(1)}::date`, or(isNull(Loans.RemindedAt), sql`${Loans.DueDate} < ${LocalDay()}::date and ${Loans.RemindedAt} < now() - interval '3 days'`)))
			.limit(500)
			.for("update", { of: Loans, skipLocked: true });
		for (const Row of Due) {
			const Shared = { Kind: "listing" as const, Params: { title: Row.Title, name: Row.SellerName }, Href: "/market/loans", CommunityId: Row.CommunityId };
			if (Row.DueDate < LocalDay()) await Notify([Row.BorrowerId], { ...Shared, Template: "{title} was due back with {name}. Arrange the return when you can." }, Work);
			else if (Row.DueDate === LocalDay()) await Notify([Row.BorrowerId], { ...Shared, Template: "{title} is due back with {name} today." }, Work);
			else await Notify([Row.BorrowerId], { ...Shared, Template: "{title} is due back with {name} tomorrow." }, Work);
		}
		if (Due.length > 0) await Work.update(Loans).set({ RemindedAt: new Date() }).where(inArray(Loans.Id, Due.map((Row) => Row.Id)));
		return Stale.length + Due.length;
	});
}
