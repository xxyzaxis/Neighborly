import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";

import { Db, Tables } from "@/server/db";
import { AcceptInvitation, CreateInvitation, InviteByEmail, PreviewInvitation } from "@/server/services/invitations";
import { DecideRequests, EndMembership } from "@/server/services/members";
import { ListReports, SanctionMember } from "@/server/services/moderation";
import { CreatePost, EditPost, GetPost } from "@/server/services/posts";
import type { Viewer } from "@/server/session";

import { MakeCommunity, MakeMember, MakeUser } from "../support/factory";

let Id: string;
let Lead: Viewer;
let Person: Viewer;
const Invite = async (Email: string) => {
	const Outcome = await InviteByEmail(Lead, Id, { Emails: Email });
	return { ...Outcome, Row: (await Db.select().from(Tables.Invitations).where(eq(Tables.Invitations.CommunityId, Id))).filter((Row) => Row.Email === Email).at(-1)! };
};
const Uses = async (Code: string) => (await Db.select().from(Tables.Invitations).where(eq(Tables.Invitations.Code, Code)))[0]!.Uses;

beforeEach(async () => {
	Id = (await MakeCommunity({ Privacy: "private" })).Id;
	Lead = await MakeMember(Id, "owner");
	Person = await MakeUser();
});

describe("an invitation addressed to a person", () => {
	it("lets somebody back in after moving out, even shortly after the first one", async () => {
		const First = await Invite(Person.Email);
		expect(await AcceptInvitation(Person, First.Row.Code)).toMatchObject({ Status: "active" });
		await EndMembership(Lead, Id, Person.Id);
		const Neighbor = await MakeUser();
		await AcceptInvitation(Neighbor, (await Invite(Neighbor.Email)).Row.Code);
		expect((await Invite(Neighbor.Email)).Sent).toBe(0);
		await expect(AcceptInvitation(Person, First.Row.Code)).rejects.toMatchObject({ Code: "conflict" });
		const Second = await Invite(Person.Email);
		expect(Second.Sent).toBe(1);
		expect(await PreviewInvitation(Person, Second.Row.Code, "")).toMatchObject({ State: "active", NeedsApproval: false });
		expect(await AcceptInvitation(Person, Second.Row.Code)).toMatchObject({ Status: "active" });
		expect(await Uses(Second.Row.Code)).toBe(1);
		expect(await Db.select().from(Tables.FormerMembers).where(eq(Tables.FormerMembers.UserId, Person.Id))).toEqual([]);
	});

	it("is not used up when it only leads to a request, and is then approved", async () => {
		const Early = await Invite(Person.Email);
		await Db.update(Tables.Invitations).set({ CreatedAt: new Date(Date.now() - 1e6) }).where(eq(Tables.Invitations.Id, Early.Row.Id));
		await Db.insert(Tables.FormerMembers).values({ CommunityId: Id, UserId: Person.Id, Kind: "moved_out" });
		for (let Round = 0; Round < 2; Round++) expect(await AcceptInvitation(Person, Early.Row.Code)).toMatchObject({ Status: "pending" });
		expect(await Uses(Early.Row.Code)).toBe(0);
		expect(await PreviewInvitation(Person, Early.Row.Code, "")).toMatchObject({ State: "active", Status: "pending", NeedsApproval: true });
		await DecideRequests(Lead, Id, [Person.Id], true);
		expect(await Uses(Early.Row.Code)).toBe(1);
	});

	it("does not overrule a removal for breaking the rules, or work for another address", async () => {
		const Stranger = await MakeUser();
		for (const Someone of [Person, Stranger]) await AcceptInvitation(Someone, (await Invite(Someone.Email)).Row.Code);
		await SanctionMember(Lead, Id, Person.Id, { Kind: "remove_member", Reason: "Repeated insults in the hallway." });
		await EndMembership(Lead, Id, Stranger.Id);
		const Again = await Invite(Person.Email);
		expect(await AcceptInvitation(Person, Again.Row.Code)).toMatchObject({ Status: "pending" });
		expect(await AcceptInvitation(Stranger, Again.Row.Code)).toMatchObject({ Status: "pending" });
		expect(await Uses(Again.Row.Code)).toBe(0);
	});

	it("shows a waiting request instead of the form, also when the code has ended", async () => {
		const { Code, Id: InvitationId } = await CreateInvitation(Lead, Id, { Label: "Poster", GrantsVerified: true, MaxUses: 1 });
		await Db.insert(Tables.FormerMembers).values({ CommunityId: Id, UserId: Person.Id, Kind: "moved_out" });
		expect(await AcceptInvitation(Person, Code)).toMatchObject({ Status: "pending" });
		expect(await PreviewInvitation(Person, Code, "")).toMatchObject({ Status: "pending", NeedsApproval: true });
		await Db.update(Tables.Invitations).set({ RevokedAt: new Date() }).where(eq(Tables.Invitations.Id, InvitationId));
		expect(await PreviewInvitation(Person, Code, "")).toMatchObject({ State: "revoked", Status: "pending", NeedsApproval: true, Community: { Id } });
	});
});

describe("posts that claim to be official", () => {
	it("get a label and one report for the moderators, while quotes and staff do not", async () => {
		const Member = await MakeMember(Id);
		const Write = (Actor: Viewer, Title: string, Body: string) => CreatePost(Actor, { Kind: "post", CommunityId: Id, Title, Body, Category: "safety" });
		const Fake = await Write(Member, "OFFICIAL: Notice from the town office", "Bring 50 euros.");
		expect((await GetPost(Lead, Fake.Id)).View.IsClaimingOfficial).toBe(true);
		await EditPost(Member, Fake.Id, { Title: "OFFICIAL: Notice from the town office", Body: "Bring 60 euros.", Category: "safety" });
		const { Cases } = await ListReports(Lead, Id);
		expect(Cases).toHaveLength(1);
		expect(Cases[0]!.Reports).toMatchObject([{ IsAutomatic: true, Reason: "misinformation" }]);
		const Quote = await Write(Member, "Is this real?", "A paper on the door says „Official notice: water off“.");
		const Own = await Write(Lead, "Official notice", "From us.");
		for (const Post of [Quote, Own]) expect((await GetPost(Member, Post.Id)).View.IsClaimingOfficial).toBe(false);
		expect((await ListReports(Lead, Id)).Cases).toHaveLength(1);
	});
});
