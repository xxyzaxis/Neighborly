const English = /\b(official|officially|government|council|mayor|municipal|municipality|ministry|police|sheriff|embassy|public ?authority|fire ?(department|brigade|service)|(town|city|tax|post|district|county|municipal|local) ?(office|hall|authority))\b/;
const Slovak = /\b(oficialn\w*|uradn\w*|urad(u|e|om|y|ov)?|(obec|mesto) [a-z]{3,}|magistrat\w*|radnic\w*|samosprav\w*|primator\w*|starost(a|u|ka|ovia|om)|polic[eia]\w*|ministerstv\w*|vlad(a|y|ny)|hasic\w*|hasicsk\w*|statn(a|y|e|ej|eho)|mestska cast|mestsk\w* (polici|podnik|sprav)\w*|zachrann\w* (sluzb|zbor)\w*|velvyslanectv\w*|inspekci\w*)\b/;

export function SoundsOfficial(Text: string) {
	const Plain = Text.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase();
	const HasForeignLetters = /[^\p{Script=Latin}\P{L}]/u.test(Plain);
	const Words = Plain.replace(/[^a-z]+/g, " ");
	const Joined = Words.replace(/\b([a-z]) (?=[a-z]\b)/g, "$1");
	return HasForeignLetters || [Words, Joined].some((Version) => English.test(Version) || Slovak.test(Version));
}
