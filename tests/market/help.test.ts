import { and, eq, like } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";

import { Db, Tables } from "@/server/db";
import type { Viewer } from "@/server/session";
import { AcceptHelper, CancelHelp, CompleteHelp, CreateHelp, DeleteHelp, GetHelp, ListHelp, ListThanks, ReopenHelp, RespondToHelp, UpdateHelp, WithdrawResponse } from "@/server/services/help";

import { Join, MakeCommunity, MakeMember, MakeUser } from "../support/factory";

let CommunityId: string;
let Author: Viewer;
let Helper: Viewer;
let Other: Viewer;
let Id: string;
const Ask = { Direction: "request" as const, Title: "Carry a sofa to the third floor", Category: "carrying" as const, Reward: "Coffee and cake" };
const Notices = (Person: Viewer, Text: string) => Db.select().from(Tables.Notifications).where(and(eq(Tables.Notifications.UserId, Person.Id), like(Tables.Notifications.Template, `%${Text}%`)));

beforeEach(async () => {
	CommunityId = (await MakeCommunity()).Id;
	[Author, Helper, Other] = [await MakeMember(CommunityId), await MakeMember(CommunityId), await MakeMember(CommunityId)];
	Id = (await CreateHelp(Author, { ...Ask, CommunityId })).Id;
});

describe("help", () => {
	it("goes from open to a thank-you note", async () => {
		await RespondToHelp(Helper, Id, "I am home after five.");
		expect(await GetHelp(Author, Id)).toMatchObject({ Status: "responses", ResponseCount: 1 });
		expect(await Notices(Author, "can help you with")).toHaveLength(1);
		await AcceptHelper(Author, Id, (await GetHelp(Author, Id)).Responses[0]!.Id);
		expect(await GetHelp(Helper, Id)).toMatchObject({ Status: "in_progress", HelperId: Helper.Id });
		await expect(RespondToHelp(Other, Id, "Me too")).rejects.toMatchObject({ Code: "conflict" });
		await CompleteHelp(Author, Id, "You saved my back.");
		expect(await Notices(Helper, "thanks you")).toHaveLength(1);
		const Thanks = await ListThanks(Other, [CommunityId]);
		expect(Thanks.Finished).toBe(1);
		expect(Thanks.Notes[0]).toMatchObject({ Note: "You saved my back." });
		expect((await ListHelp(Other, { CommunityIds: [CommunityId], Direction: "request" })).Items).toEqual([]);
	});

	it("shows responses only to the author and to the person who wrote them", async () => {
		await RespondToHelp(Helper, Id, "Private words");
		expect((await GetHelp(Other, Id)).Responses).toEqual([]);
		expect((await GetHelp(Helper, Id)).Responses).toHaveLength(1);
		await RespondToHelp(Other, Id, "Also free");
		expect((await GetHelp(Helper, Id)).Responses).toHaveLength(1);
		expect((await GetHelp(Author, Id)).Responses).toHaveLength(2);
		await AcceptHelper(Author, Id, (await GetHelp(Author, Id)).Responses[0]!.Id);
		expect((await GetHelp(await MakeMember(CommunityId), Id)).HelperId).toBeNull();
	});

	it("opens again when the helper drops out or the author reopens", async () => {
		await RespondToHelp(Helper, Id, "I can come");
		await AcceptHelper(Author, Id, (await GetHelp(Author, Id)).Responses[0]!.Id);
		await WithdrawResponse(Helper, Id);
		expect(await GetHelp(Author, Id)).toMatchObject({ Status: "open", HelperId: null });
		expect(await Notices(Author, "no longer make it")).toHaveLength(1);
		await RespondToHelp(Helper, Id, "I can after all");
		await AcceptHelper(Author, Id, (await GetHelp(Author, Id)).Responses[0]!.Id);
		await ReopenHelp(Author, Id);
		expect(await GetHelp(Author, Id)).toMatchObject({ Status: "responses", HelperId: null });
	});

	it("tells people who answered when it is cancelled", async () => {
		await RespondToHelp(Helper, Id, "On my way");
		await CancelHelp(Author, Id);
		expect(await Notices(Helper, "no longer needs")).toHaveLength(1);
		await expect(RespondToHelp(Other, Id, "Hello")).rejects.toMatchObject({ Code: "conflict" });
		await expect(CompleteHelp(Author, Id, "")).rejects.toMatchObject({ Code: "conflict" });
	});

	it("enforces permissions", async () => {
		const Outsider = await MakeUser();
		await expect(GetHelp(Outsider, Id)).rejects.toMatchObject({ Code: "not_found" });
		await expect(RespondToHelp(Outsider, Id, "Hello")).rejects.toMatchObject({ Code: "not_found" });
		await expect(RespondToHelp(Author, Id, "Hello")).rejects.toThrow("yours");
		await RespondToHelp(Helper, Id, "Hello");
		await expect(RespondToHelp(Helper, Id, "Again")).rejects.toMatchObject({ Code: "conflict" });
		const ResponseId = (await GetHelp(Author, Id)).Responses[0]!.Id;
		await expect(AcceptHelper(Helper, Id, ResponseId)).rejects.toMatchObject({ Code: "not_found" });
		await expect(UpdateHelp(await MakeMember(CommunityId, "admin"), Id, Ask)).rejects.toMatchObject({ Code: "not_found" });
		const Suspended = await Join(await MakeUser({ Profile: { SuspendedUntil: new Date(Date.now() + 1e8) } }), CommunityId);
		await expect(CreateHelp(Suspended, { ...Ask, CommunityId })).rejects.toMatchObject({ Code: "forbidden" });
		await expect(RespondToHelp(Suspended, Id, "Hello")).rejects.toMatchObject({ Code: "forbidden" });
		await Db.insert(Tables.Blocks).values({ BlockerId: Author.Id, BlockedId: Helper.Id });
		await expect(GetHelp(Helper, Id)).rejects.toMatchObject({ Code: "not_found" });
		await expect(AcceptHelper(Author, Id, ResponseId)).rejects.toMatchObject({ Code: "conflict" });
	});

	it("does not accept a response from another request", async () => {
		const Elsewhere = await CreateHelp(Author, { ...Ask, CommunityId });
		await RespondToHelp(Helper, Elsewhere.Id, "Here");
		await RespondToHelp(Other, Id, "Here too");
		await expect(AcceptHelper(Author, Id, (await GetHelp(Author, Elsewhere.Id)).Responses[0]!.Id)).rejects.toMatchObject({ Code: "conflict" });
	});

	it("keeps an active request from disappearing under the helper", async () => {
		await RespondToHelp(Helper, Id, "Yes");
		await AcceptHelper(Author, Id, (await GetHelp(Author, Id)).Responses[0]!.Id);
		await expect(DeleteHelp(Author, Id)).rejects.toMatchObject({ Code: "conflict" });
		await CancelHelp(Author, Id);
		await DeleteHelp(Author, Id);
		await expect(GetHelp(Author, Id)).rejects.toMatchObject({ Code: "not_found" });
	});
});
