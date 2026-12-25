import { createRequire } from "node:module";

const { chromium } = createRequire("/opt/")("playwright");
const [, , Person, Prefix, ...Paths] = process.argv;
const Base = process.env.BASE_URL ?? "http://localhost:3001";
const Browser = await chromium.launch();

await Promise.all([["desktop", { width: 1360, height: 900 }, "light"], ["mobile", { width: 390, height: 844 }, "light"], ["dark", { width: 1360, height: 900 }, "dark"]].map(async ([Name, viewport, colorScheme]) => {
	const Session = await Browser.newContext({ viewport, colorScheme });
	if (Person !== "-") await Session.request.post(`${Base}/api/auth/sign-in/email`, { data: { email: `${Person}@demo.neighborly.test`, password: "neighborly-demo" }, headers: { origin: Base } });
	const Page = await Session.newPage();
	Page.on("console", (Message) => Message.type() === "error" && console.log(Name, Message.text().slice(0, 300)));
	for (const Path of Paths) {
		await Page.goto(Base + Path, { waitUntil: "load", timeout: 45_000 });
		await Page.waitForTimeout(1200);
		await Page.screenshot({ path: `${Prefix}-${Path.replace(/\W+/g, "_")}-${Name}.png` });
	}
	await Session.close();
}));
await Browser.close();
