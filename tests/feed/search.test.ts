import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { RangeOf } from "@/features/feed/query";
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
	it("counts one word once, so a page that has both words of the question comes first", async () => {
		await Db.update(Tables.Communities).set({ Shortcuts: [{ Label: "Kalendár zvozu odpadu", Url: "https://example.test/odpad" }] }).where(eq(Tables.Communities.Id, Home.Id));
		await MakePost(Friend, Home.Id, { Title: "Kontajnery", Body: "Kontajnery budú v sobotu na dvore." });
		const Groups = await Find("kedy je zvoz odpadu");
		expect(Groups[0]!.Hits[0]!.Title).toBe("Kalendár zvozu odpadu");
		for (const Hit of Groups.flatMap((Group) => Group.Hits)) expect(new Set(Hit.Matched).size).toBe(Hit.Matched.length);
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

describe("search in the words people use", () => {
	const Weekend = () => RangeOf("weekend");
	let Place: typeof Tables.Communities.$inferSelect, Reader: Viewer;
	const Look = async (Text: string) => (await SearchEverything(Reader, { Text })).Groups;
	const Names = async (Text: string) => (await Look(Text)).flatMap((Group) => Group.Hits.map((Hit) => Hit.Title));
	beforeAll(async () => {
		Place = await MakeCommunity({ Name: "Topoľová 3" });
		Reader = await MakeMember(Place.Id);
		const Seller = await MakeMember(Place.Id);
		await MakePost(Seller, Place.Id, { Title: "No hot water on Tuesday", Body: "The boiler is being replaced between 8:00 and 12:00.", IsOfficial: true, Category: "announcement" });
		await MakePost(Seller, Place.Id, { Title: "Odstávka teplej vody", Body: "V utorok od 8:00.", IsOfficial: true, Category: "announcement" });
		await MakePost(Seller, Place.Id, { Title: "Sewing machine advice", Body: "Which one would you buy?" });
		await MakePost(Seller, Place.Id, { Title: "Vodič autobusu hľadá byt", Body: "Od marca." });
		const Listing = { CommunityId: Place.Id, SellerId: Seller.Id, Type: "sale" as const, Category: "vehicles", ExpiresAt: Soon(500) };
		await Db.insert(Tables.Listings).values([{ ...Listing, Title: "Red bike", PriceCents: 9000 }, { ...Listing, Title: "Blue bike", PriceCents: 12050 }, { ...Listing, Title: "Bike with a child seat", PriceCents: 14000 }, { ...Listing, Type: "wanted", Title: "Bike wanted", PriceCents: 5000 }, { ...Listing, Category: "furniture", Title: "Oak shelf", PriceCents: 3000 }]);
		await Db.insert(Tables.Businesses).values([{ Slug: "gombik", Name: "Detský klub Gombík", Category: "childcare", Description: "Hry a tvorenie" }]);
		await Db.insert(Tables.Events).values([{ CommunityId: Place.Id, Title: "Playground morning", Category: "kids", StartsAt: new Date(Weekend().Until.getTime() + 36 * 3_600_000), EndsAt: new Date(Weekend().Until.getTime() + 38 * 3_600_000) }, { CommunityId: Place.Id, Title: "Choir", Category: "culture", StartsAt: Soon(24 * 20), EndsAt: Soon(24 * 20 + 1) }]);
	});
	afterAll(() => Db.delete(Tables.Businesses).where(eq(Tables.Businesses.Slug, "gombik")));
	it("finds the water outage in every Slovak word form", async () => {
		for (const Text of ["teplá voda", "voda", "vodu", "vody", "vodou", "teplej vode", "kedy nepôjde teplá voda?", "kedy nebude teplá voda", "odstávka vody", "when is the hot water off"]) {
			const Found = await Names(Text);
			expect(Found, Text).toEqual(expect.arrayContaining(["No hot water on Tuesday", "Odstávka teplej vody"]));
			expect(Found, Text).not.toContain("Sewing machine advice");
			expect(Found, Text).not.toContain("Vodič autobusu hľadá byt");
		}
	});
	it("searches category labels in both languages, whatever the interface language", async () => {
		for (const Text of ["childcare", "babysitter", "nanny", "stráženie detí", "opatrovateľka"]) expect(await Names(Text), Text).toContain("Detský klub Gombík");
		expect(await Names("nábytok")).toContain("Oak shelf");
		expect(await Names("furniture")).toContain("Oak shelf");
		expect(await Names("kultúra")).toContain("Choir");
		const Hit = (await Look("childcare")).flatMap((Group) => Group.Hits).find((Item) => Item.Title === "Detský klub Gombík");
		expect(Hit).toMatchObject({ MatchedIn: "topic", IsNear: false });
	});
	it("maps kids to events for children, and offers the next date when the weekend is empty", async () => {
		for (const Text of ["Something for kids this weekend", "niečo pre deti cez víkend"]) {
			const [Events] = await Look(Text);
			expect(Events, Text).toMatchObject({ Type: "events", IsLater: true });
			expect(Events!.Hits.map((Hit) => Hit.Title), Text).toEqual(["Playground morning"]);
		}
		for (const Text of ["events for kids", "kids events", "podujatia pre deti"]) expect((await Look(Text))[0], Text).toMatchObject({ Type: "events", IsLater: false });
		const { From, Until } = Weekend();
		await Db.insert(Tables.Events).values({ CommunityId: Place.Id, Title: "Puppet theater", Category: "kids", StartsAt: new Date(Until.getTime() - 7_200_000), EndsAt: new Date(Until.getTime() - 3_600_000) });
		expect(From < Until).toBe(true);
		const [Events] = await Look("Something for kids this weekend");
		expect(Events).toMatchObject({ Type: "events", IsLater: false });
		expect(Events!.Hits.map((Hit) => Hit.Title)).toEqual(["Puppet theater"]);
	});
	it("finds shortcuts, rules, and pages of my communities by everyday words for waste", async () => {
		await Db.update(Tables.Communities).set({ Shortcuts: [{ Label: "Waste collection calendar", Url: "https://example.test/waste" }, { Label: "Bad link", Url: "javascript:alert(1)" }], Rules: "Quiet hours are from 22:00.\nV pivnici sa nefajčí." }).where(eq(Tables.Communities.Id, Place.Id));
		for (const Text of ["kedy je zvoz odpadu", "smeti", "vývoz odpadu", "triedenie", "trash", "recycling", "waste collection", "odpad"]) expect(await Names(Text), Text).toContain("Waste collection calendar");
		const Page = async (Text: string) => (await Look(Text)).find((Group) => Group.Type === "pages")?.Hits.map((Hit) => [Hit.Title, Hit.Text]);
		expect(await Page("quiet hours")).toEqual([["Rules", "Quiet hours are from 22:00."]]);
		expect(await Page("pivnica")).toEqual([["Rules", "V pivnici sa nefajčí."]]);
		expect(await Page("pravidlá")).toEqual([["About and rules", ""]]);
		expect(await Page("bad link")).toBeUndefined();
		expect((await SearchEverything(await MakeUser(), { Text: "smeti" })).Groups.filter((Group) => Group.Type === "pages")).toEqual([]);
	});
	it("says when a price limit leaves nothing, and offers the nearest", async () => {
		for (const Text of ["bike under 50 euros", "bicykel do 50 eur"]) {
			const [Group] = await Look(Text);
			expect(Group, Text).toMatchObject({ Type: "listings", IsOver: true });
			expect(Group!.Hits.map((Hit) => Hit.Title), Text).toEqual(["Red bike", "Blue bike", "Bike with a child seat"]);
		}
	});
	it("shows a repeating event once", async () => {
		const SeriesId = crypto.randomUUID();
		await Db.insert(Tables.Events).values([1, 2, 3].map((Month) => ({ CommunityId: Place.Id, SeriesId, Title: "Repair hour", StartsAt: Soon(24 * 30 * Month), EndsAt: Soon(24 * 30 * Month + 1) })));
		const Hits = (await Look("repair hour")).find((Group) => Group.Type === "events")!.Hits;
		expect(Hits.map((Hit) => [Hit.Title, Hit.MoreDates])).toEqual([["Repair hour", 2]]);
	});
	it("forgives swapped letters and says the spelling was close", async () => {
		const Outcome = await SearchEverything(Reader, { Text: "bycicle" });
		expect(Outcome.Groups.flatMap((Group) => Group.Hits.map((Hit) => Hit.Title))).toContain("Red bike");
		expect(Outcome.IsNear).toBe(true);
	});
	it("reads a price limit in both languages", async () => {
		for (const Text of ["bike under 100 euros", "bike under 100", "bicykel do 100 eur", "bicykel do 100 €", "bike up to €100"]) expect(await Names(Text), Text).toEqual(["Red bike"]);
		expect(await Names("bike under 130")).toEqual(expect.arrayContaining(["Red bike", "Blue bike"]));
	});
});
