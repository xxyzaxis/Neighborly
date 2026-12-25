import { and, eq, like } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";

import { Db, Tables } from "@/server/db";
import type { Viewer } from "@/server/session";
import { CreateIssue, FindSimilarIssues, GetIssue, ListIssues, UpdateIssueStatus, WithdrawIssue } from "@/server/services/issues";
import { CreateLost, DeleteLost, GetLost, ListLost, SetLostResolved, UpdateLost } from "@/server/services/lost";

import { MakeCommunity, MakeMember, MakeUser } from "../support/factory";

let CommunityId: string;
let Resident: Viewer;
let Neighbor: Viewer;
let Moderator: Viewer;
const Lamp = { Title: "Street lamp is out", Category: "lighting" as const, Location: "Path by the playground", Lat: 48.148765, Lng: 17.171234 };
const Cat = { Kind: "lost" as const, Subject: "pet" as const, Title: "Grey tabby cat Micka", Description: "White paws, very shy", Area: "Courtyard", SeenAt: new Date(Date.now() - 3_600_000) };
const Notices = (Person: Viewer, Text: string) => Db.select().from(Tables.Notifications).where(and(eq(Tables.Notifications.UserId, Person.Id), like(Tables.Notifications.Template, `%${Text}%`)));

beforeEach(async () => {
	CommunityId = (await MakeCommunity()).Id;
	[Resident, Neighbor, Moderator] = [await MakeMember(CommunityId), await MakeMember(CommunityId), await MakeMember(CommunityId, "moderator")];
});

describe("issues", () => {
	it("records an honest timeline and notifies the reporter", async () => {
		const { Id } = await CreateIssue(Resident, { ...Lamp, CommunityId });
		expect(await Notices(Moderator, "reported an issue")).toHaveLength(1);
		expect(await GetIssue(Neighbor, Id)).toMatchObject({ Lat: 48.149, Lng: 17.171, Status: "submitted", CanManage: false });
		await UpdateIssueStatus(Moderator, Id, { Status: "reviewed", Note: "Checked in person." });
		await expect(UpdateIssueStatus(Moderator, Id, { Status: "forwarded" })).rejects.toMatchObject({ Field: "ForwardedTo" });
		await UpdateIssueStatus(Moderator, Id, { Status: "forwarded", ForwardedTo: "City lighting company" });
		await expect(UpdateIssueStatus(Moderator, Id, { Status: "declined" })).rejects.toMatchObject({ Field: "Note" });
		await UpdateIssueStatus(Moderator, Id, { Status: "resolved" });
		const Issue = await GetIssue(Resident, Id);
		expect(Issue.Updates.map((Update) => Update.Status)).toEqual(["submitted", "reviewed", "forwarded", "resolved"]);
		expect(Issue.ForwardedTo).toBe("City lighting company");
		expect(await Notices(Resident, "forwarded to")).toHaveLength(1);
		expect(await Db.select().from(Tables.AuditLogs).where(eq(Tables.AuditLogs.TargetId, Id))).toHaveLength(3);
	});

	it("limits status changes to staff, except the reporter confirming a fix", async () => {
		const { Id } = await CreateIssue(Resident, { ...Lamp, CommunityId });
		await expect(UpdateIssueStatus(Neighbor, Id, { Status: "resolved" })).rejects.toMatchObject({ Code: "forbidden" });
		await expect(UpdateIssueStatus(Resident, Id, { Status: "reviewed" })).rejects.toMatchObject({ Code: "forbidden" });
		await expect(UpdateIssueStatus(await MakeMember((await MakeCommunity()).Id, "owner"), Id, { Status: "reviewed" })).rejects.toMatchObject({ Code: "not_found" });
		await UpdateIssueStatus(Resident, Id, { Status: "resolved", Note: "It is on again." });
		expect((await GetIssue(Neighbor, Id)).Updates.at(-1)).toMatchObject({ Status: "resolved", IsReporter: true });
	});

	it("suggests similar open reports in the same community only", async () => {
		const { Id } = await CreateIssue(Resident, { ...Lamp, CommunityId });
		expect((await FindSimilarIssues(Neighbor, CommunityId, "Lamp not working by the playground", "lighting")).map((Row) => Row.Id)).toEqual([Id]);
		expect(await FindSimilarIssues(Neighbor, CommunityId, "Overflowing bins", "waste")).toEqual([]);
		await expect(FindSimilarIssues(await MakeUser(), CommunityId, "Street lamp")).rejects.toMatchObject({ Code: "forbidden" });
	});

	it("lets the reporter withdraw only before review", async () => {
		const First = await CreateIssue(Resident, { ...Lamp, CommunityId });
		await expect(WithdrawIssue(Neighbor, First.Id)).rejects.toMatchObject({ Code: "not_found" });
		await WithdrawIssue(Resident, First.Id);
		await expect(GetIssue(Resident, First.Id)).rejects.toMatchObject({ Code: "not_found" });
		const Second = await CreateIssue(Resident, { ...Lamp, CommunityId });
		await UpdateIssueStatus(Moderator, Second.Id, { Status: "reviewed" });
		await expect(WithdrawIssue(Resident, Second.Id)).rejects.toMatchObject({ Code: "conflict" });
	});

	it("still shows staff a report from someone who blocked them", async () => {
		const { Id } = await CreateIssue(Resident, { ...Lamp, CommunityId });
		await Db.insert(Tables.Blocks).values([{ BlockerId: Resident.Id, BlockedId: Moderator.Id }, { BlockerId: Resident.Id, BlockedId: Neighbor.Id }]);
		expect((await GetIssue(Moderator, Id)).Id).toBe(Id);
		await expect(GetIssue(Neighbor, Id)).rejects.toMatchObject({ Code: "not_found" });
		expect(await ListIssues(Neighbor, { CommunityIds: [CommunityId] })).toMatchObject({ Items: [], OpenCount: 0 });
		expect(await ListIssues(Moderator, { CommunityIds: [CommunityId] })).toMatchObject({ OpenCount: 1, ClosedCount: 0 });
	});
});

