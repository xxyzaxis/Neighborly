import type { Page } from "@playwright/test";

import { Ask, Choose, ExpectMissing, Open, WritePost, expect, test } from "./support";

test("a report is decided, appealed, and reversed", async ({ Town }) => {
	const Owner = await Town.Person("Olga Horná");
	const Moderator = await Town.Person("Milan Mieri");
	const Author = await Town.Person("Adam Autor");
	const Reporter = await Town.Person("Rita Hlási");
	const Home = await Town.Community("Tichá", [[Owner, "owner"], [Moderator, "moderator"], [Author, "member"], [Reporter, "member"]]);
	const Post = await WritePost(Author, Home, "Best insurance in town", "Call me for an offer.");

	await Open(Reporter.Page, Post);
	await Choose(Reporter.Page.getByRole("article"), "More options", "Report");
	await Reporter.Page.getByRole("radio").first().check();
	await Reporter.Page.getByLabel(/Anything that helps us understand/).fill("Third advert this week.");
	await Reporter.Page.getByRole("button", { name: "Send report" }).click();
	await expect(Reporter.Page.getByRole("dialog", { name: "Report sent" })).toBeVisible();

	const Desk = `/c/${Home.Slug}/manage/moderation`;
	await Open(Moderator.Page, Desk);
	const Case = Moderator.Page.getByRole("article").filter({ hasText: "Best insurance in town" });
	await expect(Case).toContainText("Third advert this week.");
	await expect(Case).not.toContainText("Rita");
	await Case.getByRole("button", { name: "Remove" }).click();
	const Decision = Moderator.Page.getByRole("dialog", { name: "Decide this report" });
	await Decision.getByLabel("Reason", { exact: true }).fill("Advertising is not allowed here.");
	await Decision.getByRole("button", { name: "Remove" }).click();
	await expect(Moderator.Page.getByText("Nothing to review")).toBeVisible();
	await ExpectMissing(Reporter.Page, Post);

	await Open(Author.Page, "/settings/appeals");
	await expect(Author.Page.getByRole("heading", { name: "Something you posted was removed" })).toBeVisible();
	await expect(Author.Page.getByText("Advertising is not allowed here.")).toBeVisible();
	await Author.Page.getByRole("button", { name: "Appeal", exact: true }).click();
	await Author.Page.getByLabel("Why is this decision wrong?").fill("I was asked for this contact in the comments.");
	await Author.Page.getByRole("button", { name: "Send appeal" }).click();
	await expect(Author.Page.getByText("Your appeal is being reviewed")).toBeVisible();

	await Open(Owner.Page, `${Desk}?view=appeals`);
	await expect(Owner.Page.getByText("I was asked for this contact in the comments.")).toBeVisible();
	await Owner.Page.getByRole("button", { name: "Reverse the decision" }).click();
	const Answer = Owner.Page.getByRole("dialog", { name: "Reverse the decision" });
	await Answer.getByLabel("Your answer").fill("You are right, the post is back.");
	await Answer.getByRole("button", { name: "Send answer" }).click();
	await expect(Owner.Page.getByText("No open appeals")).toBeVisible();

	await Open(Author.Page, "/settings/appeals");
	await expect(Author.Page.getByText("Your appeal was accepted")).toBeVisible();
	await Open(Reporter.Page, Post);
	await expect(Reporter.Page.getByRole("heading", { name: "Best insurance in town", level: 1 })).toBeVisible();
});

