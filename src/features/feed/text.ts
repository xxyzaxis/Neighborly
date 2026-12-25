import type { PostCategory } from "@/lib/catalog";

export const ReactionKinds = { like: "Like", thanks: "Thank you", same: "Same here", support: "With you" } as const;
export type ReactionKind = keyof typeof ReactionKinds;

export function Fold(Text: string) {
	return [...Text].map((Letter) => {
		const Plain = Letter.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
		return Plain.length === Letter.length ? Plain : Letter;
	}).join("");
}

export function DetectLanguage(Text: string, Fallback: "en" | "sk" = "en"): "en" | "sk" {
	const Words = Text.toLowerCase().match(/\p{L}+/gu) ?? [];
	const Has = (List: string) => Words.filter((Word) => List.split(" ").includes(Word)).length;
	const Marked = Words.filter((Word) => /[ľščťžýáíéúäôňďĺŕó]/.test(Word)).length;
	const Slovak = Has("je sa na som si by sme ste že pre pri kde ako alebo ale aj do od nie niekto prosím ďakujem máte má dnes zajtra bude ktorý ktorá už len čo v s z o k") + Marked;
	const English = Has("the is are and to of for in you we have has my your with any it this that on at from can does be will was not or i") * 1.5;
	return Slovak === English ? Fallback : Slovak > English ? "sk" : "en";
}

export type Suggestion = { Kind: "category"; Category: PostCategory } | { Kind: "elsewhere"; Category: PostCategory; Href: string };

export function SuggestCategory(Text: string): Suggestion | null {
	const Plain = Fold(Text);
	if (Plain.trim().length < 12) return null;
	const Rules: [RegExp, Suggestion][] = [
		[/\b(gas leak|smell of gas|fire in|fire at|break-?in|broke into|burglar|scam|suspicious|unik plynu|poziar|vlama|podvodni|podozriv|nebezpec)/, { Kind: "category", Category: "safety" }],
		[/\b(lost (my|our|a)|missing (cat|dog|keys)|found (a|some) (keys|cat|dog|wallet|phone|bag)|stratil|strateny|stratena|nasiel som|nasla som)/, { Kind: "elsewhere", Category: "lost_found", Href: "/lost/new" }],
		[/\b(selling|for sale|giving away|give away|free to collect|predam|darujem|na predaj)\b/, { Kind: "elsewhere", Category: "marketplace", Href: "/market/new" }],
		[/\b(need help|needs help|help me|could someone help|can someone help|lend me|borrow a|potrebujem pomoc|pomoze mi|pomohol by|pozica mi|pozical by)/, { Kind: "elsewhere", Category: "help", Href: "/help/new" }],
		[/\b(join us on|come along on|you are invited|we are meeting|pozyvame vas|stretneme sa|pridte v)\b/, { Kind: "elsewhere", Category: "event", Href: "/events/new" }],
		[/\?/, { Kind: "category", Category: "question" }],
		[/\b(i recommend|highly recommend|can recommend|odporucam|mozem odporucit)\b/, { Kind: "category", Category: "recommendation" }],
		[/\b(road ?works|road closed|closed until|new opening|has opened|opens on|obchadzk|rozkopa|uzavret|otvorili|nova prevadzka)/, { Kind: "category", Category: "news" }],
	];
	return Rules.find(([Pattern]) => Pattern.test(Plain))?.[1] ?? null;
}

export function MentionCandidates(Text: string) {
	const Found: string[][] = [];
	for (const Match of Text.matchAll(/(?:^|[^\p{L}\p{N}_@])@(\p{L}[\p{L}'’-]*(?:[ \u00a0]\p{L}[\p{L}'’-]*){0,3})/gu)) {
		const Words = Match[1]!.split(/[ \u00a0]/);
		Found.push(Words.map((_Unused, Position) => Words.slice(0, Position + 1).join(" ")).reverse());
	}
	return Found.slice(0, 20);
}

export type Piece = { Kind: "text"; Text: string } | { Kind: "link"; Text: string; Href: string } | { Kind: "mention"; Text: string; Id: string };

export function SplitText(Text: string, Mentions: { Name: string; Id: string }[]): Piece[] {
	const Names = Mentions.map((Person) => ({ ...Person, Plain: Fold(Person.Name) })).sort((First, Second) => Second.Name.length - First.Name.length);
	const Pieces: Piece[] = [];
	let From = 0;
	const Push = (Until: number) => Until > From && Pieces.push({ Kind: "text", Text: Text.slice(From, Until) });
	for (const Match of Text.matchAll(/https?:\/\/[^\s<>"']+|@(?=\p{L})/gu)) {
		if (Match.index < From) continue;
		if (Match[0] === "@") {
			const Rest = Fold(Text.slice(Match.index + 1, Match.index + 120));
			const Person = Names.find((Item) => Rest.startsWith(Item.Plain) && !/^\p{L}/u.test(Rest.slice(Item.Plain.length)));
			if (!Person) continue;
			Push(Match.index);
			From = Match.index + 1 + Person.Name.length;
			Pieces.push({ Kind: "mention", Text: Text.slice(Match.index, From), Id: Person.Id });
			continue;
		}
		const Address = Match[0].replace(/[.,;:!?)\]]+$/, "");
		if (!URL.canParse(Address)) continue;
		Push(Match.index);
		From = Match.index + Address.length;
		Pieces.push({ Kind: "link", Text: Address.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, ""), Href: Address });
	}
	Push(Text.length);
	return Pieces;
}

export function LangOf(Text: string, Language: "en" | "sk") {
	const Found = DetectLanguage(Text, Language);
	return Found === Language ? undefined : Found;
}
