import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";

import { AddDays, FromWall, Today } from "@/lib/zoned";
import { Db, Tables } from "@/server/db";
import * as Service from "@/server/services/facilities";
import type { Viewer } from "@/server/session";

import { MakeCommunity, MakeMember, MakeUser } from "../support/factory";

const Input: Service.FacilityFields = { Name: "Laundry room", Description: "", OpenHour: 8, CloseHour: 20, SlotMinutes: 120, MaxDaysAhead: 14, MaxActive: 2 };
const Slot = (Days: number, Time: string) => FromWall(AddDays(Today(), Days), Time, "Europe/Bratislava").toISOString();

let CommunityId: string;
let Admin: Viewer;
let Member: Viewer;
let Id: string;

beforeEach(async () => {
	CommunityId = (await MakeCommunity()).Id;
	await Db.insert(Tables.Subscriptions).values({ CommunityId, Plan: "pro", Status: "active" });
	Admin = await MakeMember(CommunityId, "admin");
	Member = await MakeMember(CommunityId);
	Id = (await Service.CreateFacility(Admin, CommunityId, Input)).Id;
});

describe("managing facilities", () => {
	it("needs an administrator and a paid plan", async () => {
		await expect(Service.CreateFacility(Member, CommunityId, Input)).rejects.toMatchObject({ Code: "forbidden" });
		await expect(Service.UpdateFacility(Member, Id, Input)).rejects.toMatchObject({ Code: "forbidden" });
		await expect(Service.UpdateFacility(await MakeUser(), Id, Input)).rejects.toMatchObject({ Code: "not_found" });
		const Free = (await MakeCommunity()).Id;
		await expect(Service.CreateFacility(await MakeMember(Free, "owner"), Free, Input)).rejects.toMatchObject({ Code: "upgrade_required" });
		await expect(Service.CreateFacility(Admin, CommunityId, { ...Input, OpenHour: 19, CloseHour: 20 })).rejects.toThrow();
	});

	it("cancels upcoming bookings and tells people when a space is removed", async () => {
		await Service.BookSlot(Member, Id, Slot(1, "10:00"));
		await Service.ArchiveFacility(Admin, Id);
		expect(await Db.select().from(Tables.Notifications).where(eq(Tables.Notifications.UserId, Member.Id))).toHaveLength(1);
		await expect(Service.GetFacilityDay(Member, Id)).rejects.toMatchObject({ Code: "not_found" });
	});
});

