import { and, eq, like } from "drizzle-orm";
import Stripe from "stripe";
import { afterAll, beforeEach, describe, expect, it } from "vitest";

import { Db, Tables } from "@/server/db";
import { GetBusinessPlan, GetCommunityPlan, RequireEntitlement } from "@/server/plans";
import { CancelPlan, ChangePlan, GetBilling, OpenPortal, PreviewChange, ResumePlan, SetUpCatalog, StartCheckout, type BillingTarget } from "@/server/services/billing";
import type { Viewer } from "@/server/session";

import { MakeCommunity, MakeMember, MakeUser } from "../support/factory";
import { CloseBilling, Deliver, FakeStripe, MakeEvent, MakeInvoice, MakePrice, MakeSubscription, OpenBilling, Start, Unique } from "./stripe";

const Day = 86_400;
let Fake: FakeStripe;
let Admin: Viewer;
let CommunityId: string;
let Target: BillingTarget;

beforeEach(async () => {
	Fake = OpenBilling();
	const Community = await MakeCommunity();
	CommunityId = Community.Id;
	Admin = await MakeMember(CommunityId, "owner");
	Target = { Kind: "community", Id: CommunityId };
});
afterAll(CloseBilling);

async function Read(Id = CommunityId) {
	const [Row] = await Db.select().from(Tables.Subscriptions).where(eq(Tables.Subscriptions.CommunityId, Id));
	return Row;
}
const PlanNow = async (Id = CommunityId) => (await GetCommunityPlan(Id)).Plan;

async function Activate(Overrides = {}) {
	const Live = MakeSubscription(Target, Overrides);
	Fake.Subscriptions.set(Live.id, Live);
	expect((await Deliver(MakeEvent("customer.subscription.created", Live))).status).toBe(200);
	return Live;
}

describe("checkout", () => {
	it("asks Stripe for the listed price with tax and tax id collection, and grants nothing yet", async () => {
		expect(await StartCheckout(Admin, Target, { Plan: "pro", Interval: "year" })).toEqual({ Url: "https://checkout.stripe.test/pay" });
		const Input = Fake.Last("checkout.create");
		expect(Input).toMatchObject({ mode: "subscription", line_items: [{ price: "price_pro_year", quantity: 1 }], automatic_tax: { enabled: true }, tax_id_collection: { enabled: true }, subscription_data: { metadata: { TargetKind: "community", TargetId: CommunityId } } });
		expect(await PlanNow()).toBe("free");
		expect((await GetBilling(Admin, Target)).Subscription).toBeNull();
	});

	it("reuses the customer and expires an older open checkout", async () => {
		await StartCheckout(Admin, Target, { Plan: "pro", Interval: "month" });
		Fake.OpenSessions = [{ id: "cs_old" }];
		await StartCheckout(Admin, Target, { Plan: "plus", Interval: "month" });
		expect(Fake.Calls.filter((Call) => Call.Name === "customers.create")).toHaveLength(1);
		expect(Fake.Last("checkout.expire")).toBe("cs_old");
	});

	it("refuses everyone who is not an administrator", async () => {
		const Outsider = await MakeUser();
		const Resident = await MakeMember(CommunityId);
		const Moderator = await MakeMember(CommunityId, "moderator");
		for (const Person of [Outsider, Resident, Moderator]) {
			await expect(StartCheckout(Person, Target, { Plan: "pro", Interval: "month" })).rejects.toMatchObject({ Code: "forbidden" });
			await expect(GetBilling(Person, Target)).rejects.toMatchObject({ Code: "forbidden" });
			await expect(CancelPlan(Person, Target)).rejects.toMatchObject({ Code: "forbidden" });
			await expect(OpenPortal(Person, Target)).rejects.toMatchObject({ Code: "forbidden" });
		}
		expect(Fake.Calls).toHaveLength(0);
	});

	it("refuses tampered plans, plans of another kind, and a price that differs from the page", async () => {
		await expect(StartCheckout(Admin, Target, { Plan: "free" as "pro", Interval: "month" })).rejects.toThrow();
		await expect(StartCheckout(Admin, Target, { Plan: "municipal" as "pro", Interval: "month" })).rejects.toThrow();
		await expect(StartCheckout(Admin, Target, { Plan: "organization", Interval: "month" })).rejects.toThrow("Choose a plan.");
		await expect(StartCheckout(Admin, Target, { Plan: "pro", Interval: "week" as "month" })).rejects.toThrow();
		Fake.Prices = [MakePrice("pro", "month", { unit_amount: 9900 })];
		await expect(StartCheckout(Admin, Target, { Plan: "pro", Interval: "month" })).rejects.toThrow("Nothing was charged");
		expect(Fake.Last("checkout.create")).toBeUndefined();
	});

	it("does not sell a second subscription", async () => {
		await Activate();
		await expect(StartCheckout(Admin, Target, { Plan: "plus", Interval: "month" })).rejects.toMatchObject({ Code: "conflict" });
	});

	it("blocks a suspended administrator from buying but not from cancelling", async () => {
		await Activate();
		const Suspended = { ...Admin, SuspendedUntil: new Date(Date.now() + 1e9) };
		await expect(ChangePlan(Suspended, Target, { Plan: "plus", Interval: "month" })).rejects.toMatchObject({ Code: "forbidden" });
		await CancelPlan(Suspended, Target);
		expect(Fake.Last("subscriptions.update")).toEqual({ cancel_at_period_end: true });
	});

	it("only lets the owner pay for a business", async () => {
		const [Business] = await Db.insert(Tables.Businesses).values({ Slug: Unique("shop"), Name: "Shop", Category: "food", OwnerId: Admin.Id }).returning();
		const Shop: BillingTarget = { Kind: "business", Id: Business!.Id };
		await expect(StartCheckout(await MakeUser(), Shop, { Plan: "business_pro", Interval: "month" })).rejects.toMatchObject({ Code: "forbidden" });
		await expect(StartCheckout(Admin, Shop, { Plan: "plus", Interval: "month" })).rejects.toThrow("Choose a plan.");
		await StartCheckout(Admin, Shop, { Plan: "business_pro", Interval: "month" });
		await Deliver(MakeEvent("customer.subscription.created", MakeSubscription(Shop, { Plan: "business_pro" })));
		expect((await GetBusinessPlan(Business!.Id)).Plan).toBe("business_pro");
	});
});