describe("lost and found", () => {
	it("connects a lost pet with a found one and resolves it", async () => {
		const Lost = await CreateLost(Resident, { ...Cat, CommunityId });
		const Found = await CreateLost(Neighbor, { Kind: "found", Subject: "pet", Title: "Tabby cat, grey", Description: "White paws, shy, hiding", Area: "Courtyard bins", CommunityId });
		await CreateLost(Neighbor, { Kind: "found", Subject: "item", Title: "Grey tabby cat toy", Area: "Courtyard", CommunityId });
		expect((await GetLost(Resident, Lost.Id)).Matches.map((Row) => Row.Id)).toEqual([Found.Id]);
		await SetLostResolved(Resident, Lost.Id, true);
		expect((await ListLost(Neighbor, { CommunityIds: [CommunityId], Kind: "lost" }))).toHaveLength(0);
		expect((await ListLost(Neighbor, { CommunityIds: [CommunityId], IsResolved: true }))).toHaveLength(1);
	});

	it("enforces ownership, membership, and sane times", async () => {
		const { Id } = await CreateLost(Resident, { ...Cat, CommunityId });
		await expect(GetLost(await MakeUser(), Id)).rejects.toMatchObject({ Code: "not_found" });
		await expect(UpdateLost(Neighbor, Id, Cat)).rejects.toMatchObject({ Code: "not_found" });
		await expect(SetLostResolved(Moderator, Id, true)).rejects.toMatchObject({ Code: "not_found" });
		await expect(CreateLost(Resident, { ...Cat, SeenAt: new Date(Date.now() + 1e8), CommunityId })).rejects.toMatchObject({ Field: "SeenAt" });
		await Db.update(Tables.Posts).set({ RemovedAt: new Date() }).where(eq(Tables.Posts.LostItemId, Id));
		await expect(GetLost(Resident, Id)).rejects.toMatchObject({ Code: "not_found" });
		await expect(DeleteLost(Resident, Id)).rejects.toMatchObject({ Code: "not_found" });
	});
});
