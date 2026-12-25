const English = /\b(official|officially|government|council|mayor|municipal|municipality|ministry|police|sheriff|embassy|public ?authority|fire ?(department|brigade|service)|(town|city|tax|post|district|county|municipal|local) ?(office|hall|authority))\b/;
const Slovak = /\b(oficialn\w*|uradn\w*|urad(u|e|om|y|ov)?|(obec|mesto) [a-z]{3,}|magistrat\w*|radnic\w*|samosprav\w*|primator\w*|starost(a|u|ka|ovia|om)|polic[eia]\w*|ministerstv\w*|vlad(a|y|ny)|hasic\w*|hasicsk\w*|statn(a|y|e|ej|eho)|mestska cast|mestsk\w* (polici|podnik|sprav)\w*|zachrann\w* (sluzb|zbor)\w*|velvyslanectv\w*|inspekci\w*)\b/;

export function SoundsOfficial(Text: string) {
	const Plain = Text.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase();
	const HasForeignLetters = /[^\p{Script=Latin}\P{L}]/u.test(Plain);
	const Words = Plain.replace(/[^a-z]+/g, " ");
	const Joined = Words.replace(/\b([a-z]) (?=[a-z]\b)/g, "$1");
	return HasForeignLetters || [Words, Joined].some((Version) => English.test(Version) || Slovak.test(Version));
}

const Lookalikes: Record<string, string> = { а: "a", е: "e", о: "o", р: "p", с: "c", у: "y", х: "x", і: "i", ї: "i", ј: "j", ѕ: "s", к: "k", м: "m", т: "t", н: "h", в: "b", α: "a", ε: "e", ο: "o", ρ: "p", ι: "i", κ: "k", ν: "v", τ: "t", "0": "o", "1": "i", "3": "e", "4": "a", "5": "s", "@": "a", $: "s", "!": "i", "|": "i" };
const Notices = "(notices?|announcements?|statements?|messages?|warnings?|alerts?|information|info|orders?|decrees?|communications?)";
const Offices = "(town|city|municipal|mayor s?|tax|district|county|local|post|government) ?(office|hall|council|authority|authorities)|municipality|police|fire (department|brigade|service)|ministry|government|council|mayor";
const EnglishClaim = new RegExp(`(?<!not (an? )?)\\bofficial ${Notices}\\b|\\b${Notices} (from|by|of) (the |your )?(${Offices})\\b|\\bon behalf of (the |your )?(${Offices})\\b|\\bby order of (the )?(${Offices})\\b|^official( |$)(?!(opening|start|name|website|site|result|trailer|shop|store|holiday|language)s?\\b)`);
const Oznamy = "(oznam|oznamy|oznamenie|oznamenia|sprava|spravy|upozornenie|upozornenia|vyzva|vyzvy|vyhlaska|vyhlasenie|stanovisko|informacia|informacie|info|nariadenie|vystraha|hlasenie)";
const Urady = "(obecny|mestsky|miestny|okresny|danovy|krajsky|stavebny|colny)( urad)|obecneho uradu|mestskeho uradu|miestneho uradu|okresneho uradu|magistrat\\w*|mestska policia|obecna policia|mestskej policie|obecnej policie|policia|policie|policajn\\w+ (zbor|zboru)|hasici|hasicsky zbor|hasicskeho zboru|ministerstvo|ministerstva|samosprava|samospravy|primator\\w*|starost(a|u|ka|ky)|obce|mesta|uradu";
const SlovakClaim = new RegExp(`(?<!nie je (to )?)\\b(uradn|oficialn)(y|e|a|ych) ${Oznamy}\\b|\\b${Oznamy} (od )?(${Urady})\\b|\\bv mene (${Urady})\\b|\\b(${Urady}|obec( \\w+)?|mesto( \\w+)?) (oznamuje|upozornuje|vyzyva|nariaduje|informuje|vyhlasuje)\\b|^(uradne|oficialne)( |$)`);

export function ClaimsOfficial(...Texts: string[]) {
	return Texts.some((Text) => {
		const Unquoted = Text.replace(/^\s*>.*$/gm, " ").replace(/„[^“”"]{0,1000}[“”"]|“[^”"]{0,1000}[”"]|«[^»]{0,1000}»|"[^"]{0,1000}"/g, " ");
		const Own = Unquoted.replace(/\P{L}/gu, "").length < 8 ? Text : Unquoted;
		const Plain = Own.normalize("NFKD").replace(/[\p{M}\p{Cf}]/gu, "").toLowerCase().replace(/\S*\p{L}\S*/gu, (Word) => [...Word.replace(/[!|]+$/, "")].map((Letter) => Lookalikes[Letter] ?? Letter).join(""));
		return Plain.split(/[\n.!?]+(?=\s|$)/).some((Sentence) => {
			const Words = Sentence.replace(/[^a-z]+/g, " ").trim();
			const Joined = Sentence.replace(/[^a-z ]+/g, " ").replace(/ {2,}/g, "  ").trim().replace(/\b[a-z]( [a-z]\b)+/g, (Run) => Run.replaceAll(" ", "")).replace(/ +/g, " ");
			return [Words, Joined].some((Version) => EnglishClaim.test(Version) || SlovakClaim.test(Version));
		});
	});
}
