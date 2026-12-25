import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";

const { chromium } = createRequire("/opt/")("playwright");
const Base = process.env.BASE_URL ?? "http://localhost:3000";
const Host = process.env.SITE_URL ?? "https://neighborly-app.pages.dev";
const Out = path.resolve(process.env.SITE_OUT ?? "dist/site");
const Pages = ["/", "/how-it-works", "/for-organizations", "/for-business", "/pricing", "/faq", "/about", "/guidelines", "/privacy", "/terms", "/cookies", "/demo"];
const Words = {
	en: { Notice: "Notice", Banner: "Neighborly is not open for sign-up yet, but you can look around a made-up neighborhood.", Try: "Try the demo", Title: "This page does not exist", Text: "The address may be mistyped, or the page has moved.", Back: "Back to the homepage", Works: "The free plan works now.", Look: "See how it would go in your building", Until: "Sign-up is not open yet. Until it is, this is how Neighborly works from the first minute.", Open: "Open menu", Close: "Close menu" },
	sk: { Notice: "Oznámenie", Banner: "Registrácia do Neighborly ešte nie je otvorená, ale môžete sa poobzerať po vymyslenom susedstve.", Try: "Vyskúšať ukážku", Title: "Táto stránka neexistuje", Text: "Adresa môže obsahovať preklep alebo sa stránka presunula.", Back: "Späť na úvodnú stránku", Works: "Bezplatný balík funguje už teraz.", Look: "Pozrite si, ako by to fungovalo vo vašom dome", Until: "Registrácia ešte nie je otvorená. Zatiaľ si pozrite, ako Neighborly funguje od prvej minúty.", Open: "Otvoriť ponuku", Close: "Zavrieť ponuku" },
};

rmSync(Out, { recursive: true, force: true });
const Assets = new Set();
const Browser = await chromium.launch();

function Save(File, Body) {
	const Target = path.join(Out, File);
	mkdirSync(path.dirname(Target), { recursive: true });
	writeFileSync(Target, Body);
}

