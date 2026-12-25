import { mkdir, readFile, writeFile } from "node:fs/promises";

import { chromium } from "@playwright/test";
import sharp from "sharp";

const Base = process.env.APP_URL ?? "http://localhost:3000";
const Languages = ["en", "sk"].filter((Name) => process.argv.includes(Name));
const Only = process.argv.slice(2).filter((Name) => !Languages.includes(Name));
const Slovak = JSON.parse(await readFile("scripts/data/preview-sk.json", "utf8"));
const Sizes = JSON.parse(await readFile("src/features/site/shots.json", "utf8").catch(() => "{}"));
const Pages = [
	{ Name: "home", Who: "martin", Path: "/home", Wide: { Full: 860 } },
	{ Name: "phone", Who: "martin", Path: "/home", Narrow: { Full: 760 } },
	{ Name: "notice", Who: "martin", List: "/home", Link: "No hot water on Tuesday", Wide: { From: "main article", Above: 48 }, Narrow: { From: "main article", Above: 44 } },
	{ Name: "urgent", Who: "martin", List: "/home", Link: "Water main repair", Wide: { From: "main article", Above: 48, Height: 490 }, Narrow: { From: "main article", Above: 44, Height: 520 } },
	{ Name: "answers", Who: "martin", IsSame: true, List: "/help", Link: "Two people to carry a sofa", Wide: { From: "main h2", Above: 24, Height: 316 }, Narrow: { From: "main h2", Above: 24, Height: 400 } },
	{ Name: "reads", Who: "lucia", Path: "/c/lipova-12/manage/announcements", Wide: { From: "main h1", Above: 28, Height: 560 }, Narrow: { From: "main h1", Above: 28, Height: 620 } },
	{ Name: "help", Who: "martin", List: "/help", Link: "Two people to carry a sofa", Wide: { From: "main h1", Above: 92 }, Narrow: { From: "main h1", Above: 92 } },
	{ Name: "lost", Who: "martin", List: "/lost", Link: "Our dog ran off during the fireworks", Wide: { From: "main article", Above: 16 }, Narrow: { From: "main article p", Above: 10 } },
	{ Name: "market", Who: "martin", Path: "/market", Wide: { From: "main article", Above: 12 }, Narrow: { From: "main article", Above: 12, Height: 560 } },
	{ Name: "event", Who: "martin", List: "/events", Link: "Tuesday easy 5 km", Wide: { From: "main h1", Above: 48 }, Narrow: { From: "main h1", Above: 48 } },
	{ Name: "join", Who: null, Path: "/join/LIPOVA12", Wide: { From: "main h1", Above: 48 }, Narrow: { From: "main h1", Above: 48 } },
	{ Name: "manage", Who: "lucia", Path: "/c/lipova-12/manage", Wide: { Full: 860 }, Narrow: { From: "main h1", Above: 24, Height: 620 } },
	{ Name: "business", Who: "martin", Path: "/directory/pekaren-u-zrnka", Wide: { Full: 860 }, Narrow: { From: "main h1", Above: 24, Height: 620 } },
];

await mkdir("public/preview", { recursive: true });
const Browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
const Untranslated = new Set();
const Found = new Map();
for (const Page of Pages.filter((Item) => Only.length === 0 || Only.includes(Item.Name))) {
	for (const Language of Languages.length > 0 ? Languages : ["en", "sk"]) {
		for (const Shape of ["Wide", "Narrow"].filter((Name) => Page[Name])) {
			for (const Theme of ["light", "dark"]) {
				for (let Attempt = 1; !(await Capture(Page, Shape, Language, Theme).catch((Caught) => (Attempt < 3 ? console.log(`${Page.Name} ${Language} ${Shape} ${Theme}: ${Caught.message.split("\n")[0]}, trying again`) : Promise.reject(Caught)))); Attempt++);
			}
		}
	}
}
await Browser.close();
if (Untranslated.size > 0) {
	console.log(`English text left in the Slovak pictures. Add it to scripts/data/preview-sk.json:\n${JSON.stringify([...Untranslated], null, "\t")}`);
	process.exitCode = 1;
}

