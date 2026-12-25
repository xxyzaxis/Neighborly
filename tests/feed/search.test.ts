import { beforeAll, describe, expect, it } from "vitest";

import { Db, Tables } from "@/server/db";
import { FindSimilar, SearchEverything, type SearchInput } from "@/server/services/search";
import type { Viewer } from "@/server/session";

import { Join, MakeCommunity, MakeMember, MakePost, MakeUser } from "../support/factory";

let Home: typeof Tables.Communities.$inferSelect, Hidden: typeof Tables.Communities.$inferSelect;
let Me: Viewer, Friend: Viewer, Stranger: Viewer;
const Find = async (Text: string, Extra: Partial<SearchInput> = {}, Actor = Me) => (await SearchEverything(Actor, { Text, ...Extra })).Groups;
const Titles = async (Text: string, Extra: Partial<SearchInput> = {}, Actor = Me) => (await Find(Text, Extra, Actor)).flatMap((Group) => Group.Hits.map((Hit) => Hit.Title));
const Soon = (Hours: number) => new Date(Date.now() + Hours * 3_600_000);

beforeAll(async () => {
	Home = await MakeCommunity({ Name: "Orechová 7", Privacy: "private" });
	Hidden = await MakeCommunity({ Name: "Tajná komunita", Privacy: "invite" });
	Me = await MakeMember(Home.Id);
	Friend = await Join(await MakeUser({ Name: "Ľubomír Čáky" }), Home.Id);
	Stranger = await MakeMember(Hidden.Id);
	await MakePost(Friend, Home.Id, { Title: "Kto má rebrík?", Body: "Potrebujem ho na sobotu.", Category: "question" });
	await MakePost(Friend, Home.Id, { Title: "Good plumber", Body: "He fixed our kitchen tap in an hour.", Category: "recommendation" });
	await MakePost(Friend, Home.Id, { Title: "Removed plumber", RemovedAt: new Date() });
	await MakePost(Friend, Home.Id, { Title: "Future plumber", PublishAt: Soon(5) });
	await MakePost(Stranger, Hidden.Id, { Title: "Secret plumber" });
	const Listing = { CommunityId: Home.Id, SellerId: Friend.Id, Category: "tools", ExpiresAt: Soon(500) };
	await Db.insert(Tables.Listings).values([{ ...Listing, Type: "borrow", Title: "Bosch vŕtačka" }, { ...Listing, Type: "sale", Title: "Drill press", PriceCents: 9000 }, { ...Listing, Type: "borrow", Title: "Old drill", ExpiresAt: Soon(-1) }, { ...Listing, CommunityId: Hidden.Id, Type: "borrow", Title: "Secret drill" }]);
	await Db.insert(Tables.Events).values([
		{ CommunityId: Home.Id, OrganizerId: Friend.Id, Title: "Courtyard yoga", StartsAt: Soon(1), EndsAt: Soon(2) },
		{ CommunityId: Home.Id, OrganizerId: Friend.Id, Title: "Far away concert", StartsAt: Soon(24 * 30), EndsAt: Soon(24 * 30 + 2) },
		{ CommunityId: Hidden.Id, Title: "Secret yoga", StartsAt: Soon(1), EndsAt: Soon(2) },
		{ CommunityId: Hidden.Id, Title: "Public yoga", Visibility: "public", StartsAt: Soon(30), EndsAt: Soon(31) },
	]);
	await Db.insert(Tables.Businesses).values([{ Slug: "vodoservis", Name: "Vodoservis Kvapka", Category: "plumbing", Description: "Inštalatér pre celé okolie" }]);
});

