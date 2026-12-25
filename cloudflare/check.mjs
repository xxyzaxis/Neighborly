import { mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";

const { chromium } = createRequire("/opt/")("playwright");
const Base = process.env.BASE_URL ?? "http://localhost:8799";
const Shots = process.env.SHOTS ?? path.join(import.meta.dirname, "out/shots");
mkdirSync(Shots, { recursive: true });
const Browser = await chromium.launch();
const Problems = [];
const Counts = { Requests: 0, Forwarded: 0 };
let Step = "";

async function Visitor(Width, Language = "en-US") {
	const Session = await Browser.newContext({ viewport: { width: Width, height: Width < 500 ? 844 : 900 }, locale: Language, hasTouch: Width < 500, permissions: ["clipboard-read", "clipboard-write"] });
	const Page = await Session.newPage();
	Page.setDefaultTimeout(20_000);
	Page.on("response", (Answer) => {
		if (!Answer.url().startsWith(Base)) return;
		Counts.Requests++;
		if (!/_next\/static|\/preview\/|\/icons\//.test(Answer.url())) Counts.Forwarded++;
		if (Answer.status() >= 400) Problems.push(`${Step}: ${Answer.status()} ${Answer.request().method()} ${Answer.url()}`);
	});
	Page.on("pageerror", (Caught) => Problems.push(`${Step}: ${Caught.message.slice(0, 200)}`));
	Page.on("console", (Message) => Message.type() === "error" && !/openfreemap|Failed to load resource/.test(Message.text()) && Problems.push(`${Step}: ${Message.text().slice(0, 200)}`));
	return Page;
}

async function Do(Name, Work) {
	Step = Name;
	const Start = Date.now();
	try {
		await Work();
		console.log(`ok   ${Name} (${Date.now() - Start} ms)`);
	} catch (Caught) {
		Problems.push(`${Name}: ${Caught.message.split("\n").slice(0, 4).join(" | ")}`);
		console.log(`FAIL ${Name}`);
	}
}

const Enter = async (Page, Role) => {
	await Page.getByRole("button", { name: Role }).click();
	await Page.waitForURL("**/home");
	await Page.getByRole("heading", { level: 1 }).waitFor();
};
const Fits = async (Page) => {
	const Extra = await Page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
	if (Extra > 1) throw new Error(`the page is ${Extra} px too wide`);
};

for (const Width of (process.env.WIDTHS ?? "1280,390").split(",").map(Number)) {
	const First = await Visitor(Width);
	const Tag = `${Width}`;
	await Do(`${Tag} picks a person`, async () => {
		await First.goto(`${Base}/demo`);
		await Fits(First);
		await First.screenshot({ path: path.join(Shots, `${Tag}-demo.png`), fullPage: true });
		await Enter(First, /New resident/);
		await Fits(First);
		await First.screenshot({ path: path.join(Shots, `${Tag}-home.png`) });
	});
	const Words = `Ahoj zo skúšky ${Width}, žeriav na dvore`;
	await Do(`${Tag} posts with a photo`, async () => {
		await First.getByText("Share something with your neighbors").first().click();
		await First.waitForURL("**/create");
		await First.locator("main textarea").first().fill(Words);
		await First.locator('main input[type="file"].sr-only').first().setInputFiles(path.resolve(import.meta.dirname, "../scripts/seed/images/market-bike.webp"));
		await First.locator('main img[src^="/api/media/"]').first().waitFor();
		await First.waitForFunction(() => [...document.querySelectorAll('main img[src^="/api/media/"]')].every((Item) => Item.complete && Item.naturalWidth > 0));
		await First.screenshot({ path: path.join(Shots, `${Tag}-composer.png`), fullPage: true });
		await First.locator('main form button[type="submit"]').last().click();
		await First.waitForURL((Address) => Address.pathname !== "/create");
		await First.goto(`${Base}/home?tab=latest`);
		await First.getByText(Words).first().waitFor();
	});
	await Do(`${Tag} comments`, async () => {
		await First.goto(`${Base}/home?tab=latest`);
		await First.locator("article, li").filter({ hasText: Words }).locator('a[href^="/p/"]').first().click();
		await First.waitForURL("**/p/**");
		const Box = First.locator("textarea").first();
		await Box.fill("Skúšobný komentár");
		await First.getByRole("button", { name: "Add a comment", exact: true }).last().click();
		await First.locator("main").getByText("Skúšobný komentár").first().waitFor();
		await First.reload();
		await First.locator("main").getByText("Skúšobný komentár").first().waitFor();
		await First.screenshot({ path: path.join(Shots, `${Tag}-post.png`) });
	});
	await Do(`${Tag} searches in Slovak without accents`, async () => {
		await First.goto(`${Base}/search?q=${encodeURIComponent("vytah")}`);
		await First.getByText(/Výťah chodí ako hodinky/).first().waitFor();
		await First.goto(`${Base}/search?q=${encodeURIComponent("žeriav")}`);
		await First.getByText(/skúšky/).first().waitFor();
		await First.screenshot({ path: path.join(Shots, `${Tag}-search.png`) });
	});
	await Do(`${Tag} answers an event`, async () => {
		await First.goto(`${Base}/events`);
		await First.locator('main a[href^="/events/"]:not([href="/events/new"])').first().click();
		await First.waitForURL(/\/events\/[0-9a-f-]{36}/);
		const Maybe = First.getByRole("button", { name: /^(Maybe|Interested)/ }).or(First.getByRole("radio", { name: /^Maybe/ })).first();
		await Maybe.click();
		await First.waitForTimeout(1200);
		await First.screenshot({ path: path.join(Shots, `${Tag}-event.png`) });
	});
	await Do(`${Tag} opens the map`, async () => {
		await First.goto(`${Base}/discover/map`);
		await First.waitForTimeout(2500);
		await Fits(First);
		await First.screenshot({ path: path.join(Shots, `${Tag}-map.png`) });
	});
	const Second = await Visitor(Width);
	await Do(`${Tag} shares the copy and they write to each other`, async () => {
		await First.goto(`${Base}/home`);
		await First.getByRole("button", { name: "Share this demo" }).click();
		const Link = await First.evaluate(() => navigator.clipboard.readText());
		await Second.goto(Link);
		await Enter(Second, /Building manager/);
		await Second.goto(`${Base}/home?tab=latest`);
		await Second.getByText(Words).first().waitFor();
		await First.goto(`${Base}/u/demo-lucia`);
		await First.getByRole("link", { name: "Message Lucia" }).or(First.getByRole("button", { name: "Message Lucia" })).first().click();
		const Box = First.locator("main textarea, [role=dialog] textarea").first();
		await Box.fill(`Dobrý deň ${Width}`);
		await First.getByRole("button", { name: /^Send/ }).last().click();
		await First.waitForTimeout(1500);
		await Second.goto(`${Base}/messages`);
		await Second.getByText(`Dobrý deň ${Width}`).first().click();
		const Reply = Second.locator("main textarea").first();
		await Reply.fill(`Odpoveď ${Width}`);
		await Second.getByRole("button", { name: /^Send/ }).last().click();
		await First.getByText(`Odpoveď ${Width}`).filter({ visible: true }).first().waitFor({ timeout: 40_000 });
		await First.screenshot({ path: path.join(Shots, `${Tag}-messages.png`) });
	});
	await Do(`${Tag} manages the building`, async () => {
		for (const Page of ["", "/members", "/analytics", "/moderation", "/invitations", "/announcements", "/log", "/settings", "/billing"]) {
			await Second.goto(`${Base}/c/lipova-12/manage${Page}`);
			await Second.getByRole("heading", { level: 1 }).waitFor();
			await Fits(Second);
		}
		await Second.goto(`${Base}/c/lipova-12/manage`);
		await Second.screenshot({ path: path.join(Shots, `${Tag}-manage.png`) });
	});
	await Do(`${Tag} switches to platform staff`, async () => {
		await Second.getByRole("link", { name: "Switch person" }).click();
		await Enter(Second, /Platform staff/);
		for (const Page of ["", "/users", "/communities", "/businesses", "/metrics", "/health", "/tickets", "/escalations", "/flags", "/audit", "/revenue", "/signals", "/pilots", "/ambassadors", "/sponsorships", "/subscriptions"]) {
			await Second.goto(`${Base}/platform${Page}`);
			await Second.getByRole("heading", { level: 1 }).waitFor();
			await Fits(Second);
		}
		await Second.screenshot({ path: path.join(Shots, `${Tag}-platform.png`) });
	});
	await Do(`${Tag} walks through the other pages`, async () => {
		for (const Page of ["/discover", "/market", "/help", "/directory", "/lost", "/issues", "/facilities", "/communities", "/notifications", "/saved", "/create", "/settings", "/settings/security", "/settings/data", "/settings/privacy", "/organizations", "/explore", "/explore/lipova-district", "/support", "/register", "/forgot"]) {
			await First.goto(`${Base}${Page}`);
			await First.getByRole("heading", { level: 1 }).first().waitFor();
			await Fits(First);
		}
		await First.screenshot({ path: path.join(Shots, `${Tag}-closed.png`) });
	});
	await Do(`${Tag} keeps another visitor apart`, async () => {
		const Stranger = await Visitor(Width, "sk-SK");
		await Stranger.goto(`${Base}/home`);
		await Stranger.waitForURL("**/sk/demo");
		await Enter(Stranger, /Sused, ktorý hovorí po slovensky/);
		await Stranger.goto(`${Base}/search?q=${encodeURIComponent("žeriav")}`);
		await Stranger.getByRole("heading", { level: 1 }).first().waitFor();
		if (await Stranger.getByText(/Ahoj zo skúšky/).count()) throw new Error("a stranger sees the post");
		await Stranger.goto(`${Base}/home`);
		await Stranger.screenshot({ path: path.join(Shots, `${Tag}-slovak.png`) });
		await Stranger.context().close();
	});
	if (Width === 390) await First.context().storageState({ path: path.join(Shots, "state.json") });
	await First.context().close();
	await Second.context().close();
}
await Browser.close();
console.log(Counts);
console.log(Problems.length === 0 ? "No problems" : [...new Set(Problems)].join("\n"));
process.exit(Problems.length === 0 ? 0 : 1);
