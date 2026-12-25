import { randomUUID } from "node:crypto";

import Stripe from "stripe";

import { PaidBase, WebhookSecret } from "./settings";
import { Open, expect, test } from "./support";

const Now = () => Math.floor(Date.now() / 1000);

async function Deliver(Type: string, Data: Record<string, unknown>, Created: number, Secret = WebhookSecret) {
	const Body = JSON.stringify({ id: `evt_${randomUUID()}`, object: "event", type: Type, created: Created, data: { object: Data } });
	const Answer = await fetch(`${PaidBase}/api/stripe`, { method: "POST", body: Body, headers: { "stripe-signature": Stripe.webhooks.generateTestHeaderString({ payload: Body, secret: Secret }) } });
	return Answer.status;
}

test("plans stay closed without payments, and a paid plan unlocks analytics until it ends", async ({ Town }) => {
	const Owner = await Town.Person("Olga Horná");
	const Home = await Town.Community("Platená", [[Owner, "owner"]]);
	const { Page } = Owner;
	const Billing = `/c/${Home.Slug}/manage/billing`;
	const Analytics = `/c/${Home.Slug}/manage/analytics`;

	await Open(Page, Billing);
	await expect(Page.getByText("Paid plans are not open yet")).toBeVisible();
	await expect(Page.getByRole("listitem").filter({ hasText: "Community Free" })).toContainText("Current plan");
	await expect(Page.getByRole("listitem").filter({ hasText: "Community Pro" })).toContainText("€19");
	await expect(Page.getByRole("button", { name: "Choose" })).toHaveCount(0);
	await Open(Page, Analytics);
	await expect(Page.getByRole("heading", { name: "See what works in your community" })).toBeVisible();

	const Created = Now();
	const Live = { id: `sub_${randomUUID()}`, object: "subscription", customer: `cus_${randomUUID()}`, status: "active", cancel_at_period_end: false, cancel_at: null, ended_at: null, metadata: { TargetKind: "community", TargetId: Home.Id }, items: { data: [{ id: `si_${randomUUID()}`, current_period_start: Created, current_period_end: Created + 30 * 86_400, price: { id: "price_pro_month", currency: "eur", unit_amount: 1900, recurring: { interval: "month" }, metadata: { App: "neighborly", Plan: "pro" } } }] } };
	expect(await Deliver("customer.subscription.created", Live, Created, "whsec_forged")).toBe(400);
	await Open(Page, Analytics);
	await expect(Page.getByRole("heading", { name: "See what works in your community" })).toBeVisible();

	expect(await Deliver("customer.subscription.created", Live, Created)).toBe(200);
	await Open(Page, Analytics);
	await expect(Page.getByRole("figure", { name: "Active people per week" })).toBeVisible();
	await Open(Page, Billing);
	const Current = Page.getByRole("region", { name: "Community Pro" });
	await expect(Current).toContainText("Active");
	await expect(Current).toContainText("Renews on");

	expect(await Deliver("customer.subscription.deleted", { ...Live, status: "canceled", ended_at: Created + 1 }, Created + 1)).toBe(200);
	await Open(Page, Analytics);
	await expect(Page.getByRole("heading", { name: "See what works in your community" })).toBeVisible();
	await Open(Page, Billing);
	await expect(Page.getByText(/Community Pro ended on .+ Nothing was deleted\./)).toBeVisible();
});