test("blocked people disappear for each other until the block is lifted", async ({ Town }) => {
	const Blocker = await Town.Person("Bela Blokuje");
	const Other = await Town.Person("Oto Obťažuje");
	const Home = await Town.Community("Pokojná", [[Blocker, "owner"], [Other, "member"]]);
	const Theirs = await WritePost(Other, Home, "Listen to me", "All of you.");
	const Mine = await WritePost(Blocker, Home, "Peace and quiet", "After ten, please.");

	await Open(Blocker.Page, `/u/${Other.Id}`);
	await Choose(Blocker.Page.getByRole("main"), "More options", "Block");
	await Blocker.Page.getByRole("dialog", { name: "Block Oto?" }).getByRole("button", { name: "Block" }).click();
	await expect(Blocker.Page.getByText("You blocked this person.")).toBeVisible();
	await ExpectMissing(Blocker.Page, Theirs);
	await ExpectMissing(Other.Page, Mine);
	await ExpectMissing(Other.Page, `/u/${Blocker.Id}`);
	await Open(Other.Page, `/c/${Home.Slug}`);
	await expect(Other.Page.getByRole("link", { name: "Listen to me" })).toBeVisible();
	await expect(Other.Page.getByRole("link", { name: "Peace and quiet" })).toBeHidden();

	await Open(Blocker.Page, "/settings/blocked");
	await Blocker.Page.getByRole("listitem").filter({ hasText: "Oto Obťažuje" }).getByRole("button", { name: /Unblock/ }).click();
	await expect(Blocker.Page.getByText("You have not blocked anyone.")).toBeVisible();
	await Open(Blocker.Page, Theirs);
	await expect(Blocker.Page.getByRole("heading", { name: "Listen to me", level: 1 })).toBeVisible();
});

test("outsiders get nothing by direct address", async ({ Town }) => {
	const Outsider = await Town.Person("Cyril Cudzí");
	const Member = await Town.SignIn("martin@demo.neighborly.test");
	const Admin = await Town.SignIn("lucia@demo.neighborly.test");
	const Visitor = await Town.Visitor();
	const [House] = await Ask<{ id: string }>("select id from communities where slug = 'lipova-12'");
	const Find = async (Table: string, Where: string) => (await Ask<{ id: string; title: string }>(`select id, title from ${Table} where community_id = $1 and title <> '' and ${Where} order by created_at limit 1`, [House!.id]))[0]!;
	const [Photo] = await Ask<{ id: string }>("select id from media where scope = 'community' and mime like 'image/%' and scope_id in (select community_id from memberships where user_id = 'demo-martin' and status = 'active') limit 1");
	const Media = `/api/media/${Photo!.id}`;
	const Pages = [
		{ Root: "/p", ...(await Find("posts", "category = 'general' and removed_at is null and deleted_at is null and publish_at <= now()")) },
		{ Root: "/events", ...(await Find("events", "visibility = 'community' and cancelled_at is null")) },
		{ Root: "/market", ...(await Find("listings", "status = 'available'")) },
	];
	const Desk = ["", "/members", "/invitations", "/moderation", "/announcements", "/analytics", "/settings", "/log", "/billing"].map((Path) => `/c/lipova-12/manage${Path}`);
	const Fetch = async (Page: Page, Path: string) => (await Page.request.get(Path, { maxRedirects: 0 })).status();

	for (const { Root, id: Id, title: Title } of Pages) {
		const Path = `${Root}/${Id}`;
		await Open(Member, Path);
		await expect(Member.getByRole("heading", { name: Title, level: 1 })).toBeVisible();
		await ExpectMissing(Outsider.Page, Path);
		expect(await (await Outsider.Page.request.get(Path)).text()).not.toContain(Title);
		await Visitor.goto(Path);
		await expect(Visitor).toHaveURL(/\/login\?next=/);
	}
	expect(await Fetch(Member, Media)).toBe(200);
	expect(await Fetch(Outsider.Page, Media)).toBe(404);
	expect(await Fetch(Visitor, Media)).toBe(404);
	for (const Path of Desk) {
		await Admin.goto(Path);
		await expect(Admin.getByRole("navigation", { name: "Administration" })).toBeVisible();
		await ExpectMissing(Outsider.Page, Path);
		await ExpectMissing(Member, Path);
	}
	expect(await Fetch(Outsider.Page, "/c/lipova-12/manage/export/members")).not.toBe(200);
	expect(await Fetch(Member, "/c/lipova-12/manage/export/members")).not.toBe(200);
});
