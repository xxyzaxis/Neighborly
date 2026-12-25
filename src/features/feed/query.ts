import { Fold } from "./text";
import type { SearchType } from "./types";

export type When = "today" | "tomorrow" | "weekend" | "week" | "past_week" | "past_month";
export type Intent = "events" | "borrow" | "recommend" | "free" | "buy" | "help" | "lost" | "issue";
export type Parsed = { Terms: Term[]; Intents: Intent[]; When: When | null; MaxCents?: number };
export type Term = { Text: string; Stems: string[]; Guesses?: string[] };

const Ignored = new Set(
	`a an the is are am be was were been do does did have has had having i you he she it we they me my your our their his her its us them this that these those there here what whats which who whos whom where when why how can could would should will shall may might must
	of in on at to for from by with without about as or and but if any some someone anyone somebody anybody something anything everyone people person neighbor neighbors neighbour neighbours know knows need needs want wants look looking find get got please near nearby around local area town neighborhood neighbourhood happening going place places thing things new more much many so just now then than out up down off over under again also really very not no yes one ok hi hello thanks thank tell show list give me let lets
	mi ti mu jej nam vam im mna teba sebe seba je su som si sme ste bol bola bolo boli byt budem bude budeme budu ma mam mas mate maju mame sa by aby ze ale alebo aj ani do od na po pod pri pre nad za zo so ku v z s k u o a i ja ty on ona ono my vy oni moj moja moje vas vasa nas nasa ich jeho jej ten ta to tieto tento tato toto tam tu kde kedy kto koho komu co coho ako aky aka ake ktory ktora ktore ktori preco kolko niekto niekoho nejaky nejaka nejake nejakeho niekde nieco prosim dakujem potrebujem potrebuje chcem chcel chcela by hladam hladame vie viete vies najst najdem okoli okolie blizko blizkosti tuto uz len este viac dobry den ahoj sused susedia susedov susedka deje robi da
	nebude nebudu nepojde nejde nie je nebola nebolo neni pojde ide idu isiel cez pocas maju mali malo mala treba mozem moze mozete`.split(/\s+/),
);

const IntentWords: [Intent, RegExp][] = [
	["events", /^(events?|happenings?|activit(y|ies)|podujati\w*|akci[eai]|udalost\w*)$/],
	["borrow", /^(borrow\w*|lend\w*|loan\w*|rent|pozic\w*|zapozic\w*|vypozic\w*)$/],
	["recommend", /^(recommend\w*|recomend\w*|suggest\w*|best|good|great|trusted|reliable|odporuc\w*|najleps\w*|dobr(eho|ej|a|u|e)|spolahliv\w*|overen\w*)$/],
	["free", /^(free|giveaway|zadarmo|zdarma|daru\w*)$/],
	["buy", /^(buy|buying|sale|sell|selling|cheap|kupit|kupim|kupa|predaj\w*|predam|lacn\w*)$/],
	["help", /^(help|helping|volunteer\w*|pomoc\w*|pomoze|pomoct|dobrovoln\w*)$/],
	["lost", /^(lost|missing|found|strat\w*|nasiel|nasla|najden\w*|naslo)$/],
	["issue", /^(broken|fault|pothole|pokazen\w*|nefunguje|vytlk\w*|porucha)$/],
];

