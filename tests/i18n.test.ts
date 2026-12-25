import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { MakeT } from "@/i18n";
import { Slovak } from "@/i18n/sk";
import * as Catalog from "@/lib/catalog";

function Walk(Folder: string): string[] {
	return readdirSync(Folder, { withFileTypes: true }).flatMap((Entry) => (Entry.isDirectory() ? Walk(path.join(Folder, Entry.name)) : /\.tsx?$/.test(Entry.name) ? [path.join(Folder, Entry.name)] : []));
}

const Unescape = (Text: string) => Text.replace(/\\(["'\\])/g, "$1").replace(/\\n/g, "\n");

describe("Slovak dictionary", () => {
	it("covers every literal string passed to T, AppError, and form schemas", () => {
		const Missing = new Set<string>();
		for (const File of Walk("src").filter((Name) => !Name.includes("i18n"))) {
			const Source = readFileSync(File, "utf8");
			for (const Match of Source.matchAll(/\b(?:T|new AppError)\(\s*"((?:[^"\\]|\\.)+)"/g)) if (!Slovak[Unescape(Match[1]!)]) Missing.add(`${File}: ${Match[1]}`);
			for (const Match of Source.matchAll(/T\.Count\([^,]+(?:\([^)]*\))?,\s*"(?:[^"\\]|\\.)+",\s*"((?:[^"\\]|\\.)+)"/g)) if (Slovak[Unescape(Match[1]!)]?.split("|").length !== 3) Missing.add(`${File}: plural ${Match[1]}`);
			for (const Match of Source.matchAll(/\b(?:Template|Subject|Intro|Outro|Heading|Action): "((?:[^"\\]|\\.)+)"/g)) if (/[ A-Z]/.test(Match[1]!) && !Slovak[Unescape(Match[1]!)]) Missing.add(`${File}: ${Match[1]}`);
		}
		for (const Group of Object.values(Catalog)) for (const Label of Object.values(Group)) if (typeof Label === "string" && !Slovak[Label]) Missing.add(`catalog: ${Label}`);
		expect([...Missing]).toEqual([]);
	});

	it("translates one English string one way, whichever file it is in", async () => {
		const Known = new Map<string, string>();
		const Conflicts: string[] = [];
		for (const File of Walk("src/i18n/sk").filter((Name) => !Name.endsWith("index.ts"))) {
			for (const Dictionary of Object.values((await import(path.resolve(File))) as Record<string, Record<string, string>>)) {
				for (const [Key, Value] of Object.entries(Dictionary)) {
					if ((Known.get(Key) ?? Value) !== Value) Conflicts.push(`${Key}: ${Known.get(Key)} / ${Value}`);
					Known.set(Key, Value);
				}
			}
		}
		expect(Conflicts).toEqual([]);
	});

	it("keeps placeholders intact", () => {
		for (const [Key, Value] of Object.entries(Slovak)) for (const Name of Key.match(/\{\w+\}/g) ?? []) expect(Value, Key).toContain(Name);
	});

	it("picks the right Slovak plural", () => {
		const T = MakeT("sk", { "{n} replies": "{n} odpoveď|{n} odpovede|{n} odpovedí" });
		expect([1, 3, 5, 0].map((Amount) => T.Count(Amount, "{n} reply", "{n} replies"))).toEqual(["1 odpoveď", "3 odpovede", "5 odpovedí", "0 odpovedí"]);
	});
});