describe("webhook", () => {
	it("activates only after a verified event, and tells the administrators", async () => {
		await expect(RequireEntitlement(CommunityId, "Exports")).rejects.toMatchObject({ Code: "upgrade_required" });
		const Live = await Activate();
		expect(await PlanNow()).toBe("pro");
		await RequireEntitlement(CommunityId, "Exports");
		expect(await Read()).toMatchObject({ StripeSubscriptionId: Live.id, Status: "active", Interval: "month" });
		const Notices = await Db.select().from(Tables.Notifications).where(eq(Tables.Notifications.UserId, Admin.Id));
		expect(Notices.map((Row) => Row.Template)).toContain("{plan} is active for {name}");
	});

	it("activates from a completed checkout by reading the subscription from Stripe", async () => {
		const Live = MakeSubscription(Target, { Plan: "plus" });
		Fake.Subscriptions.set(Live.id, Live);
		await Deliver(MakeEvent("checkout.session.completed", { id: "cs_1", object: "checkout.session", mode: "subscription", subscription: Live.id }));
		expect(await PlanNow()).toBe("plus");
	});

	it("rejects a wrong signature, a changed body, an old timestamp, and a missing header", async () => {
		const Event = MakeEvent("customer.subscription.created", MakeSubscription(Target));
		expect((await Deliver(Event, { Secret: "whsec_other" })).status).toBe(400);
		expect((await Deliver(Event, { Tamper: (Body) => Body.replace("\"Plan\":\"pro\"", "\"Plan\":\"plus\"") })).status).toBe(400);
		const { POST } = await import("@/app/api/stripe/route");
		const Body = JSON.stringify(Event);
		expect((await POST(new Request("http://localhost/api/stripe", { method: "POST", body: Body }))).status).toBe(400);
		const Old = Stripe.webhooks.generateTestHeaderString({ payload: Body, secret: "whsec_test_secret", timestamp: Start - 3600 });
		expect((await POST(new Request("http://localhost/api/stripe", { method: "POST", body: Body, headers: { "stripe-signature": Old } }))).status).toBe(400);
		expect(await PlanNow()).toBe("free");
		expect(await Db.select().from(Tables.WebhookEvents).where(eq(Tables.WebhookEvents.Id, Event.id))).toHaveLength(0);
	});

	it("applies a replayed event once, also when copies arrive together", async () => {
		const Live = MakeSubscription(Target);
		const Event = MakeEvent("customer.subscription.created", Live);
		const Outcomes = await Promise.all(Array.from({ length: 5 }, () => Deliver(Event)));
		expect(Outcomes.every((Item) => Item.status === 200)).toBe(true);
		const Invoice = MakeEvent("invoice.paid", MakeInvoice(Live));
		await Promise.all([Deliver(Invoice), Deliver(Invoice), Deliver(Invoice)]);
		const Row = (await Read())!;
		expect(await Db.select().from(Tables.Payments).where(eq(Tables.Payments.SubscriptionId, Row.Id))).toHaveLength(1);
		expect(await Db.select().from(Tables.AuditLogs).where(and(eq(Tables.AuditLogs.CommunityId, CommunityId), eq(Tables.AuditLogs.Action, "subscription.activated")))).toHaveLength(1);
	});

	it("ignores events that arrive out of order", async () => {
		const Live = await Activate();
		await Deliver(MakeEvent("customer.subscription.updated", { ...Live, items: { data: [{ ...Live.items.data[0]!, price: MakePrice("plus", "month") }] } }, Start + 100));
		await Deliver(MakeEvent("customer.subscription.updated", Live, Start + 50));
		expect(await PlanNow()).toBe("plus");
		await Deliver(MakeEvent("customer.subscription.deleted", { ...Live, status: "canceled", ended_at: Start + 200 }, Start + 200));
		await Deliver(MakeEvent("customer.subscription.updated", Live, Start + 200));
		await Deliver(MakeEvent("customer.subscription.updated", Live, Start + 300));
		expect(await PlanNow()).toBe("free");
	});

	it("does not let a late created event undo an activation in the same second", async () => {
		const Live = MakeSubscription(Target);
		await Deliver(MakeEvent("customer.subscription.updated", Live));
		await Deliver(MakeEvent("customer.subscription.created", { ...Live, status: "incomplete" }));
		await Deliver(MakeEvent("customer.subscription.updated", { ...Live, status: "incomplete" }));
		expect(await PlanNow()).toBe("pro");
	});

	it("keeps access for 14 days after a failed renewal, then switches off, and recovers", async () => {
		const Live = await Activate({ PeriodStart: Start - 30 * Day, PeriodEnd: Start });
		const Renewed = { ...Live, status: "past_due", items: { data: [{ ...Live.items.data[0]!, current_period_start: Start, current_period_end: Start + 30 * Day }] } };
		await Deliver(MakeEvent("customer.subscription.updated", Renewed, Start + 10));
		const Invoice = MakeInvoice(Live);
		await Deliver(MakeEvent("invoice.payment_failed", Invoice, Start + 11));
		expect(await PlanNow()).toBe("pro");
		const Billing = await GetBilling(Admin, Target);
		expect(Billing.Subscription!.GraceEndsAt!.getTime()).toBe((Start + 14 * Day) * 1000);
		expect(Billing.Invoices[0]).toMatchObject({ Status: "failed", AmountCents: 1900 });
		const Mails = await Db.select().from(Tables.EmailOutbox).where(eq(Tables.EmailOutbox.ToAddress, Admin.Email));
		expect(Mails.filter((Mail) => Mail.Subject.includes("did not go through"))).toHaveLength(1);

		await Db.update(Tables.Subscriptions).set({ CurrentPeriodEnd: new Date(Date.now() - 15 * Day * 1000) }).where(eq(Tables.Subscriptions.CommunityId, CommunityId));
		expect(await PlanNow()).toBe("free");

		await Deliver(MakeEvent("invoice.paid", Invoice, Start + 500));
		expect(await PlanNow()).toBe("free");
		await Deliver(MakeEvent("customer.subscription.updated", { ...Renewed, status: "active" }, Start + 501));
		expect(await PlanNow()).toBe("pro");
		await Deliver(MakeEvent("invoice.payment_failed", Invoice, Start + 20));
		expect((await GetBilling(Admin, Target)).Invoices).toHaveLength(1);
		expect((await GetBilling(Admin, Target)).Invoices[0]!.Status).toBe("paid");
	});

	it("keeps access until the end of a cancelled period, then ends and can be bought again", async () => {
		const Live = await Activate();
		await CancelPlan(Admin, Target);
		expect((await Read())!.CancelAtPeriodEnd).toBe(false);
		await Deliver(MakeEvent("customer.subscription.updated", { ...Live, cancel_at_period_end: true }, Start + 10));
		expect((await GetBilling(Admin, Target)).Subscription).toMatchObject({ CancelAtPeriodEnd: true, Status: "active" });
		expect(await PlanNow()).toBe("pro");
		await ResumePlan(Admin, Target);
		expect(Fake.Last("subscriptions.update")).toEqual({ cancel_at_period_end: false });
		await Deliver(MakeEvent("customer.subscription.deleted", { ...Live, status: "canceled", ended_at: Start + 20 }, Start + 20));
		expect(await PlanNow()).toBe("free");
		expect(await Db.select().from(Tables.EmailOutbox).where(and(eq(Tables.EmailOutbox.ToAddress, Admin.Email), like(Tables.EmailOutbox.Subject, "%has ended")))).toHaveLength(1);
		Fake.Subscriptions.clear();
		await StartCheckout(Admin, Target, { Plan: "plus", Interval: "month" });
		await Deliver(MakeEvent("customer.subscription.created", MakeSubscription(Target, { Plan: "plus" }), Start + 60));
		expect(await PlanNow()).toBe("plus");
		await Deliver(MakeEvent("customer.subscription.updated", Live, Start + 70));
		expect((await Read())!.StripeSubscriptionId).not.toBe(Live.id);
	});

	it("stops when a period ends without any news from Stripe", async () => {
		await Activate({ PeriodStart: Start - 40 * Day, PeriodEnd: Start - 4 * Day });
		expect(await PlanNow()).toBe("free");
	});

	it("takes the plan from the price, never from the subscription's own text", async () => {
		await Activate({ metadata: { TargetKind: "community", TargetId: CommunityId, Plan: "organization" } });
		expect(await PlanNow()).toBe("pro");
	});

	it("refuses a price for another kind of customer, an unknown price, and a second subscription", async () => {
		await Deliver(MakeEvent("customer.subscription.created", MakeSubscription(Target, { Plan: "business_pro" })));
		await Deliver(MakeEvent("customer.subscription.created", MakeSubscription(Target, { Price: { id: "price_x", metadata: {}, recurring: { interval: "month" } } })));
		expect(await PlanNow()).toBe("free");
		const Live = await Activate();
		const Second = MakeEvent("customer.subscription.created", MakeSubscription(Target, { Plan: "plus" }), Start + 5);
		expect((await Deliver(Second)).status).toBe(200);
		expect((await Read())!.StripeSubscriptionId).toBe(Live.id);
		const [Logged] = await Db.select().from(Tables.WebhookEvents).where(eq(Tables.WebhookEvents.Id, Second.id));
		expect(Logged!.Error).toContain("second subscription");
	});

	it("ignores unrelated subscriptions and event types", async () => {
		const Foreign = { ...MakeSubscription(Target), metadata: {} };
		expect((await Deliver(MakeEvent("customer.subscription.created", Foreign))).status).toBe(200);
		expect((await Deliver(MakeEvent("customer.created", { id: "cus_1", object: "customer" }))).status).toBe(200);
		expect(await Read()).toBeUndefined();
	});

	it("asks Stripe to retry an invoice that came before its subscription", async () => {
		const Live = MakeSubscription(Target);
		const Early = MakeEvent("invoice.paid", MakeInvoice(Live));
		expect((await Deliver(Early)).status).toBe(500);
		await Deliver(MakeEvent("customer.subscription.created", Live));
		expect((await Deliver(Early)).status).toBe(200);
		expect((await GetBilling(Admin, Target)).Invoices).toHaveLength(1);
		const [Logged] = await Db.select().from(Tables.WebhookEvents).where(eq(Tables.WebhookEvents.Id, Early.id));
		expect(Logged!.ProcessedAt).not.toBeNull();
		expect(Logged!.Error).toBeNull();
	});

	it("accepts a municipal contract made in Stripe", async () => {
		await Activate({ Plan: "municipal", Interval: "year" });
		expect(await PlanNow()).toBe("municipal");
	});
});

