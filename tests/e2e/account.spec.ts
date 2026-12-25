import { Ask, ExpectMissing, Open, OpenMail, Password, Ready, WritePost, expect, test } from "./support";

test("a new neighbor registers, confirms the email, and joins with a code", async ({ Town }) => {
	const Owner = await Town.Person("Olga Horná");
	const Home = await Town.Community("Dubová", [[Owner, "owner"]]);
	const Page = await Town.Visitor();
	const Email = `new-${Home.Slug}@example.test`;

	await Open(Page, "/register");
	await Page.getByLabel("Your name").fill("Nina Nová");
	await Page.getByLabel("Email").fill(Email);
	await Page.getByLabel("Password", { exact: true }).fill(Password);
	await Page.getByLabel("I am 18 or older").check();
	await Page.getByRole("checkbox", { name: /I accept the/ }).check();
	await Page.getByRole("button", { name: "Create account" }).click();
	await expect(Page.getByRole("heading", { name: "Check your email" })).toBeVisible();

	await OpenMail(Page, Email, "Confirm email");
	await expect(Page.getByRole("heading", { name: "Welcome, Nina" })).toBeVisible();
	await Ready(Page);
	await Page.getByRole("button", { name: "Get started" }).click();
	await Page.getByRole("combobox", { name: "Where do you live?" }).fill("Ružinov");
	await Page.getByRole("option", { name: /Ružinov/ }).first().click();
	await Page.getByRole("button", { name: "Continue" }).click();
	await Page.getByLabel("Do you have an invitation code?").or(Page.getByPlaceholder("For example AB10 CD01")).first().fill(Home.Code);
	await Page.getByRole("button", { name: "Use code" }).click();
	await expect(Page.getByRole("listitem").filter({ hasText: Home.Name })).toContainText("You are in");
	await Page.getByRole("button", { name: "Continue" }).click();
	await Page.getByLabel(/A sentence about you/).fill("I like gardens.");
	await Page.getByRole("button", { name: "Continue" }).click();
	await Page.getByRole("checkbox", { name: "Gardening" }).click();
	await Page.getByRole("button", { name: "Open Neighborly" }).click();

	await expect(Page).toHaveURL(/\/home$/);
	await expect(Page.getByRole("navigation", { name: "Main" })).toBeVisible();
	await Open(Page, `/c/${Home.Slug}`);
	await expect(Page.getByRole("heading", { name: Home.Name, level: 1 })).toBeVisible();
	await expect(Page.getByRole("link", { name: `Share something with ${Home.Name}` })).toBeVisible();
});

test("someone with an unconfirmed email waits outside until the link is opened", async ({ Town }) => {
	const Owner = await Town.Person("Olga Horná");
	const Home = await Town.Community("Lesná", [[Owner, "owner"]]);
	const Post = await WritePost(Owner, Home, "The cellar key moved", "It hangs next to the meters now.");
	const Guest = await Town.Person("Gabo Čaká", { IsConfirmed: false });

	await Open(Guest.Page, `/join/${Home.Code}`);
	await Guest.Page.getByRole("button", { name: `Join ${Home.Name}` }).click();
	await expect(Guest.Page.getByText("One step left: confirm your email")).toBeVisible();
	await ExpectMissing(Guest.Page, Post);

	await Open(Guest.Page, `/c/${Home.Slug}`);
	await expect(Guest.Page.getByText("One step left: confirm your email")).toBeVisible();
	await Guest.Page.getByRole("main").getByRole("button", { name: "Send it again" }).click();
	await expect(Guest.Page.getByRole("link", { name: /Open the link here/ })).toBeVisible();
	await OpenMail(Guest.Page, Guest.Email, "Confirm email");
	await expect(Guest.Page.getByRole("heading", { name: "Your email is confirmed" })).toBeVisible();
	await Open(Guest.Page, Post);
	await expect(Guest.Page.getByRole("heading", { name: "The cellar key moved", level: 1 })).toBeVisible();
});

test("the interface speaks Slovak after the switch and for Slovak browsers", async ({ Town }) => {
	const { Page } = await Town.Person("Soňa Slovenská");
	await Open(Page, "/settings/appearance");
	await Page.getByRole("radio", { name: "Slovenčina" }).click();
	await expect(Page.getByRole("heading", { name: "Jazyk a vzhľad" })).toBeVisible();
	await expect(Page.locator("html")).toHaveAttribute("lang", "sk");
	await Open(Page, "/home");
	const Main = Page.getByRole("navigation", { name: "Hlavná navigácia" });
	for (const Name of ["Domov", "Objavovať", "Podujatia", "Správy"]) await expect(Main.getByRole("link", { name: Name })).toBeVisible();

	const Visitor = await Town.Visitor({ locale: "sk-SK" });
	await Open(Visitor, "/register");
	await expect(Visitor.getByRole("heading", { name: "Vytvoriť účet" })).toBeVisible();
	await expect(Visitor.getByLabel("Vaše meno")).toBeVisible();
});

test("a deleted account is gone, together with its posts and its sign-in", async ({ Town }) => {
	const Leaver = await Town.Person("Laco Odchádza");
	const Neighbor = await Town.Person("Nora Ostáva");
	const Home = await Town.Community("Krátka", [[Neighbor, "owner"], [Leaver, "member"]]);
	const Post = await WritePost(Leaver, Home, "Free moving boxes", "Ten of them, by the door.");
	const { Page } = Leaver;

	await Open(Page, "/settings/delete");
	await Page.getByLabel("Your password").fill("not-the-password");
	await Page.getByRole("button", { name: "Delete my account forever" }).click();
	await expect(Page.getByLabel("Your password")).toHaveAttribute("aria-invalid", "true");
	await Page.getByLabel("Your password").fill(Password);
	await Page.getByRole("button", { name: "Delete my account forever" }).click();
	await expect(Page.getByText("Your account was deleted.")).toBeVisible();

	await Open(Page, "/login");
	await Page.getByLabel("Email").fill(Leaver.Email);
	await Page.getByLabel("Password", { exact: true }).fill(Password);
	await Page.getByRole("button", { name: "Sign in", exact: true }).click();
	await expect(Page.getByText("The email or password is not right.")).toBeVisible();
	await ExpectMissing(Neighbor.Page, Post);
	expect(await Ask(`select id from "user" where email = $1`, [Leaver.Email])).toHaveLength(0);
});
