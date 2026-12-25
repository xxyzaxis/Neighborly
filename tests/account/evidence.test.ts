import { eq, sql } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";

import { Db, Tables } from "@/server/db";
import { ReadMedia } from "@/server/media";
import { DeleteAccount } from "@/server/services/account";
import { StartConversation } from "@/server/services/messages";
import { CreateReport, DecideEscalation, DecideReport, ListEscalations, ListMyReports, ListReports, SanctionMember } from "@/server/services/moderation";
import { KeepReports, RemoveOldEvidence } from "@/server/services/evidence";
import { RemoveOrphanedMedia } from "@/server/services/retention";
import type { Viewer } from "@/server/session";

import { MakeCommunity, MakeMember, MakePost, MakeUser } from "../support/factory";

const Reason = "This was a threat against a neighbor.";
let CommunityId: string;
let Moderator: Viewer;
let Offender: Viewer;
let Victim: Viewer;
let Staff: Viewer;

beforeEach(async () => {
	CommunityId = (await MakeCommunity({ Privacy: "public" })).Id;
	await MakeMember(CommunityId, "owner");
	Moderator = await MakeMember(CommunityId, "moderator");
	Offender = await MakeMember(CommunityId);
	Victim = await MakeMember(CommunityId);
	Staff = await MakeUser({ Profile: { PlatformRole: "admin" } });
});

async function Erase(Person: Viewer) {
	const Id = crypto.randomUUID();
	await Db.insert(Tables.session).values({ id: Id, token: crypto.randomUUID(), userId: Person.Id, expiresAt: new Date(Date.now() + 86_400_000) });
	await DeleteAccount(Person, { SessionId: Id });
}

const Threaten = async () => {
	const { ConversationId } = await StartConversation(Offender, { UserId: Victim.Id, Body: "You will regret this" });
	const [Message] = await Db.select().from(Tables.Messages).where(eq(Tables.Messages.ConversationId, ConversationId));
	return Message!.Id;
};
const Told = async (Person: Viewer) => (await Db.select().from(Tables.Notifications).where(eq(Tables.Notifications.UserId, Person.Id))).map((Row) => Row.Template);

