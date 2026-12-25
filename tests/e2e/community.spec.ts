import { Choose, Open, Send, WritePost, expect, test } from "./support";

test("an administrator approves a request to join", async ({ Town }) => {
	const Owner = await Town.Person("Olga Horná");
	const Newcomer = await Town.Person("Zora Žiada");
	const Home = await Town.Community("Brezová", [[Owner, "owner"]]);
	await WritePost(Owner, Home, "Welcome to our house", "Bins go out on Monday.");

	const { Page } = Newcomer;
	await Open(Page, `/c/${Home.Slug}`);
	await expect(Page.getByText("Only members see posts and people.")).toBeVisible();
	await Page.getByRole("button", { name: `Ask to join ${Home.Name}` }).click();
	const Form = Page.getByRole("dialog", { name: `Ask to join ${Home.Name}` });
	await Form.getByLabel(/Note for the administrator/).fill("I moved to the third floor.");
	await Form.getByRole("button", { name: "Send request" }).click();
	await expect(Page.getByRole("main").getByText("Your request is with the administrators")).toBeVisible();
	await expect(Page.getByText("Welcome to our house")).toBeHidden();

	await Open(Owner.Page, `/c/${Home.Slug}/manage/members`);
	await Owner.Page.getByRole("link", { name: /^Requests/ }).click();
	await expect(Owner.Page.getByText("I moved to the third floor.")).toBeVisible();
	await Owner.Page.getByRole("button", { name: "Approve Zora Žiada" }).click();
	await expect(Owner.Page.getByRole("button", { name: "Approve Zora Žiada" })).toBeHidden();

	await Open(Page, `/c/${Home.Slug}`);
	await expect(Page.getByRole("link", { name: "Welcome to our house" })).toBeVisible();
});

test("an important announcement is confirmed, corrected, and confirmed again", async ({ Town }) => {
	const Owner = await Town.Person("Olga Horná");
	const Reader = await Town.Person("Rudo Číta");
	const Home = await Town.Community("Vodná", [[Owner, "owner"], [Reader, "member"]]);
	await Open(Owner.Page, `/create?kind=announcement&community=${Home.Id}`);
	await Owner.Page.getByLabel("Headline").fill("No hot water on Tuesday");
	await Owner.Page.getByLabel("Details", { exact: true }).fill("From 8:00 to 12:00.");
	await Owner.Page.getByRole("radio", { name: "Important", exact: true }).click();
	await Send(Owner.Page, "Publish announcement");
	await expect(Owner.Page.getByRole("heading", { name: "No hot water on Tuesday", level: 1 })).toBeVisible();
	const Notice = new URL(Owner.Page.url()).pathname;

	await Open(Reader.Page, "/home");
	const Highlights = Reader.Page.getByRole("region", { name: "Important right now" });
	await expect(Highlights.getByRole("heading", { name: "No hot water on Tuesday" })).toBeVisible();
	await Open(Reader.Page, Notice);
	const Confirm = Reader.Page.getByRole("button", { name: "I have read this" });
	const Confirmed = Reader.Page.getByRole("article").getByText("You confirmed reading this");
	await Confirm.click();
	await expect(Confirmed).toBeVisible();

	const Count = Owner.Page.getByRole("article").locator("dl > div", { hasText: "Confirmed by" });
	await Open(Owner.Page, Notice);
	await expect(Count).toContainText("1 of 1");
	await Choose(Owner.Page.getByRole("article"), "More options", "Edit");
	await Owner.Page.getByLabel("Details", { exact: true }).fill("From 9:00 to 14:00.");
	await Send(Owner.Page, "Save changes");
	await expect(Owner.Page.getByText("Choose whether this is a small correction or an important change.")).toBeVisible();
	await Owner.Page.getByRole("radio", { name: /Important change/ }).check();
	await Send(Owner.Page, "Save changes");
	await expect(Count).toContainText("0 of 1");

	await Open(Reader.Page, Notice);
	const Changes = Reader.Page.getByRole("group").filter({ hasText: "See what is different" });
	await expect(Changes.getByRole("deletion").first()).toBeVisible();
	await expect(Changes.getByRole("insertion").first()).toBeVisible();
	await Confirm.click();
	await expect(Confirmed).toBeVisible();
	await Open(Owner.Page, Notice);
	await expect(Count).toContainText("1 of 1");
});

test("an invitation stops after its last use and after it is withdrawn", async ({ Town }) => {
	const Owner = await Town.Person("Olga Horná");
	const First = await Town.Person("Filip Prvý");
	const Second = await Town.Person("Dana Druhá");
	const Home = await Town.Community("Hradná", [[Owner, "owner"]], "invite");
	const { Page } = Owner;
	const Manage = `/c/${Home.Slug}/manage/invitations`;
	const Row = (Label: string) => Page.getByRole("listitem").filter({ hasText: Label });
	await Open(Page, Manage);
	await Page.getByRole("button", { name: "New link and code" }).click();
	const Form = Page.getByRole("dialog");
	await Form.getByLabel("What is it for?").fill("One guest");
	await Form.getByLabel("Number of uses").fill("1");
	await Form.getByRole("button", { name: "Create" }).click();
	const Link = new URL(await Form.getByLabel("Invitation link").inputValue()).pathname;
	await Form.getByRole("button", { name: "Done" }).click();
	await expect(Row("One guest")).toContainText("0 of 1 used");

	await Open(First.Page, Link);
	await Open(Second.Page, Link);
	await First.Page.getByRole("button", { name: `Join ${Home.Name}` }).click();
	await expect(First.Page).toHaveURL(new RegExp(`/c/${Home.Slug}$`));
	await Second.Page.getByRole("button", { name: `Join ${Home.Name}` }).click();
	await expect(Second.Page.getByText("This invitation no longer works. Ask for a new one.")).toBeVisible();
	await Open(Second.Page, Link);
	await expect(Second.Page.getByRole("heading", { name: "This invitation no longer works" })).toBeVisible();
	await expect(Second.Page.getByText(Home.Name)).toBeHidden();

	await Open(Page, Manage);
	await expect(Row("One guest")).toContainText("Used up");
	await Row("Letter").getByRole("button", { name: "Withdraw" }).click();
	await Page.getByRole("dialog", { name: "Withdraw this invitation?" }).getByRole("button", { name: "Withdraw" }).click();
	await expect(Row("Letter")).toContainText("Withdrawn");
	await Open(Second.Page, `/join/${Home.Code}`);
	await expect(Second.Page.getByRole("heading", { name: "This invitation no longer works" })).toBeVisible();
});
