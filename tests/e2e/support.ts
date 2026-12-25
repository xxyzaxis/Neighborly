import { randomUUID } from "node:crypto";

import { expect, test as Plain, type Browser, type BrowserContext, type Locator, type Page } from "@playwright/test";
import { Pool } from "pg";

import { Base, DatabaseUrl } from "./settings";

export { expect };
export const Password = "neighborly-demo";
export type Person = { Id: string; Name: string; First: string; Email: string; Page: Page };
export type Community = { Id: string; Slug: string; Name: string; Code: string };

const Connection = new Pool({ connectionString: DatabaseUrl, max: 2, allowExitOnIdle: true });

export async function Ask<Row extends Record<string, unknown>>(Text: string, Values: unknown[] = []) {
	return (await Connection.query<Row>(Text, Values)).rows;
}

export async function Ready(Page: Page) {
	await Page.waitForLoadState();
	await Page.waitForFunction(() => !document.querySelector("body > [hidden][id^='S:']") && [...document.querySelectorAll("main button, main input, main textarea, main select")].every((Item) => Object.keys(Item).some((Key) => Key.startsWith("__reactProps"))));
}

export async function Open(Page: Page, Path: string) {
	await Page.goto(Path);
	await Ready(Page);
}

export async function OpenMail(Page: Page, Email: string, Action: string) {
	await Page.goto("/dev/mail");
	await Page.getByRole("link").filter({ hasText: Email }).first().click();
	await expect(Page.getByRole("link").filter({ hasText: Email }).first()).toHaveAttribute("aria-current", "page");
	await Page.locator("iframe").contentFrame().getByRole("link", { name: Action }).click();
}

export async function Choose(Scope: Page | Locator, Trigger: string, Item: string) {
	await Scope.getByRole("button", { name: Trigger }).first().click();
	await Scope.getByRole("menuitem", { name: Item }).click();
}

export async function ExpectMissing(Page: Page, Path: string) {
	await Page.goto(Path);
	await expect(Page.getByRole("heading", { name: "We could not find that" })).toBeVisible();
}

export async function Send(Page: Page, Name: string) {
	await Page.locator(":focus").blur();
	await Page.getByRole("button", { name: Name, exact: true }).click();
}

export async function WritePost(Author: Person, Place: Community, Title: string, Text: string) {
	await Open(Author.Page, `/create?community=${Place.Id}`);
	await Author.Page.getByLabel("Title (optional)").fill(Title);
	await Author.Page.getByLabel("Text", { exact: true }).fill(Text);
	await Send(Author.Page, "Publish");
	await expect(Author.Page.getByRole("heading", { name: Title, level: 1 })).toBeVisible();
	return new URL(Author.Page.url()).pathname;
}

class Town {
	#Browser: Browser;
	#Contexts: BrowserContext[] = [];

	constructor(Source: Browser) {
		this.#Browser = Source;
	}

	async Visitor(Options: Parameters<Browser["newContext"]>[0] = {}) {
		const Context = await this.#Browser.newContext(Options);
		this.#Contexts.push(Context);
		return Context.newPage();
	}

	async SignIn(Email: string) {
		const Page = await this.Visitor();
		const Answer = await Page.request.post("/api/auth/sign-in/email", { data: { email: Email, password: Password }, headers: { origin: Base } });
		expect(Answer.ok()).toBe(true);
		return Page;
	}

	async Person(Name: string, Options: { IsConfirmed?: boolean } = {}): Promise<Person> {
		const Id = `e2e-${randomUUID()}`;
		const Email = `${Id}@example.test`;
		await Ask(`insert into "user" (id, name, email, email_verified) values ($1, $2, $3, $4)`, [Id, Name, Email, Options.IsConfirmed ?? true]);
		await Ask("insert into account (id, account_id, provider_id, user_id, password) select $1, $1, 'credential', $1, password from account where user_id = 'demo-martin'", [Id]);
		await Ask("insert into profiles (user_id, onboarded_at, terms_accepted_at) values ($1, now(), now())", [Id]);
		return { Id, Name, First: Name.split(" ")[0]!, Email, Page: await this.SignIn(Email) };
	}

	async Community(Name: string, Members: [Person, "owner" | "admin" | "moderator" | "member"][], Privacy: "public" | "private" | "invite" = "private"): Promise<Community> {
		const Key = randomUUID().slice(0, 8);
		const Made = { Slug: `e2e-${Key}`, Name: `${Name} ${Key.slice(0, 4)}`, Code: [...randomUUID().replaceAll("-", "").slice(0, 8)].map((Digit) => "ABCDEFGHJKMNPQRS"[Number.parseInt(Digit, 16)]).join("") };
		const [Row] = await Ask<{ id: string }>("insert into communities (slug, name, kind, privacy) values ($1, $2, 'building', $3) returning id", [Made.Slug, Made.Name, Privacy]);
		for (const [Member, Role] of Members) await Ask("insert into memberships (community_id, user_id, role) values ($1, $2, $3)", [Row!.id, Member.Id, Role]);
		await Ask("insert into invitations (code, community_id, created_by, label, skips_approval) values ($1, $2, $3, 'Letter', true)", [Made.Code, Row!.id, Members[0]?.[0].Id ?? null]);
		return { ...Made, Id: Row!.id };
	}

	async Leave() {
		await Promise.all(this.#Contexts.map((Context) => Context.close()));
	}
}

export const test = Plain.extend<{ Town: Town }>({
	Town: async ({ browser: Source }, Use) => {
		const Made = new Town(Source);
		await Use(Made);
		await Made.Leave();
	},
});