async function Capture(Shot, Shape, Language, Theme) {
	const View = Shot[Shape];
	const Width = Shape === "Narrow" ? 390 : View.Full ? 1360 : 824;
	const Context = await Browser.newContext({ viewport: { width: Width, height: View.Full ?? 1200 }, deviceScaleFactor: 2, colorScheme: Theme, locale: Language === "sk" ? "sk-SK" : "en-US", timezoneId: "Europe/Bratislava", reducedMotion: "reduce" });
	await Context.addCookies([{ name: "language", value: Language, url: Base }]);
	const Person = Shot.Who && (Language === "sk" && !Shot.IsSame ? "jozef" : Shot.Who);
	if (Person) {
		const Answer = await Context.request.post(`${Base}/api/auth/sign-in/email`, { data: { email: `${Person}@demo.neighborly.test`, password: "neighborly-demo" }, headers: { origin: Base } });
		if (!Answer.ok()) throw new Error(`Could not sign in as ${Person}. Load the demo data first.`);
	}
	const Page = await Context.newPage();
	await Page.goto(Base + (Shot.Path ?? Shot.List), { waitUntil: "load", timeout: 90_000 });
	if (Shot.Link && !Found.has(Shot.Name)) {
		const Href = await Page.locator("main a", { hasText: Shot.Link }).first().getAttribute("href", { timeout: 30_000 }).catch(() => null);
		const Target = Href ?? (await Page.locator("main li, main article", { hasText: Shot.Link }).last().locator("a[href*='/p/'], a[href*='/help/'], a[href*='/events/'], a[href*='/lost/']").first().getAttribute("href"));
		Found.set(Shot.Name, Target);
	}
	if (Shot.Link) await Page.goto(Base + Found.get(Shot.Name), { waitUntil: "load", timeout: 90_000 });
	await Page.waitForTimeout(2500);
	await Page.addStyleTag({ content: "nextjs-portal{display:none!important} html{scrollbar-width:none;scrollbar-gutter:auto!important}" });
	if (Language === "sk") {
		await Page.evaluate((Known) => {
			for (const Item of document.querySelectorAll("main p")) if (Item.textContent.startsWith("Napísané po anglicky")) Item.remove();
			const Keys = Object.keys(Known).sort((First, Second) => Second.length - First.length);
			const Walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, (Node) => (Node.parentElement.closest("script, style") ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT));
			while (Walker.nextNode()) {
				const Before = Walker.currentNode.data;
				const Start = Before.trim().replace(/\s*…$/, "");
				const Cut = Start.length > 60 && Keys.find((Key) => Key !== Start && Key.replace(/\s+/g, " ").startsWith(Start.replace(/\s+/g, " ")));
				const After = Cut ? `${Known[Cut].slice(0, Start.length).replace(/\s+\S*$/, "")}…` : Keys.reduce((Text, Key) => Text.replaceAll(Key, () => Known[Key]), Before);
				if (After !== Before) Walker.currentNode.data = After;
			}
		}, Slovak);
	}
	let Clip = { x: 0, y: 0, width: Width, height: View.Full };
	if (!View.Full) {
		Clip = await Page.evaluate(({ From, Above, Height, Width }) => {
			for (const Element of document.querySelectorAll("body *")) if (["fixed", "sticky"].includes(getComputedStyle(Element).position)) Element.style.visibility = Element.closest("aside") ? "" : "hidden";
			const Top = Math.max(0, document.querySelector(From).getBoundingClientRect().top - Above);
			const Rows = [];
			const Walker = document.createTreeWalker(document.querySelector("main"), NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
			while (Walker.nextNode()) {
				const Node = Walker.currentNode;
				if (Node.nodeType === 1 && !Node.matches("button, input, textarea, a[class*=rounded-md], svg, img")) continue;
				if (Node.nodeType === 3 && !Node.data.trim()) continue;
				const Range = document.createRange();
				Range.selectNodeContents(Node);
				for (const Box of Node.nodeType === 3 ? Range.getClientRects() : Node.matches("img") ? [] : [Node.getBoundingClientRect()]) if (Box.width > 1 && Box.height > 1) Rows.push([Box.top - 8, Box.bottom + 8]);
			}
			let Bottom = Top + Height;
			for (let Changed = true; Changed; ) {
				Changed = false;
				for (const [Start, End] of Rows) if (Start < Bottom && End > Bottom && Start > Top + 120) [Bottom, Changed] = [Start, true];
			}
			return { x: 0, y: Top, width: Width, height: Math.round(Bottom - Top) };
		}, { From: View.From, Above: View.Above, Height: View.Height ?? (Shape === "Narrow" ? 440 : 368), Width });
	}
	if (Language === "sk") {
		const Missing = await Page.evaluate(({ Top, Bottom }) => {
			const Rest = [];
			const Walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
			while (Walker.nextNode()) {
				const Range = document.createRange();
				Range.selectNodeContents(Walker.currentNode);
				const IsShown = Walker.currentNode.parentElement.checkVisibility({ visibilityProperty: true }) && [...Range.getClientRects()].some((Box) => Box.width > 1 && Box.bottom > Top && Box.top < Bottom);
				if (IsShown && /(?<!\p{L})(the|is|are|and|of|for|with|you|we|at|from|this|that|not|have|about|evening|morning)(?!\p{L})/iu.test(Walker.currentNode.data)) Rest.push(Walker.currentNode.data.trim());
			}
			return Rest;
		}, { Top: Clip.y, Bottom: Clip.y + Clip.height });
		for (const Text of Missing) Untranslated.add(Text);
	}
	const Key = `${Shot.Name}-${Shape.toLowerCase()}-${Language}`;
	const Image = await Page.screenshot({ clip: Clip, caret: "initial" });
	await sharp(Image).resize({ width: Width === 390 ? 780 : Width === 824 ? 1520 : 2000 }).webp({ quality: 80 }).toFile(`public/preview/${Key}-${Theme}.webp`);
	await sharp(Image).resize({ width: Width === 390 ? 400 : 1000 }).webp({ quality: 80 }).toFile(`public/preview/${Key}-${Theme}-small.webp`);
	if (Theme === "light") {
		Sizes[Key] = [Math.round(Clip.width), Math.round(Clip.height)];
		await writeFile("src/features/site/shots.json", `${JSON.stringify(Sizes, null, "\t")}\n`);
	}
	else if (Math.abs((Sizes[Key]?.[1] ?? 0) - Clip.height) > 2) console.log(`${Key}: the dark picture is ${Clip.height} high, the light one ${Sizes[Key]?.[1]}`);
	console.log(Key, Theme, Clip.height);
	await Context.close();
	return true;
}
