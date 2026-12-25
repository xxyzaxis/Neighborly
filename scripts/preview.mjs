import { mkdir } from "node:fs/promises";

import { chromium } from "@playwright/test";
import sharp from "sharp";

const Base = process.env.APP_URL ?? "http://localhost:3000";
const Only = process.argv.slice(2);
const Wide = { width: 1360, height: 860 };
const Narrow = { width: 824, height: 1000 };
const Shots = [
	{ Name: "home", Who: "martin", Path: "/home", Size: Wide },
	{ Name: "phone", Who: "martin", Path: "/home", Size: { width: 390, height: 760 } },
	{ Name: "notice", Who: "martin", List: "/home", Link: "No hot water on Tuesday", Size: Narrow, From: "main article, main h1" },
	{ Name: "help", Who: "martin", List: "/help", Link: "Two people to carry a sofa", Size: Narrow, From: "main h1", Above: 92 },
	{ Name: "market", Who: "martin", Path: "/market", Size: Narrow, From: "main article", Above: 12 },
	{ Name: "event", Who: "martin", List: "/events", Link: "Tuesday easy 5 km", Size: Narrow, From: "main h1" },
	{ Name: "join", Who: null, Path: "/join/LIPOVA12", Size: Narrow, From: "main h1" },
	{ Name: "manage", Who: "lucia", Path: "/c/lipova-12/manage", Size: Wide },
	{ Name: "business", Who: "martin", Path: "/directory/pekaren-u-zrnka", Size: Wide },
];

await mkdir("public/preview", { recursive: true });
const Browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
for (const Shot of Shots.filter((Item) => Only.length === 0 || Only.includes(Item.Name))) {
	for (const Theme of ["light", "dark"]) {
		for (let Attempt = 1; !(await Capture(Shot, Theme).catch((Caught) => (Attempt < 3 ? console.log(`${Shot.Name} ${Theme}: ${Caught.message.split("\n")[0]}, trying again`) : Promise.reject(Caught)))); Attempt++);
	}
}
await Browser.close();

async function Capture(Shot, Theme) {
	const Context = await Browser.newContext({ viewport: Shot.Size, deviceScaleFactor: 2, colorScheme: Theme, locale: "en-US", timezoneId: "Europe/Bratislava", reducedMotion: "reduce" });
	if (Shot.Who) {
		const Answer = await Context.request.post(`${Base}/api/auth/sign-in/email`, { data: { email: `${Shot.Who}@demo.neighborly.test`, password: "neighborly-demo" }, headers: { origin: Base } });
		if (!Answer.ok()) throw new Error(`Could not sign in as ${Shot.Who}. Load the demo data first.`);
	}
	const Page = await Context.newPage();
	await Page.goto(Base + (Shot.Path ?? Shot.List), { waitUntil: "load", timeout: 90_000 });
	if (Shot.Link) {
		const Href = await Page.locator("main a", { hasText: Shot.Link }).first().getAttribute("href", { timeout: 30_000 }).catch(() => null);
		const Target = Href ?? (await Page.locator("main li, main article", { hasText: Shot.Link }).last().locator("a[href*='/p/'], a[href*='/help/'], a[href*='/events/']").first().getAttribute("href"));
		await Page.goto(Base + Target, { waitUntil: "load", timeout: 90_000 });
	}
	await Page.waitForTimeout(2500);
	await Page.addStyleTag({ content: "nextjs-portal{display:none!important} html{scrollbar-width:none;scrollbar-gutter:auto!important}" });
	let Clip;
	if (Shot.From) {
		const Box = await Page.locator(Shot.From).first().boundingBox();
		Clip = { x: 0, y: Math.max(0, Box.y - (Shot.Above ?? 48)), width: 824, height: 368 };
	}
	const Image = await Page.screenshot({ clip: Clip, caret: "initial" });
	await sharp(Image).resize({ width: Shot.Name === "phone" ? 780 : Clip ? 1520 : 2000 }).webp({ quality: 80 }).toFile(`public/preview/${Shot.Name}-${Theme}.webp`);
	console.log(Shot.Name, Theme);
	await Context.close();
	return true;
}
