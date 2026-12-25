import { and, eq, like } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";

import { Db, Tables } from "@/server/db";
import type { Viewer } from "@/server/session";
import { CreateListing, DeleteListing, SetListingStatus } from "@/server/services/listings";
import { ListListingLoans, ListMyLoans, LocalDay, MoveLoan, RemindLoans, RequestLoan } from "@/server/services/loans";

import { MakeCommunity, MakeMember, MakeUser } from "../support/factory";

let CommunityId: string;
let Owner: Viewer;
let First: Viewer;
let Second: Viewer;
let ListingId: string;
const Status = async (Id: string) => (await Db.select().from(Tables.Loans).where(eq(Tables.Loans.Id, Id)))[0]!.Status;
const Notices = (Person: Viewer, Text: string) => Db.select().from(Tables.Notifications).where(and(eq(Tables.Notifications.UserId, Person.Id), like(Tables.Notifications.Template, `%${Text}%`)));

beforeEach(async () => {
	CommunityId = (await MakeCommunity()).Id;
	[Owner, First, Second] = [await MakeMember(CommunityId), await MakeMember(CommunityId), await MakeMember(CommunityId)];
	ListingId = (await CreateListing(Owner, { Type: "borrow", Title: "Hammer drill", Category: "tools", CommunityId })).Id;
});

describe("lending library", () => {
	it("runs from request to return", async () => {
		const { Id } = await RequestLoan(First, ListingId, { FromDate: LocalDay(), DueDate: LocalDay(2) });
		expect(await Notices(Owner, "would like to borrow")).toHaveLength(1);
		await MoveLoan(Owner, Id, "approve");
		await MoveLoan(Owner, Id, "lend");
		expect((await ListListingLoans(Second, ListingId)).Busy).toEqual([{ From: LocalDay(), Due: LocalDay(2), IsOut: true }]);
		await expect(DeleteListing(Owner, ListingId)).rejects.toMatchObject({ Code: "conflict" });
		await MoveLoan(Owner, Id, "return");
		expect(await Status(Id)).toBe("returned");
		expect(await ListMyLoans(First)).toHaveLength(1);
		expect(await ListMyLoans(Second)).toHaveLength(0);
	});

	it("never promises the same days twice, even when approved at the same moment", async () => {
		const One = await RequestLoan(First, ListingId, { FromDate: LocalDay(1), DueDate: LocalDay(5) });
		const Two = await RequestLoan(Second, ListingId, { FromDate: LocalDay(5), DueDate: LocalDay(8) });
		const Outcomes = await Promise.allSettled([MoveLoan(Owner, One.Id, "approve"), MoveLoan(Owner, Two.Id, "approve")]);
		expect(Outcomes.filter((Outcome) => Outcome.status === "fulfilled")).toHaveLength(1);
		expect([await Status(One.Id), await Status(Two.Id)].sort()).toEqual(["approved", "declined"]);
		const Third = await MakeMember(CommunityId);
		await expect(RequestLoan(Third, ListingId, { FromDate: LocalDay(5), DueDate: LocalDay(5) })).rejects.toMatchObject({ Code: "conflict" });
	});

	it("counts an overdue loan as taken until it is back", async () => {
		await Db.insert(Tables.Loans).values({ ListingId, BorrowerId: First.Id, Status: "lent", FromDate: LocalDay(-10), DueDate: LocalDay(-3) });
		await expect(RequestLoan(Second, ListingId, { FromDate: LocalDay(), DueDate: LocalDay(1) })).rejects.toMatchObject({ Code: "conflict" });
	});

	it("validates dates", async () => {
		await expect(RequestLoan(First, ListingId, { FromDate: LocalDay(-1), DueDate: LocalDay(1) })).rejects.toMatchObject({ Field: "FromDate" });
		await expect(RequestLoan(First, ListingId, { FromDate: LocalDay(3), DueDate: LocalDay(2) })).rejects.toMatchObject({ Field: "DueDate" });
		await expect(RequestLoan(First, ListingId, { FromDate: LocalDay(1), DueDate: LocalDay(40) })).rejects.toMatchObject({ Field: "DueDate" });
		await expect(RequestLoan(First, ListingId, { FromDate: "2026-02-31", DueDate: LocalDay(1) })).rejects.toThrow();
	});

	it("checks who may do what", async () => {
		await expect(RequestLoan(Owner, ListingId, { FromDate: LocalDay(), DueDate: LocalDay() })).rejects.toThrow("your own");
		await expect(RequestLoan(await MakeUser(), ListingId, { FromDate: LocalDay(), DueDate: LocalDay() })).rejects.toMatchObject({ Code: "not_found" });
		const { Id } = await RequestLoan(First, ListingId, { FromDate: LocalDay(), DueDate: LocalDay(1) });
		await expect(MoveLoan(First, Id, "approve")).rejects.toMatchObject({ Code: "forbidden" });
		await expect(MoveLoan(Second, Id, "cancel")).rejects.toMatchObject({ Code: "not_found" });
		await expect(MoveLoan(Owner, Id, "return")).rejects.toMatchObject({ Code: "conflict" });
		await expect(MoveLoan(Owner, Id, "constructor" as "cancel")).rejects.toMatchObject({ Code: "not_found" });
		expect((await ListListingLoans(Second, ListingId)).Incoming).toEqual([]);
		await MoveLoan(First, Id, "cancel");
		expect(await Status(Id)).toBe("cancelled");
		await SetListingStatus(Owner, ListingId, "reserved");
		await expect(RequestLoan(First, ListingId, { FromDate: LocalDay(), DueDate: LocalDay(1) })).rejects.toMatchObject({ Code: "conflict" });
	});

	it("reminds the borrower once before the due day and drops stale requests", async () => {
		await Db.insert(Tables.Loans).values({ ListingId, BorrowerId: First.Id, Status: "lent", FromDate: LocalDay(-2), DueDate: LocalDay(1) });
		const [Stale] = await Db.insert(Tables.Loans).values({ ListingId, BorrowerId: Second.Id, Status: "requested", FromDate: LocalDay(-5), DueDate: LocalDay(-1) }).returning();
		await RemindLoans();
		await RemindLoans();
		expect(await Notices(First, "tomorrow")).toHaveLength(1);
		expect(await Status(Stale!.Id)).toBe("cancelled");
	});
});