describe("changing a plan", () => {
	it("charges an upgrade now and credits a downgrade, without touching entitlements", async () => {
		await Activate();
		expect(await PreviewChange(Admin, Target, { Plan: "plus", Interval: "month" })).toEqual({ IsUpgrade: true, DueCents: 1234 });
		await ChangePlan(Admin, Target, { Plan: "plus", Interval: "month" });
		expect(Fake.Last("subscriptions.update")).toMatchObject({ items: [{ price: "price_plus_month" }], proration_behavior: "always_invoice", payment_behavior: "error_if_incomplete" });
		expect(await PlanNow()).toBe("pro");
		await Db.update(Tables.Subscriptions).set({ Plan: "plus" }).where(eq(Tables.Subscriptions.CommunityId, CommunityId));
		expect(await PreviewChange(Admin, Target, { Plan: "pro", Interval: "month" })).toEqual({ IsUpgrade: false, DueCents: 0 });
		await ChangePlan(Admin, Target, { Plan: "pro", Interval: "month" });
		expect(Fake.Last("subscriptions.update")).toMatchObject({ proration_behavior: "create_prorations" });
	});

	it("explains a declined card and keeps the plan", async () => {
		await Activate();
		Fake.NextError = new Stripe.errors.StripeCardError({ type: "card_error", message: "Declined" } as never);
		await expect(ChangePlan(Admin, Target, { Plan: "plus", Interval: "month" })).rejects.toThrow("The payment did not go through");
		expect(await PlanNow()).toBe("pro");
	});

	it("refuses the same plan and a change while a payment is failing", async () => {
		const Live = await Activate();
		await expect(ChangePlan(Admin, Target, { Plan: "pro", Interval: "month" })).rejects.toMatchObject({ Code: "conflict" });
		await Deliver(MakeEvent("customer.subscription.updated", { ...Live, status: "past_due" }, Start + 5));
		await expect(ChangePlan(Admin, Target, { Plan: "plus", Interval: "month" })).rejects.toThrow("Fix the failed payment first");
	});

	it("opens the customer portal with our own settings", async () => {
		await Activate();
		Fake.Portals = [{ id: "bpc_other", metadata: {} }, { id: "bpc_ours", metadata: { App: "neighborly" } }];
		expect(await OpenPortal(Admin, Target)).toEqual({ Url: "https://billing.stripe.test/session" });
		expect(Fake.Last("portal.create")).toMatchObject({ configuration: "bpc_ours" });
	});
});

