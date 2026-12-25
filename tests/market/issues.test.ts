import { and, eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";

import { AddDays, Today } from "@/lib/zoned";
import { Db, Tables } from "@/server/db";
import { CreateIssue, GetIssue, ListIssues, PlanIssue, RemindIssues, UpdateIssueStatus } from "@/server/services/issues";
import type { Viewer } from "@/server/session";

import { MakeCommunity, MakeMember } from "../support/factory";

let CommunityId: string;
let Staff: Viewer;
let Helper: Viewer;
let Reporter: Viewer;
let Neighbor: Viewer;
let Id: string;
const Noon = new Date(`${Today()}T10:00:00Z`);
const Told = async (Person: Viewer) => (await Db.select().from(Tables.Notifications).where(eq(Tables.Notifications.UserId, Person.Id))).map((Row) => Row.Template);

beforeEach(async () => {
	CommunityId = (await MakeCommunity()).Id;
	[Staff, Helper, Reporter, Neighbor] = [await MakeMember(CommunityId, "owner"), await MakeMember(CommunityId, "moderator"), await MakeMember(CommunityId), await MakeMember(CommunityId)];
	Id = (await CreateIssue(Reporter, { CommunityId, Title: "Broken lamp", Category: "lighting", Location: "Second floor" })).Id;
});

describe("the status of a report", () => {
	it("stays resolved after a double click and refuses a choice made in an old tab", async () => {
		const Resolve = () => UpdateIssueStatus(Staff, Id, { From: "submitted", Status: "resolved" });
		await Promise.all([Resolve(), Resolve()]);
		await expect(UpdateIssueStatus(Helper, Id, { From: "submitted", Status: "reviewed" })).rejects.toMatchObject({ Code: "changed", Details: { Current: { Status: "resolved" } } });
		const Issue = await GetIssue(Reporter, Id);
		expect(Issue.Status).toBe("resolved");
		expect(Issue.Updates.map((Row) => Row.Status)).toEqual(["submitted", "resolved"]);
		expect((await Told(Reporter)).filter((Text) => Text.includes("resolved"))).toHaveLength(1);
		await UpdateIssueStatus(Helper, Id, { From: "resolved", Status: "reviewed", Note: "It is dark again" });
		expect((await GetIssue(Reporter, Id)).Status).toBe("reviewed");
	});

	it("records a report sent twice only once", async () => {
		const Input = { CommunityId, Title: "Wet cellar", Category: "other" as const, Location: "Cellar" };
		const [First, Second] = await Promise.all([CreateIssue(Reporter, Input), CreateIssue(Reporter, Input)]);
		expect(First.Id).toBe(Second.Id);
	});
});

describe("the plan of the team", () => {
	it("is visible to the team only", async () => {
		await PlanIssue(Staff, Id, { AssigneeId: Helper.Id, DueOn: AddDays(Today(), 3), StaffNote: "Key at number 4" });
		expect((await GetIssue(Helper, Id)).Staff).toMatchObject({ AssigneeId: Helper.Id, StaffNote: "Key at number 4" });
		for (const Person of [Reporter, Neighbor]) {
			const Seen = JSON.stringify([await GetIssue(Person, Id), await ListIssues(Person, { CommunityIds: [CommunityId] })]);
			expect(Seen).not.toContain("Key at number 4");
			expect(Seen).not.toContain(AddDays(Today(), 3));
			expect(Seen).not.toContain(Helper.Id);
		}
		expect((await ListIssues(Neighbor, { CommunityIds: [CommunityId], Show: "mine" })).Items).toEqual([]);
		await expect(PlanIssue(Reporter, Id, { AssigneeId: null, DueOn: null, StaffNote: "" })).rejects.toMatchObject({ Code: "not_found" });
		await expect(PlanIssue(Staff, Id, { AssigneeId: Neighbor.Id, DueOn: null, StaffNote: "" })).rejects.toMatchObject({ Field: "AssigneeId" });
	});

	it("refuses to overwrite a newer plan", async () => {
		const Base = { AssigneeId: null, DueOn: null, StaffNote: "" };
		await PlanIssue(Staff, Id, { ...Base, StaffNote: "Called the electrician" }, Base);
		await expect(PlanIssue(Helper, Id, { ...Base, AssigneeId: Helper.Id }, Base)).rejects.toMatchObject({ Code: "changed" });
	});

	it("finds what is late and reminds the responsible person, not too often", async () => {
		await PlanIssue(Staff, Id, { AssigneeId: Helper.Id, DueOn: Today(), StaffNote: "" });
		expect(await Told(Helper)).toContain("{name} asked you to look after the report {title}.");
		await Db.update(Tables.Issues).set({ DueOn: AddDays(Today(), -2) }).where(eq(Tables.Issues.Id, Id));
		const Late = await ListIssues(Staff, { CommunityIds: [CommunityId], Show: "overdue" });
		expect(Late).toMatchObject({ OverdueCount: 1, MineCount: 0, Items: [{ Id, IsOverdue: true }] });
		await RemindIssues(Noon);
		await RemindIssues(Noon);
		expect((await Told(Helper)).filter((Text) => Text.includes("past its date"))).toHaveLength(1);
		expect(await RemindIssues(new Date(`${Today()}T01:00:00Z`))).toBe(0);
		await UpdateIssueStatus(Staff, Id, { Status: "resolved" });
		expect((await ListIssues(Staff, { CommunityIds: [CommunityId], Show: "overdue" })).OverdueCount).toBe(0);
	});

	it("does not remind someone who has left the team", async () => {
		await PlanIssue(Staff, Id, { AssigneeId: Helper.Id, DueOn: Today(), StaffNote: "" });
		await Db.update(Tables.Memberships).set({ Role: "member" }).where(and(eq(Tables.Memberships.CommunityId, CommunityId), eq(Tables.Memberships.UserId, Helper.Id)));
		await RemindIssues(Noon);
		expect(await Told(Helper)).not.toContain("The report {title} is due today.");
	});
});
