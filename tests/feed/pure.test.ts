import { describe, expect, it } from "vitest";

import { MarkMatches, ParseQuery, RangeOf, TypesFor } from "@/features/feed/query";
import { RankPosts, type Candidate } from "@/features/feed/ranking";
import { DetectLanguage, Fold, MentionCandidates, SplitText, SuggestCategory } from "@/features/feed/text";

const Now = new Date("2026-05-13T10:00:00Z");
const Ago = (Hours: number) => new Date(Now.getTime() - Hours * 3_600_000);
const Make = (Id: string, Overrides: Partial<Candidate> = {}): Candidate => ({ Id, PublishAt: Ago(10), LastActivityAt: Ago(10), AuthorId: `author-${Id}`, Category: "general", CommunityKind: "neighborhood", CommunityTopic: "", CommentCount: 0, ReactionCount: 0, EventStartsAt: null, IsOpenHelp: false, IsSettled: false, IsOfficial: false, FollowsAuthor: false, FollowsPost: false, ...Overrides });
const Me = { Id: "me", Interests: ["events"] };
const Order = (Posts: Candidate[]) => RankPosts(Posts, Me, Now).map((Item) => Item.Id);

describe("For You ranking", () => {
	it("puts newer posts first when nothing else differs", () => {
		expect(Order([Make("old", { PublishAt: Ago(80) }), Make("new", { PublishAt: Ago(1) })])).toEqual(["new", "old"]);
	});
	it("lifts safety, open help, unanswered questions, and followed people", () => {
		for (const Boost of [{ Category: "safety" as const }, { IsOpenHelp: true }, { Category: "question" as const }, { FollowsAuthor: true }]) expect(Order([Make("plain", { PublishAt: Ago(8) }), Make("lifted", Boost)])[0]).toBe("lifted");
	});
	it("lifts events that start soon and matches interests, with the true reasons", () => {
		const [First] = RankPosts([Make("plain", { PublishAt: Ago(1) }), Make("soon", { Category: "event", EventStartsAt: new Date(Now.getTime() + 20 * 3_600_000) })], Me, Now);
		expect(First!.Id).toBe("soon");
		expect(First!.Reasons.map((Reason) => Reason.Key)).toEqual(["fresh", "soon", "interest"]);
		expect(First!.Reasons.find((Reason) => Reason.Key === "interest")!.Detail).toBe("events");
	});
	it("sinks what is settled or over", () => {
		expect(Order([Make("sold", { IsSettled: true, PublishAt: Ago(1) }), Make("plain")])).toEqual(["plain", "sold"]);
		expect(Order([Make("over", { EventStartsAt: Ago(1), PublishAt: Ago(1) }), Make("plain")])).toEqual(["plain", "over"]);
	});
	it("does not praise my own unanswered question", () => {
		expect(RankPosts([Make("mine", { AuthorId: "me", Category: "question" })], Me, Now)[0]!.Reasons.map((Reason) => Reason.Key)).not.toContain("unanswered");
	});
	it("spaces out one busy author", () => {
		const Busy = ["a", "b", "c"].map((Id, Position) => Make(Id, { AuthorId: "busy", PublishAt: Ago(1 + Position / 10) }));
		const Ranked = RankPosts([...Busy, Make("other", { PublishAt: Ago(5) })], Me, Now);
		expect(Ranked.map((Item) => Item.Id)).toEqual(["a", "other", "b", "c"]);
		expect(Ranked[2]!.Reasons.at(-1)!.Key).toBe("repeated");
	});
	it("never lets one person fill the page, and keeps official notices on top", () => {
		const Flood = Array.from({ length: 6 }, (_Unused, Position) => Make(`advert-${Position}`, { AuthorId: "seller", PublishAt: Ago(0.1 + Position / 100), CommentCount: 5 }));
		const Others = Array.from({ length: 24 }, (_Unused, Position) => Make(`post-${String(Position).padStart(2, "0")}`, { PublishAt: Ago(30 + Position * 5) }));
		const Notices = ["gas", "code"].map((Id) => Make(Id, { AuthorId: "admin", IsOfficial: true, Category: "announcement", PublishAt: Ago(12) }));
		const Ranked = Order([...Flood, ...Others, ...Notices]);
		expect(Ranked.slice(0, 2).sort()).toEqual(["code", "gas"]);
		expect(Ranked).toHaveLength(32);
		const IsAdvert = (Id: string) => Id.startsWith("advert");
		for (let Start = 0; Start + 8 <= Ranked.length; Start++) expect(Ranked.slice(Start, Start + 8).filter(IsAdvert).length, `from ${Start}`).toBeLessThanOrEqual(2);
		for (let Position = 1; Position < Ranked.length; Position++) expect(IsAdvert(Ranked[Position]!) && IsAdvert(Ranked[Position - 1]!)).toBe(false);
	});
	it("shows everything even when only one person writes", () => {
		expect(Order(["a", "b", "c", "d"].map((Id, Position) => Make(Id, { AuthorId: "only", PublishAt: Ago(Position + 1) })))).toEqual(["a", "b", "c", "d"]);
	});
	it("is deterministic for ties and an empty list", () => {
		expect(Order([Make("x"), Make("y")])).toEqual(Order([Make("y"), Make("x")]));
		expect(RankPosts([], Me, Now)).toEqual([]);
	});
});

