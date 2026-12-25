import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";

import { Ask, Open, expect, test } from "./support";

type AxePage = ConstructorParameters<typeof AxeBuilder>[0]["page"];

async function Check(Page: Page, Paths: string[]) {
	for (const Path of Paths) {
		await Open(Page, Path);
		await expect(Page.getByRole("heading").first()).toBeVisible();
		const { violations: Found } = await new AxeBuilder({ page: Page as unknown as AxePage }).disableRules(["label-content-name-mismatch"]).analyze();
		const Serious = Found.filter((Item) => Item.impact === "serious" || Item.impact === "critical").map((Item) => `${Item.id}: ${Item.nodes.map((Node) => Node.target.join(" ")).join(", ")}`);
		expect.soft(Serious, Path).toEqual([]);
	}
}

test("public pages have no serious accessibility problems", async ({ Town }) => {
	await Check(await Town.Visitor(), ["/", "/pricing", "/explore", "/login", "/register", "/join"]);
});

test("everyday pages have no serious accessibility problems", async ({ Town }) => {
	const [Event] = await Ask<{ id: string }>("select e.id from events e join communities c on c.id = e.community_id where c.slug = 'lipova-12' and e.starts_at > now() and e.cancelled_at is null order by e.starts_at limit 1");
	const [Listing] = await Ask<{ id: string }>("select l.id from listings l join communities c on c.id = l.community_id where c.slug = 'lipova-12' and l.status = 'available' order by l.created_at limit 1");
	await Check(await Town.SignIn("martin@demo.neighborly.test"), ["/home", "/discover", "/events", `/events/${Event!.id}`, "/market", `/market/${Listing!.id}`, "/help", "/messages", "/notifications", "/create", "/c/lipova-12", "/settings"]);
});

test("administration pages have no serious accessibility problems", async ({ Town }) => {
	await Check(await Town.SignIn("lucia@demo.neighborly.test"), ["", "/members", "/invitations", "/moderation", "/announcements", "/settings", "/billing"].map((Path) => `/c/lipova-12/manage${Path}`));
});

test("the visible words of a control are part of its name", async ({ Town }) => {
	const Page = await Town.SignIn("martin@demo.neighborly.test");
	await Open(Page, "/home");
	await expect(Page.getByRole("article").first()).toBeVisible();
	const { violations: Found } = await new AxeBuilder({ page: Page as unknown as AxePage }).withRules(["label-content-name-mismatch"]).analyze();
	expect(Found.flatMap((Item) => Item.nodes.map((Node) => Node.html.slice(0, 160)))).toEqual([]);
});