describe("setup", () => {
	it("creates the catalog once and replaces only a changed price", async () => {
		Fake.Prices = [];
		await SetUpCatalog(Fake as unknown as Stripe);
		expect([Fake.Products.length, Fake.Prices.length, Fake.Portals.length]).toEqual([4, 8, 1]);
		const Again = await SetUpCatalog(Fake as unknown as Stripe);
		expect(Again.every((Line) => Line.startsWith("Kept"))).toBe(true);
		Fake.Prices.find((Row) => Row.lookup_key === "pro_month")!.unit_amount = 1500;
		expect((await SetUpCatalog(Fake as unknown as Stripe)).filter((Line) => Line.startsWith("Replaced"))).toEqual(["Replaced price pro_month: 19.00 EUR"]);
		expect([Fake.Products.length, Fake.Prices.length]).toEqual([4, 9]);
	});

	it("says plans are closed without Stripe keys", async () => {
		CloseBilling();
		expect((await GetBilling(Admin, Target)).IsOpen).toBe(false);
		await expect(StartCheckout(Admin, Target, { Plan: "pro", Interval: "month" })).rejects.toThrow("Paid plans are not open yet.");
		expect((await Deliver(MakeEvent("customer.subscription.created", MakeSubscription(Target)))).status).toBe(503);
		expect(await PlanNow()).toBe("free");
	});
});