const Phrases: [RegExp, When | null, Intent | null][] = [
	[/\b(this|the|next)? ?weekend\b|\b(tento |cez |na |v )?vikend\w*\b/g, "weekend", null],
	[/\btomorrow\b|\bzajtra\b/g, "tomorrow", null],
	[/\b(today|tonight|this evening)\b|\b(dnes|dneska|vecer)\b/g, "today", null],
	[/\b(this|next) week\b|\b(tento|buduci) tyzden\b|\btento tyzden\b/g, "week", null],
	[/\b(last|past) week\b|\bminuly tyzden\b/g, "past_week", null],
	[/\bwhat('?s| is)? (on|happening|going on)\b|\bco sa (deje|bude diat|kona)\b|\bthings to do\b/g, null, "events"],
	[/\bfor sale\b|\bna predaj\b/g, null, "buy"],
	[/\bgive away\b|\bgiving away\b/g, null, "free"],
];

const Concepts = `drill,vrtack | ladder,rebrik | plumber,plumbing,instalater,vodoinstalater | electrician,elektrikar | hairdresser,kadernic,kadernik | doctor,lekar,doktor | dentist,zubar | vet,veterinar
	| babysitter,babysitting,nanny,childcare,opatrovatel,opatrovan,strazen | kids,kid,children,child,toddler,deti,detsk,dieta | handyman,majster | bike,bicycle,bicyk,kolo | dog,pes,psa,psy,psik | cat,macka,kocur | key,kluc | garden,zahrad
	| playground,ihrisk | school,skol | kindergarten,skolk | elevator,lift,vytah | parking,parkovani | rubbish,trash,garbage,waste,recycling,bin,bins,odpad,smeti,vyvoz,vyvaza,zvoz,trieden,triedi,separovan,separac,recykl,kontajner,popolnic | cleaning,cleaner,upratova | painter,maliar | mover,moving,stahova | chair,stolick | table,stol
	| sofa,couch,pohovk,gauc | washing machine,prack | fridge,chladnick | stroller,pram,kocik | coffee,cafe,kava,kaviar | restaurant,restaurac | bakery,pekar | pharmacy,lekarn | tutor,tutoring,doucova | math,matematik | running,runner,beh,behan
	| yoga,joga | meeting,schodz | cleanup,brigad | market,trh | water,voda | hot,warm,tepl | outage,shutdown,odstavk,vypad | electricity,elektrin,prud | gas,plyn | heating,radiator,kureni | internet,wifi | tool,narad | lamp,lampa,osvetleni
	| tree,strom | book,knih | toy,hrack | clothes,clothing,oblecen | furniture,nabyt`
	.split("|").map((Group) => Group.trim().split(",").map((Word) => Word.trim()));

const Endings = "(?:a|e|i|o|u|y|ou|om|am|em|im|ym|mi|ami|ach|och|ich|ych|ej|ov|ovi|ovia|eho|emu|ia|ie|iu|es|s)?";

export function StemOf(Word: string) {
	if (Word.length < 4 || /\d/.test(Word)) return Word;
	const Trimmed = Word.length >= 7 ? Word.replace(/(ing|ers|ies|ami|ymi|imi|och|ach|ych|ich|eho|emu|ovi|iek|iam|ku|ka|ky|ke|ou|om|ej|ov|es|ed|er)$/, "") : Word.length >= 5 ? Word.replace(/(ami|ach|och|ich|ych|ou|om|am|ej|ov|mi|s)$/, "") : Word.replace(/s$/, "");
	const Bare = Trimmed.length >= 4 ? Trimmed.replace(/[aeiouy]$/, "") : Trimmed;
	return Bare.length >= 3 && !Ignored.has(Bare) ? Bare : Word;
}

function RelatedOf(Word: string) {
	const Stem = StemOf(Word);
	return Concepts.find((Group) => Group.some((Entry) => Entry === Word || StemOf(Entry) === Stem || (Entry.length >= 4 && Word.startsWith(Entry))));
}

const StemsOf = (Entries: string[]) => Entries.map((Entry) => (Entry.length > 5 || /[aeiouy]$/.test(Entry) ? StemOf(Entry) : Entry));

export function TypingDistance(First: string, Second: string) {
	const Rows = Array.from({ length: First.length + 1 }, (_Unused, Row) => Array.from({ length: Second.length + 1 }, (_Blank, Column) => (Row === 0 ? Column : Column === 0 ? Row : 0)));
	for (let Row = 1; Row <= First.length; Row++) {
		for (let Column = 1; Column <= Second.length; Column++) {
			const IsSame = First[Row - 1] === Second[Column - 1];
			Rows[Row]![Column] = Math.min(Rows[Row - 1]![Column]! + 1, Rows[Row]![Column - 1]! + 1, Rows[Row - 1]![Column - 1]! + (IsSame ? 0 : 1));
			if (Row > 1 && Column > 1 && First[Row - 1] === Second[Column - 2] && First[Row - 2] === Second[Column - 1]) Rows[Row]![Column] = Math.min(Rows[Row]![Column]!, Rows[Row - 2]![Column - 2]! + 1);
		}
	}
	return Rows[First.length]![Second.length]!;
}

function GuessesFor(Word: string) {
	if (Word.length < 5) return undefined;
	const Allowed = Word.length >= 7 ? 2 : 1;
	const Near = Concepts.map((Group) => ({ Group, Distance: Math.min(...Group.filter((Entry) => Entry.length >= 5 && Entry[0] === Word[0]).map((Entry) => Math.min(TypingDistance(Word, Entry), TypingDistance(StemOf(Word), StemOf(Entry))))) }))
		.filter((Item) => Item.Distance <= Allowed).sort((First, Second) => First.Distance - Second.Distance)[0];
	return Near && [...new Set(StemsOf(Near.Group))];
}

const PriceLimit = /(?<![\p{L}\p{N}])(?:under|below|up to|less than|cheaper than|no more than|max(?:imum|imalne)?|at most|do|pod|najviac|menej ako|lacnejsie ako)\s*(?:€|eur\s)?\s*(\d{1,6}(?:[.,]\d{1,2})?)(?!\d|[.,:]\d)(?:\s*(?:€|(?:eur|euro|euros|eura|eur[ao]v)(?![\p{L}\p{N}]))|(?!\s*(?:%|min|hod|hour|day|dni|dna|week|tyz|month|mesia|year|rok|people|person|ludi|osob|percent|(?:km|cm|mm|m2?|kg|g|l|am|pm|h)(?![\p{L}\p{N}]))))/u;

export function ParseQuery(Raw: string): Parsed {
	let Text = ` ${Fold(Raw).slice(0, 200)} `;
	let Moment: When | null = null;
	const Intents = new Set<Intent>();
	for (const [Pattern, When, Intent] of Phrases) {
		Text = Text.replace(Pattern, () => {
			Moment ??= When;
			if (Intent) Intents.add(Intent);
			return " ";
		});
	}
	const Price = PriceLimit.exec(Text);
	if (Price) Text = Text.replace(Price[0], " ");
	const Terms: Term[] = [];
	for (const Match of Text.match(/[\p{L}\p{N}]+(?:['’-][\p{L}\p{N}]+)*/gu) ?? []) {
		const Word = Match.replace(/['’]s$/, "").replace(/['’]/g, "");
		const Meaning = IntentWords.find(([, Pattern]) => Pattern.test(Word));
		if (Meaning) Intents.add(Meaning[0]);
		if (Meaning || Ignored.has(Word) || (Word.length < 2 && !/\d/.test(Word))) continue;
		if (Terms.some((Term) => Term.Text === Word) || Terms.length >= 6) continue;
		const Related = RelatedOf(Word);
		Terms.push({ Text: Word, Stems: [...new Set([Word, StemOf(Word), ...StemsOf(Related ?? [])])], ...(Related ? {} : { Guesses: GuessesFor(Word) }) });
	}
	return { Terms, Intents: [...Intents], When: Moment, ...(Price ? { MaxCents: Math.round(Number(Price[1]!.replace(",", ".")) * 100) } : {}) };
}

export function TypesFor(Parsed: Parsed): SearchType[] {
	const All: SearchType[] = ["posts", "events", "listings", "help", "businesses", "communities", "people", "pages"];
	if (Parsed.MaxCents !== undefined) return ["listings"];
	const IsAboutDates = Parsed.When !== null && !Parsed.When.startsWith("past");
	if (Parsed.Terms.length === 0) {
		if (Parsed.Intents.includes("events") || IsAboutDates) return ["events"];
		const Kinds: Partial<Record<Intent, SearchType[]>> = { borrow: ["listings", "help"], free: ["listings"], buy: ["listings"], recommend: ["businesses", "posts"], help: ["help"], lost: ["posts"], issue: ["posts"] };
		return [...new Set(Parsed.Intents.flatMap((Intent) => Kinds[Intent] ?? []))];
	}
	const First: SearchType[] = [
		...(Parsed.Intents.includes("events") || IsAboutDates ? (["events"] as const) : []),
		...(Parsed.Intents.some((Intent) => ["borrow", "free", "buy"].includes(Intent)) ? (["listings"] as const) : []),
		...(Parsed.Intents.includes("recommend") ? (["businesses", "posts"] as const) : []),
		...(Parsed.Intents.includes("help") ? (["help"] as const) : []),
	];
	return [...new Set([...First, ...All])];
}

export function RangeOf(Moment: When, Now = new Date()): { From: Date; Until: Date } {
	const Day = (Offset: number) => {
		const Local = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Bratislava" }).format(new Date(Now.getTime() + Offset * 86_400_000));
		const Guess = new Date(`${Local}T00:00:00Z`);
		const Shown = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Bratislava", hour: "2-digit", hourCycle: "h23" }).format(Guess);
		return new Date(Guess.getTime() - Number(Shown) * 3_600_000);
	};
	if (Moment === "past_week") return { From: new Date(Now.getTime() - 7 * 86_400_000), Until: Now };
	if (Moment === "past_month") return { From: new Date(Now.getTime() - 30 * 86_400_000), Until: Now };
	if (Moment === "today") return { From: Day(0), Until: Day(1) };
	if (Moment === "tomorrow") return { From: Day(1), Until: Day(2) };
	if (Moment === "week") return { From: Now, Until: Day(7) };
	const Weekday = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(new Intl.DateTimeFormat("en-US", { timeZone: "Europe/Bratislava", weekday: "short" }).format(Now));
	return Weekday === 0 ? { From: Day(0), Until: Day(1) } : { From: Day(6 - Weekday), Until: Day(8 - Weekday) };
}

function Alternatives(Term: Pick<Term, "Text" | "Stems">, End: string) {
	return Term.Stems.map((Stem) => {
		const Plain = Stem.replace(/[^\p{L}\p{N} -]/gu, "");
		return Stem === Term.Text || Stem.length >= 4 ? Plain : `${Plain}${Endings}${End}`;
	}).join("|");
}

export function PatternOf(Terms: Pick<Term, "Text" | "Stems">[]) {
	return Terms.map((Term) => `\\m(?:${Alternatives(Term, "\\M")})`);
}

export function WordPattern(Term: Pick<Term, "Text" | "Stems">) {
	return new RegExp(`(?<![\\p{L}\\p{N}])(?:${Alternatives(Term, "(?![\\p{L}\\p{N}])")})[\\p{L}\\p{N}]*`, "u");
}

export function MarkMatches(Text: string, Words: string[]) {
	const Plain = Fold(Text);
	const Spans: [number, number][] = [];
	for (const Word of Words) {
		for (const Match of Plain.matchAll(new RegExp(`(?<![\\p{L}\\p{N}])${Fold(Word).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}[\\p{L}\\p{N}]*`, "gu"))) Spans.push([Match.index, Match.index + Match[0].length]);
	}
	Spans.sort((First, Second) => First[0] - Second[0]);
	const Pieces: { Text: string; IsMatch: boolean }[] = [];
	let From = 0;
	for (const [Start, End] of Spans) {
		if (Start < From) continue;
		if (Start > From) Pieces.push({ Text: Text.slice(From, Start), IsMatch: false });
		Pieces.push({ Text: Text.slice(Start, End), IsMatch: true });
		From = End;
	}
	if (From < Text.length) Pieces.push({ Text: Text.slice(From), IsMatch: false });
	return Pieces;
}