describe("search questions", () => {
	const Terms = (Text: string) => ParseQuery(Text).Terms.map((Term) => Term.Text);
	it("reduces questions in both languages to what matters", () => {
		expect(Terms("Who can lend me a ladder?")).toEqual(["ladder"]);
		expect(ParseQuery("Who can lend me a ladder?").Intents).toEqual(["borrow"]);
		expect(Terms("Kto mi požičia vŕtačku?")).toEqual(["vrtacku"]);
		expect(ParseQuery("Kto mi požičia vŕtačku?").Intents).toEqual(["borrow"]);
		expect(Terms("Can anyone recommend a good plumber")).toEqual(["plumber"]);
		expect(ParseQuery("Viete odporučiť inštalatéra?")).toMatchObject({ Terms: [{ Text: "instalatera" }], Intents: ["recommend"] });
	});
	it("understands dates and events", () => {
		expect(ParseQuery("What's happening this weekend?")).toEqual({ Terms: [], Intents: ["events"], When: "weekend" });
		expect(ParseQuery("Čo sa deje zajtra")).toEqual({ Terms: [], Intents: ["events"], When: "tomorrow" });
		expect(TypesFor(ParseQuery("podujatia cez víkend"))).toEqual(["events"]);
		expect(TypesFor(ParseQuery("yoga tomorrow"))[0]).toBe("events");
	});
	it("connects words across languages and inflections", () => {
		const Stems = (Text: string) => ParseQuery(Text).Terms[0]!.Stems;
		expect(Stems("vŕtačku").some((Stem) => "vrtacka".startsWith(Stem))).toBe(true);
		expect(Stems("vŕtačku")).toContain("drill");
		expect(Stems("ladder").some((Stem) => "rebrik".startsWith(Stem))).toBe(true);
	});
	it("tells a price limit from a time or a distance", () => {
		expect(ParseQuery("bike under 50")).toMatchObject({ MaxCents: 5000, Terms: [{ Text: "bike" }] });
		expect(ParseQuery("stolička do 49,90 eur")).toMatchObject({ MaxCents: 4990, Terms: [{ Text: "stolicka" }] });
		for (const Text of ["bus do 5 minut", "cafe under 500 m", "party up to 50 people", "open do 18:00", "Lipova 12"]) expect(ParseQuery(Text).MaxCents, Text).toBeUndefined();
	});
	it("computes local days, also across the summer time change", () => {
		expect(RangeOf("tomorrow", Now)).toEqual({ From: new Date("2026-05-13T22:00:00Z"), Until: new Date("2026-05-14T22:00:00Z") });
		expect(RangeOf("weekend", Now)).toEqual({ From: new Date("2026-05-15T22:00:00Z"), Until: new Date("2026-05-17T22:00:00Z") });
		expect(RangeOf("today", new Date("2026-01-10T23:30:00Z")).From).toEqual(new Date("2026-01-10T23:00:00Z"));
	});
	it("marks matches without breaking accents, and ignores pattern characters", () => {
		expect(MarkMatches("Požičiam vŕtačku.", ["vrtacku"])).toEqual([{ Text: "Požičiam ", IsMatch: false }, { Text: "vŕtačku", IsMatch: true }, { Text: ".", IsMatch: false }]);
		expect(MarkMatches("a(b", ["(b"]).map((Piece) => Piece.Text).join("")).toBe("a(b");
		expect(ParseQuery("((( \\ [a-z]* %%% ")).toMatchObject({ When: null });
	});
});

describe("text", () => {
	it("folds accents and keeps length", () => {
		expect(Fold("Ľščťžýáíéôň ẞ")).toHaveLength("Ľščťžýáíéôň ẞ".length);
		expect(Fold("Žltý KÔŇ")).toBe("zlty kon");
	});
	it("tells Slovak from English", () => {
		expect(DetectLanguage("Dobrý deň, kto by mi vedel poradiť?", "en")).toBe("sk");
		expect(DetectLanguage("Does anyone have a spare chair for the party?", "sk")).toBe("en");
		expect(DetectLanguage("OK", "sk")).toBe("sk");
	});
	it("splits links and mentions as data, never markup", () => {
		expect(SplitText("Ahoj @Zuzana Benková, https://example.com/a. <b>x</b> javascript:alert(1)", [{ Id: "z", Name: "Zuzana Benková" }])).toEqual([
			{ Kind: "text", Text: "Ahoj " },
			{ Kind: "mention", Text: "@Zuzana Benková", Id: "z" },
			{ Kind: "text", Text: ", " },
			{ Kind: "link", Text: "example.com/a", Href: "https://example.com/a" },
			{ Kind: "text", Text: ". <b>x</b> javascript:alert(1)" },
		]);
		expect(MentionCandidates("mail me@example.com or @Eva")).toEqual([["Eva"]]);
	});
	it("suggests a category only when it is clear", () => {
		expect(SuggestCategory("Predám detskú postieľku, ako nová")).toMatchObject({ Kind: "elsewhere", Href: "/market/new" });
		expect(SuggestCategory("When does the recycling yard open?")).toEqual({ Kind: "category", Category: "question" });
		expect(SuggestCategory("There is a smell of gas on the stairs")).toEqual({ Kind: "category", Category: "safety" });
		expect(SuggestCategory("Lovely evening in the courtyard yesterday")).toBeNull();
	});
});