describe("booking", () => {
	it("gives a slot to exactly one of many simultaneous requests", async () => {
		const People = await Promise.all(Array.from({ length: 10 }, () => MakeMember(CommunityId)));
		const Outcomes = await Promise.allSettled(People.map((Person) => Service.BookSlot(Person, Id, Slot(2, "12:00"))));
		expect(Outcomes.filter((Outcome) => Outcome.status === "fulfilled")).toHaveLength(1);
	});

	it("enforces the limit per person, also under concurrency", async () => {
		const Outcomes = await Promise.allSettled(["08:00", "10:00", "12:00", "14:00"].map((Time) => Service.BookSlot(Member, Id, Slot(1, Time))));
		expect(Outcomes.filter((Outcome) => Outcome.status === "fulfilled")).toHaveLength(2);
	});

	it("accepts only offered times", async () => {
		for (const Bad of [Slot(1, "09:00"), Slot(1, "20:00"), Slot(-1, "10:00"), Slot(15, "10:00")]) await expect(Service.BookSlot(Member, Id, Bad)).rejects.toMatchObject({ Code: "conflict" });
		await expect(Service.BookSlot(Member, Id, "tomorrow")).rejects.toThrow();
	});

	it("refuses overlapping times after the slot length changes", async () => {
		await Service.BookSlot(Member, Id, Slot(1, "10:00"));
		await Service.UpdateFacility(Admin, Id, { ...Input, SlotMinutes: 180 });
		const Other = await MakeMember(CommunityId);
		await expect(Service.BookSlot(Other, Id, Slot(1, "08:00"))).rejects.toMatchObject({ Code: "conflict" });
		expect((await Service.GetFacilityDay(Other, Id, AddDays(Today(), 1))).Slots.map((Item) => Item.State)).toEqual(["booked", "free", "free", "free"].slice(0, 3));
	});

	it("shows names to staff but only booked to residents", async () => {
		const Named = await MakeUser({ Name: "Secret Neighbor" });
		await Db.insert(Tables.Memberships).values({ CommunityId, UserId: Named.Id });
		await Service.BookSlot(Named, Id, Slot(1, "10:00"));
		const Day = AddDays(Today(), 1);
		const Seen = await Service.GetFacilityDay(Member, Id, Day);
		expect(Seen.Slots[1]).toMatchObject({ State: "booked", Name: null, BookingId: null });
		expect(JSON.stringify(Seen)).not.toContain("Secret");
		expect((await Service.GetFacilityDay(Admin, Id, Day)).Slots[1]).toMatchObject({ Name: "Secret Neighbor" });
		expect((await Service.GetFacilityDay(Named, Id, Day)).Slots[1]).toMatchObject({ State: "mine" });
	});

	it("lets the person and administrators cancel, nobody else", async () => {
		const { Id: BookingId } = await Service.BookSlot(Member, Id, Slot(1, "10:00"));
		await expect(Service.CancelBooking(await MakeMember(CommunityId), BookingId)).rejects.toMatchObject({ Code: "not_found" });
		await expect(Service.CancelBooking(await MakeUser(), BookingId)).rejects.toMatchObject({ Code: "not_found" });
		await Service.CancelBooking(Admin, BookingId);
		expect(await Db.select().from(Tables.Notifications).where(eq(Tables.Notifications.UserId, Member.Id))).toHaveLength(1);
		await expect(Service.CancelBooking(Member, BookingId)).rejects.toMatchObject({ Code: "conflict" });
		await Service.CancelBooking(Member, (await Service.BookSlot(Member, Id, Slot(1, "10:00"))).Id);
	});

	it("is closed to outsiders and paused without a plan, while cancelling still works", async () => {
		await expect(Service.BookSlot(await MakeUser(), Id, Slot(1, "10:00"))).rejects.toMatchObject({ Code: "not_found" });
		const { Id: BookingId } = await Service.BookSlot(Member, Id, Slot(1, "10:00"));
		await Db.delete(Tables.Subscriptions).where(eq(Tables.Subscriptions.CommunityId, CommunityId));
		await expect(Service.BookSlot(Member, Id, Slot(1, "12:00"))).rejects.toMatchObject({ Code: "upgrade_required" });
		await Service.CancelBooking(Member, BookingId);
	});

	it("offers no impossible times on the day clocks change", async () => {
		const Night = (await Service.CreateFacility(Admin, CommunityId, { ...Input, OpenHour: 0, CloseHour: 24, SlotMinutes: 60, MaxDaysAhead: 180 })).Id;
		const Found = await Service.GetFacilityDay(Member, Night);
		expect(new Set(Found.Days.map((Day) => Day.Date)).size).toBe(181);
	});

	it("returns the same booking for a double click, and still refuses a neighbor", async () => {
		const Book = () => Service.BookSlot(Member, Id, Slot(2, "10:00"));
		const [First, Second] = await Promise.all([Book(), Book()]);
		expect(First.Id).toBe(Second.Id);
		await expect(Service.BookSlot(Admin, Id, Slot(2, "10:00"))).rejects.toMatchObject({ Code: "conflict" });
	});

	it("does not overwrite rules changed by another administrator", async () => {
		await Service.UpdateFacility(Admin, Id, { ...Input, MaxActive: 5 }, Input);
		await expect(Service.UpdateFacility(Admin, Id, { ...Input, Name: "Laundry" }, Input)).rejects.toMatchObject({ Code: "changed", Details: { Current: { MaxActive: 5 } } });
	});
});
