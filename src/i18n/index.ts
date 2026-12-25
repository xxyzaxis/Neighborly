import { Slovak } from "./sk";

export type Language = "en" | "sk";
export type Params = Record<string, string | number>;
export type Translate = ((Key: string, Values?: Params) => string) & {
	Count: (Amount: number, One: string, Other: string, Values?: Params) => string;
	Language: Language;
};

function Fill(Template: string, Values?: Params) {
	return Values ? Template.replace(/\{(\w+)\}/g, (Whole, Name: string) => (Name in Values ? String(Values[Name]) : Whole)) : Template;
}

export function MakeT(Language: Language, Dictionary: Record<string, string> = Language === "sk" ? Slovak : {}): Translate {
	const T = (Key: string, Values?: Params) => Fill(Dictionary[Key] ?? Key, Values);
	return Object.assign(T, {
		Language,
		Count: (Amount: number, One: string, Other: string, Values?: Params) => {
			const All = { n: Amount.toLocaleString(Language === "sk" ? "sk-SK" : "en-US"), ...Values };
			const Forms = Dictionary[Other]?.split("|");
			if (!Forms) return Fill(Amount === 1 ? One : Other, All);
			return Fill(Forms[Amount === 1 ? 0 : Amount >= 2 && Amount <= 4 ? 1 : 2] ?? Forms[0]!, All);
		},
	});
}