async function Render(Language) {
	const Session = await Browser.newContext({ viewport: { width: 1360, height: 900 }, locale: Language === "sk" ? "sk-SK" : "en-US" });
	await Session.addCookies([{ name: "language", value: Language, url: Base }]);
	const Page = await Session.newPage();
	const Prefix = Language === "sk" ? "/sk" : "";
	for (const Route of [...Pages, "/404"]) {
		const Answer = await Page.goto(Base + (Route === "/404" ? "/about" : Route), { waitUntil: "networkidle" });
		if (!Answer.ok()) throw new Error(`${Route} answered ${Answer.status()}`);
		if (Route === "/pricing") {
			await Page.evaluate(() => {
				window.Leaves = () => [...document.querySelectorAll("main *")].filter((Item) => Item.childElementCount === 0 && Item.closest("svg") === null && Item.getAttribute("role") !== "radio");
				window.Monthly = window.Leaves().map((Item) => Item.textContent);
			});
			await Page.getByRole("radio").nth(1).click();
			await Page.waitForTimeout(300);
			const Yearly = await Page.evaluate(() => window.Leaves().map((Item) => Item.textContent));
			await Page.getByRole("radio").nth(0).click();
			await Page.waitForTimeout(300);
			const Changed = await Page.evaluate((Yearly) => {
				const Items = window.Leaves();
				if (Items.length !== Yearly.length) return -1;
				let Count = 0;
				Items.forEach((Item, Position) => {
					if (Item.textContent === Yearly[Position]) return;
					Item.dataset.month = Item.textContent;
					Item.dataset.year = Yearly[Position];
					Count++;
				});
				return Count;
			}, Yearly);
			if (Changed < 4) throw new Error(`Yearly prices were not captured (${Changed})`);
		}
		const { Html, Found } = await Page.evaluate(({ Route, Language, Prefix, Pages, Words, Host, Base }) => {
			const Local = (Path) => `${Prefix}${Path === "/" ? "/" : Path}`;
			document.querySelectorAll("script, link[rel=preload]:not([as=font]), link[rel=modulepreload], link[rel=manifest], next-route-announcer, template").forEach((Item) => Item.remove());
			document.documentElement.removeAttribute("data-theme");
			if (Route === "/404") {
				document.title = `${Words.Title} | Neighborly`;
				document.querySelector("main").innerHTML = `<div class="site-wide site-page"><h1></h1><p class="site-lead mt-6"></p><div class="site-hero-act"><a class="site-press"></a></div></div>`;
				document.querySelector("main h1").textContent = Words.Title;
				document.querySelector("main p").textContent = Words.Text;
				Object.assign(document.querySelector("main a"), { textContent: Words.Back, href: "/" });
			}
			document.querySelector("[data-demo-banner]")?.remove();
			const Bar = document.querySelector("header .site-menu-button");
			Bar.setAttribute("aria-controls", "site-menu");
			const Menu = document.createElement("nav");
			Menu.id = "site-menu";
			Menu.hidden = true;
			Menu.setAttribute("aria-label", document.querySelector("header nav").getAttribute("aria-label"));
			Menu.className = "site-menu";
			document.querySelectorAll("header nav a[href='/explore'], footer li:has(a[href='/explore'])").forEach((Item) => Item.remove());
			const Faq = document.querySelector("footer a[href='/faq']");
			for (const Link of [...document.querySelectorAll("header nav a"), Faq]) {
				const Copy = document.createElement("a");
				Copy.textContent = Link.textContent;
				Copy.setAttribute("href", Link.getAttribute("href"));
				if (Link.hasAttribute("aria-current")) Copy.setAttribute("aria-current", "page");
				Menu.append(Copy);
			}
			document.querySelector("header").append(Menu);
			Bar.dataset.open = Words.Open;
			Bar.dataset.close = Words.Close;
			document.querySelectorAll("[role=group]:has(> button[aria-pressed])").forEach((Group) => {
				for (const Button of [...Group.querySelectorAll("button")]) {
					const Link = document.createElement("a");
					Link.className = Button.className;
					Link.lang = Button.lang;
					Link.hreflang = Button.lang;
					Link.textContent = Button.textContent;
					Link.setAttribute("aria-label", Button.getAttribute("aria-label"));
					if (Button.lang === Language) Link.setAttribute("aria-current", "true");
					Link.dataset.fixed = "";
					Link.setAttribute("href", `${Button.lang === "sk" ? "/sk" : ""}${Route}`);
					Button.replaceWith(Link);
				}
				if (innerWidth && Group.closest("header .hidden")) {
					const Copy = Group.cloneNode(true);
					Copy.classList.add("mt-3", "-ml-1.5", "sm:hidden");
					Menu.append(Copy);
				}
			});
			document.querySelectorAll("[data-place-search]").forEach((Item) => {
				const Sign = Item.closest(".site-sign");
				Sign.querySelector("h2").textContent = Words.Look;
				Sign.querySelector("p").textContent = Words.Until;
				const Link = Object.assign(document.createElement("a"), { className: "site-press site-press-lamp", textContent: document.querySelector("header nav a[href='/how-it-works']").textContent });
				Link.setAttribute("href", "/how-it-works");
				Item.replaceWith(Link);
				Link.style.justifySelf = "start";
			});
			document.querySelectorAll("main a[href='/explore']").forEach((Item) => Item.setAttribute("href", "/how-it-works"));
			document.querySelectorAll("a[href^='/']:not([data-fixed])").forEach((Link) => {
				const [, Path, Rest] = /^([^?#]*)(.*)$/.exec(Link.getAttribute("href"));
				Link.setAttribute("href", Pages.includes(Path) ? Local(Path) + (Rest.startsWith("#") ? Rest : "") : Local("/demo"));
			});
			for (const Item of document.querySelectorAll("main div, main p")) if (Item.childElementCount === 0 && Item.textContent.endsWith(Words.Works)) Item.textContent = Item.textContent.slice(0, -Words.Works.length).trim();
			Bar.append(Object.assign(document.createElement("span"), { innerHTML: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M18 6 6 18M6 6l12 12"/></svg>' }));
			const Banner = document.createElement("aside");
			Banner.setAttribute("aria-label", Words.Notice);
			Banner.className = "site-banner";
			Banner.textContent = `${Words.Banner} `;
			const Try = document.createElement("a");
			Object.assign(Try, { textContent: Words.Try, className: "font-semibold underline underline-offset-2" });
			Try.setAttribute("href", Local("/demo"));
			if (Route !== "/demo") Banner.append(Try);
			document.querySelector("header").before(Banner);
			document.querySelectorAll("meta[property='og:url'], link[rel=canonical], link[rel=alternate], meta[name=robots]").forEach((Item) => Item.remove());
			const Add = (Tag, Values) => {
				const Item = document.createElement(Tag);
				for (const [Name, Value] of Object.entries(Values)) Item.setAttribute(Name, Value);
				document.head.append(Item);
			};
			Add("meta", { name: "robots", content: "noindex" });
			Add("link", { rel: "canonical", href: Host + Local(Route) });
			if (Route !== "/404") for (const Code of ["en", "sk"]) Add("link", { rel: "alternate", hreflang: Code, href: `${Host}${Code === "sk" ? "/sk" : ""}${Route}` });
			const Script = document.createElement("script");
			Script.src = "/site.js";
			document.head.prepend(Script);
			const Found = [];
			document.querySelectorAll("[src], link[href], source[srcset], img[srcset]").forEach((Item) => {
				for (const Name of ["src", "href", "srcset"]) {
					const Value = Item.getAttribute(Name);
					if (!Value || (Name === "href" && Item.tagName !== "LINK") || ["canonical", "alternate"].includes(Item.rel)) continue;
					for (const Part of Name === "srcset" ? Value.split(",").map((One) => One.trim().split(/\s+/)[0]) : [Value]) if (Part.startsWith("/") && Part !== "/site.js") Found.push(Part);
				}
			});
			document.querySelectorAll("meta[content]").forEach((Item) => {
				if (!Item.content.startsWith(Base)) return;
				Found.push(Item.content.slice(Base.length));
				Item.content = Host + Item.content.slice(Base.length).split("?")[0] + (/opengraph-image|twitter-image/.test(Item.content) ? ".png" : "");
			});
			return { Html: `<!doctype html>\n${document.documentElement.outerHTML}`, Found };
		}, { Route, Language, Prefix, Pages, Words: Words[Language], Host, Base });
		if (Html.includes("localhost")) throw new Error(`${Route} still points to localhost: ${/.{60}localhost.{60}/.exec(Html)?.[0]}`);
		for (const Item of Found) Assets.add(Item);
		Save(`${Prefix}${Route === "/" ? "/index" : Route}.html`, Html);
	}
	await Session.close();
}

await Promise.all([Render("en"), Render("sk")]);
await Browser.close();

const Done = new Set();
async function Fetch(Item) {
	const File = Item.split("?")[0] + (/opengraph-image|twitter-image/.test(Item) ? ".png" : "");
	if (File === "/" || Done.has(File)) return;
	Done.add(File);
	const Answer = await fetch(Base + Item);
	if (!Answer.ok) throw new Error(`${Item} answered ${Answer.status}`);
	const Body = Buffer.from(await Answer.arrayBuffer());
	Save(File, Body);
	if (File.endsWith(".css")) for (const Match of Body.toString().matchAll(/url\(["']?([^"')]+)["']?\)/g)) if (!Match[1].startsWith("data:")) await Fetch(new URL(Match[1], Base + Item).pathname);
}
for (const Item of Assets) await Fetch(Item);

Save("site.js", `(function () {
	var Root = document.documentElement, Dark = matchMedia("(prefers-color-scheme: dark)");
	function Theme() { Root.dataset.theme = Dark.matches ? "dark" : "light"; }
	Theme();
	Dark.addEventListener("change", Theme);
	addEventListener("DOMContentLoaded", function () {
		var Bar = document.querySelector("[aria-controls=site-menu]"), Menu = document.getElementById("site-menu");
		function Toggle(IsOpen) {
			Menu.hidden = !IsOpen;
			Bar.setAttribute("aria-expanded", String(IsOpen));
			Bar.setAttribute("aria-label", IsOpen ? Bar.dataset.close : Bar.dataset.open);
			Bar.title = Bar.getAttribute("aria-label");
		}
		Bar.addEventListener("click", function () { Toggle(Menu.hidden); });
		addEventListener("keydown", function (Event) { if (Event.key === "Escape" && !Menu.hidden) { Toggle(false); Bar.focus(); } });
		var Demo = document.querySelector("form[data-demo]");
		if (Demo) {
			var IsSent = false;
			Demo.addEventListener("submit", function (Event) {
				if (IsSent) return Event.preventDefault();
				IsSent = true;
				Demo.querySelector("[role=status]").textContent = Demo.dataset.demo;
				Demo.style.opacity = "0.7";
			});
			addEventListener("pageshow", function (Event) { if (Event.persisted) location.reload(); });
		}
		var Choices = [].slice.call(document.querySelectorAll("[role=radio]")), On = Choices[0] && Choices[0].className, Off = Choices[1] && Choices[1].className;
		function Choose(Position) {
			Choices.forEach(function (Item, Index) {
				Item.className = Index === Position ? On : Off;
				Item.tabIndex = Index === Position ? 0 : -1;
				Item.setAttribute("aria-checked", String(Index === Position));
			});
			document.querySelectorAll("[data-year]").forEach(function (Item) { Item.textContent = Position ? Item.dataset.year : Item.dataset.month; });
		}
		Choices.forEach(function (Item, Index) {
			Item.addEventListener("click", function () { Choose(Index); });
			Item.addEventListener("keydown", function (Event) { if (/^Arrow/.test(Event.key)) { Event.preventDefault(); Choose(1 - Index); Choices[1 - Index].focus(); } });
		});
	});
})();
`);
Save("_headers", `/*
  Content-Security-Policy: default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'
  X-Content-Type-Options: nosniff
  Referrer-Policy: strict-origin-when-cross-origin
  Permissions-Policy: camera=(), microphone=(), geolocation=()

/_next/static/*
  Cache-Control: public, max-age=31536000, immutable
`);
Save("robots.txt", "User-agent: *\nDisallow: /\n");
console.log(`Static site ready in ${Out}: ${Pages.length * 2 + 2} pages, ${Done.size} files`);