describe("reports about someone who deleted the account", () => {
	it("stay with the reported text for the community, the platform, and the reporter", async () => {
		const Post = await MakePost(Offender, CommunityId, { Title: "Warning", Body: "I know where you live" });
		await CreateReport(Victim, { Target: { PostId: Post.Id }, Reason: "harassment", Details: "I am afraid" });
		await CreateReport(Victim, { Target: { MessageId: await Threaten() }, Reason: "harassment" });
		await CreateReport(Victim, { Target: { UserId: Offender.Id }, CommunityId, Reason: "harassment" });
		await SanctionMember(Moderator, CommunityId, Offender.Id, { Kind: "warn", Reason });
		await Erase(Offender);
		const { Cases } = await ListReports(Moderator, CommunityId);
		expect(Cases).toHaveLength(2);
		const Case = Cases.find((Item) => Item.Kind === "post")!;
		expect(Case).toMatchObject({ IsAccountDeleted: true, Person: null, Href: null, IsChanged: false, Snapshot: { Title: "Warning", Body: "I know where you live" }, Prior: [{ Kind: "warn", Reason }] });
		expect(Cases.find((Item) => Item.Kind === "person")!.Snapshot.Title).toBe("");
		const Passed = (await ListEscalations(Staff)).Cases.find((Item) => Item.Kind === "message" && Item.Snapshot.Body === "You will regret this" && Item.Reports[0]!.ReporterName === Victim.Name);
		expect(Passed).toMatchObject({ IsAccountDeleted: true, Person: null });
		const Mine = await ListMyReports(Victim);
		expect(Mine).toHaveLength(3);
		expect(Mine.every((Item) => Item.IsAccountDeleted && Item.Status === "open")).toBe(true);
		expect(JSON.stringify([await Db.select().from(Tables.Reports).where(eq(Tables.Reports.ReporterId, Victim.Id)), await Db.select().from(Tables.ModerationActions).where(eq(Tables.ModerationActions.CommunityId, CommunityId))])).not.toContain(Offender.Id);
	});

	it("can be decided, and the reporter learns the outcome", async () => {
		const Post = await MakePost(Offender, CommunityId, { Body: "I know where you live" });
		const { Id } = await CreateReport(Victim, { Target: { PostId: Post.Id }, Reason: "harassment" });
		await expect(DecideReport(Moderator, Id, { Action: "confirm", Reason })).rejects.toMatchObject({ Code: "invalid" });
		const Private = await CreateReport(Victim, { Target: { UserId: Offender.Id }, Reason: "harassment" });
		await Erase(Offender);
		await expect(DecideReport(Moderator, Id, { Action: "ban", Reason })).rejects.toThrow("no longer exists");
		await DecideReport(Moderator, Id, { Action: "confirm", Reason });
		await DecideEscalation(Staff, Private.Id, { Action: "confirm", Reason });
		expect((await ListMyReports(Victim)).map((Item) => Item.Status)).toEqual(["resolved", "resolved"]);
		expect((await Told(Victim)).filter((Text) => Text.includes("found right"))).toHaveLength(2);
		expect((await ListReports(Moderator, CommunityId, { Filter: "decided" })).Cases).toHaveLength(1);
	});

	it("keep cases of different people apart and survive content that is erased completely", async () => {
		const Other = await MakeMember(CommunityId);
		for (const Person of [Offender, Other]) {
			const [Listing] = await Db.insert(Tables.Listings).values({ CommunityId, SellerId: Person.Id, Type: "sale", Title: "Lamp", Category: "home", ExpiresAt: new Date(Date.now() + 86_400_000) }).returning();
			const Post = await MakePost(Person, CommunityId, { ListingId: Listing!.Id, Body: "Fake lamp" });
			await CreateReport(Victim, { Target: { PostId: Post.Id }, Reason: "scam" });
			await CreateReport(Victim, { Target: { UserId: Person.Id }, CommunityId, Reason: "scam" });
			const [Comment] = await Db.insert(Tables.Comments).values({ PostId: Post.Id, AuthorId: Moderator.Id, Body: "Careful" }).returning();
			await CreateReport(Victim, { Target: { CommentId: Comment!.Id }, Reason: "other" });
			await Erase(Person);
		}
		const Kinds = (await ListReports(await MakeMember(CommunityId, "admin"), CommunityId)).Cases.map((Item) => [Item.Kind, Item.Reports.length, Item.IsAccountDeleted]);
		expect(Kinds.sort()).toEqual([["comment", 1, false], ["comment", 1, false], ["person", 1, true], ["person", 1, true], ["post", 1, true], ["post", 1, true]]);
	});

	it("stay untouched when the reporter leaves", async () => {
		const Post = await MakePost(Offender, CommunityId, { Body: "Rude" });
		await CreateReport(Victim, { Target: { PostId: Post.Id }, Reason: "other" });
		await Erase(Victim);
		expect((await ListReports(Moderator, CommunityId)).Cases).toMatchObject([{ IsAccountDeleted: false, Person: { Id: Offender.Id } }]);
	});

	it("keep reported photos for reviewers only", async () => {
		const Photo = async () => (await Db.insert(Tables.Media).values({ OwnerId: Offender.Id, Key: `${crypto.randomUUID()}.webp`, Mime: "image/webp", Bytes: 1, Scope: "community", ScopeId: CommunityId, CreatedAt: new Date(Date.now() - 5 * 86_400_000) }).returning())[0]!.Id;
		const [Reported, Plain] = [await Photo(), await Photo()];
		const Post = await MakePost(Offender, CommunityId, { Body: "Look" });
		await Db.insert(Tables.PostMedia).values({ PostId: Post.Id, MediaId: Reported, Position: 0 });
		const { Id } = await CreateReport(Victim, { Target: { PostId: Post.Id }, Reason: "privacy" });
		await Erase(Offender);
		const Exists = async (MediaId: string) => (await Db.$count(Tables.Media, eq(Tables.Media.Id, MediaId))) === 1;
		expect([await Exists(Reported), await Exists(Plain)]).toEqual([true, false]);
		const Sees = (Reader: Viewer) => ReadMedia(Reported, Reader, null).then((Found) => Found !== null, () => true);
		expect([await Sees(Moderator), await Sees(Victim)]).toEqual([true, false]);
		await RemoveOrphanedMedia();
		expect(await Exists(Reported)).toBe(true);
		await Db.delete(Tables.Reports).where(eq(Tables.Reports.Id, Id));
		await RemoveOrphanedMedia();
		expect(await Exists(Reported)).toBe(false);
	});

	it("are removed 12 months after they are closed, never while open", async () => {
		const Make = async (Status: "open" | "resolved", Months: number, IsLeft: boolean) => {
			const Person = await MakeUser();
			const [Row] = await Db.insert(Tables.Reports).values({ TargetUserId: Person.Id, Reason: "scam", Status, ResolvedAt: Status === "open" ? null : sql`now() - ${`${Months} months`}::interval` as never, CreatedAt: sql`now() - ${`${Months} months`}::interval` as never }).returning();
			const [Action] = await Db.insert(Tables.ModerationActions).values({ TargetUserId: Person.Id, Kind: "warn", Reason, ReportId: Row!.Id, CreatedAt: sql`now() - ${`${Months} months`}::interval` as never }).returning();
			if (IsLeft) await Db.transaction((Connection) => KeepReports(Connection, Person.Id));
			return [Row!.Id, Action!.Id] as const;
		};
		const All = [await Make("open", 30, true), await Make("resolved", 11, true), await Make("resolved", 13, true), await Make("resolved", 30, false)];
		await RemoveOldEvidence();
		expect(await Promise.all(All.map(async ([Report, Action]) => [await Db.$count(Tables.Reports, eq(Tables.Reports.Id, Report)), await Db.$count(Tables.ModerationActions, eq(Tables.ModerationActions.Id, Action))]))).toEqual([[1, 1], [1, 1], [0, 0], [1, 1]]);
	});
});