describe("search", () => {
	it("finds across languages, accents, and inflections", async () => {
		expect(await Titles("ladder")).toContain("Kto má rebrík?");
		expect(await Titles("REBRIK")).toContain("Kto má rebrík?");
		expect(await Titles("rebríka")).toContain("Kto má rebrík?");
		expect(await Titles("instalatera")).toEqual(expect.arrayContaining(["Good plumber", "Vodoservis Kvapka"]));
	});
	it("tolerates typos and says so", async () => {
		const Outcome = await SearchEverything(Me, { Text: "plumer" });
		expect(Outcome.Groups.flatMap((Group) => Group.Hits.map((Hit) => Hit.Title))).toContain("Good plumber");
		expect(Outcome.IsNear).toBe(true);
	});
	it("leaves out near spellings when something matches exactly", async () => {
		await MakePost(Friend, Home.Id, { Title: "Grill party" });
		expect(await Titles("drill")).not.toContain("Grill party");
	});
	it("answers questions with the right kind first", async () => {
		const Groups = await Find("Who can lend me a drill?");
		expect(Groups[0]!.Type).toBe("listings");
		expect(Groups[0]!.Hits.map((Hit) => Hit.Title)).toEqual(["Bosch vŕtačka"]);
		expect((await Find("Can you recommend a good plumber?"))[0]!.Type).toBe("businesses");
	});
	it("explains the match", async () => {
		const Hit = (await Find("tap")).flatMap((Group) => Group.Hits).find((Item) => Item.Title === "Good plumber");
		expect(Hit).toMatchObject({ MatchedIn: "text", Matched: ["tap"], IsNear: false });
		expect(Hit!.Text).toContain("tap");
	});
	it("never shows removed, future, expired, or foreign content", async () => {
		const Everything = [...(await Titles("plumber")), ...(await Titles("drill")), ...(await Titles("yoga")), ...(await Titles("tajna")), ...(await Titles("secret"))];
		for (const Title of ["Removed plumber", "Future plumber", "Secret plumber", "Old drill", "Secret drill", "Secret yoga", "Tajná komunita"]) expect(Everything).not.toContain(Title);
		expect(await Titles("yoga")).toEqual(expect.arrayContaining(["Courtyard yoga", "Public yoga"]));
		await expect(Find("plumber", { CommunityId: Hidden.Id })).rejects.toMatchObject({ Code: "forbidden" });
		expect(await Titles("plumber", {}, await MakeUser())).toEqual(["Vodoservis Kvapka"]);
	});
	it("finds people only in shared communities, and not across a block", async () => {
		expect(await Titles("lubomir")).toEqual(["Ľubomír Čáky"]);
		expect(JSON.stringify(await Find("lubomir"))).not.toContain("example.test");
		expect(await Titles("lubomir", {}, Stranger)).toEqual([]);
		const Blocked = await MakeMember(Home.Id);
		await Db.insert(Tables.Blocks).values({ BlockerId: Friend.Id, BlockedId: Blocked.Id });
		expect(await Titles("lubomir", {}, Blocked)).toEqual([]);
		expect(await Titles("rebrik", {}, Blocked)).toEqual([]);
	});
	it("filters by kind, date, and community", async () => {
		expect((await Find("plumber", { Type: "posts" })).map((Group) => Group.Type)).toEqual(["posts"]);
		expect(await Titles("", { When: "week" })).not.toContain("Far away concert");
		expect(await Titles("yoga", { CommunityId: Home.Id })).toEqual(["Courtyard yoga"]);
		expect(await Titles("plumber", { When: "past_week" })).toEqual(["Good plumber"]);
	});
	it("survives empty and hostile input", async () => {
		expect(await Find("")).toEqual([]);
		expect(await Find("the of and")).toEqual([]);
		for (const Text of ["'; drop table posts; --", "((((", "\\m[", "%_%", "x".repeat(500)]) await expect(Find(Text)).resolves.toBeInstanceOf(Array);
		expect(await Find("plumber", { Type: "nonsense" as "posts" })).not.toEqual([]);
	});
});

describe("similar questions", () => {
	it("finds the same question asked differently, in my community only", async () => {
		await MakePost(Friend, Home.Id, { Title: "When is the recycling yard open?", Category: "question" });
		const Ask = (Text: string, Actor = Me) => FindSimilar(Actor, { CommunityId: Home.Id, Kind: "question", Text });
		expect((await Ask("What are the opening hours of the recycling yard?"))[0]!.Title).toBe("When is the recycling yard open?");
		expect((await Ask("Has anyone got a ladder?"))[0]!.Title).toBe("Kto má rebrík?");
		expect(await Ask("Does anybody play chess on Mondays?")).toEqual([]);
		await expect(Ask("When is the recycling yard open?", Stranger)).rejects.toMatchObject({ Code: "forbidden" });
	});
});
