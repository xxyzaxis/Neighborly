import Stripe from "stripe";

import { PriceCents, UseStripe } from "@/server/services/billing";
import { Env } from "@/server/env";

type Json = Record<string, any>;
export const Secret = "whsec_test_secret";

export function MakePrice(Plan: string, Interval: "month" | "year", Overrides: Json = {}) {
	return { id: `price_${Plan}_${Interval}`, currency: "eur", unit_amount: Plan === "municipal" ? 250000 : PriceCents(Plan as "pro", Interval), lookup_key: `${Plan}_${Interval}`, recurring: { interval: Interval }, metadata: { App: "neighborly", Plan }, ...Overrides };
}

export class FakeStripe {
	Calls: { Name: string; Input: any }[] = [];
	Subscriptions = new Map<string, Json>();
	Prices = (["pro", "plus", "organization", "business_pro"] as const).flatMap((Plan) => [MakePrice(Plan, "month"), MakePrice(Plan, "year")]) as Json[];
	OpenSessions: Json[] = [];
	Products: Json[] = [];
	Portals: Json[] = [];
	NextError: Error | null = null;
	webhooks = Stripe.webhooks;
	#Count = 0;

	#Log(Name: string, Input: unknown) {
		this.Calls.push({ Name, Input });
		if (this.NextError) {
			const Failure = this.NextError;
			this.NextError = null;
			throw Failure;
		}
	}
	#Id(Prefix: string) {
		return `${Prefix}_${++this.#Count}_${Math.random().toString(36).slice(2)}`;
	}
	#List(Data: Json[]) {
		return Object.assign(Promise.resolve({ data: Data }), { async *[Symbol.asyncIterator]() { yield* Data; } });
	}

	customers = { create: async (Input: Json) => (this.#Log("customers.create", Input), { id: this.#Id("cus") }) };
	products = {
		list: () => this.#List(this.Products),
		create: async (Input: Json) => {
			this.#Log("products.create", Input);
			const Made = { id: this.#Id("prod"), ...Input };
			this.Products.push(Made);
			return Made;
		},
	};
	prices = {
		list: async (Input: Json) => ({ data: this.Prices.filter((Row) => Input.lookup_keys.includes(Row.lookup_key)) }),
		create: async (Input: Json) => {
			this.#Log("prices.create", Input);
			for (const Row of this.Prices) if (Row.lookup_key === Input.lookup_key) Row.lookup_key = null;
			const Made = { id: this.#Id("price"), ...Input };
			this.Prices.push(Made);
			return Made;
		},
	};
	subscriptions = {
		list: async (Input: Json) => ({ data: [...this.Subscriptions.values()].filter((Row) => Row.customer === Input.customer) }),
		retrieve: async (Id: string) => this.Subscriptions.get(Id)!,
		update: async (Id: string, Input: Json) => (this.#Log("subscriptions.update", Input), Object.assign(this.Subscriptions.get(Id)!, Input.cancel_at_period_end === undefined ? {} : { cancel_at_period_end: Input.cancel_at_period_end })),
	};
	invoices = { createPreview: async (Input: Json) => (this.#Log("invoices.createPreview", Input), { amount_due: 1234 }) };
	checkout = {
		sessions: {
			list: async () => ({ data: this.OpenSessions }),
			expire: async (Id: string) => void this.#Log("checkout.expire", Id),
			create: async (Input: Json) => (this.#Log("checkout.create", Input), { id: this.#Id("cs"), url: "https://checkout.stripe.test/pay" }),
		},
	};
	billingPortal = {
		configurations: { list: async () => ({ data: this.Portals }), create: async (Input: Json) => (this.#Log("portal.configure", Input), this.Portals.push({ id: this.#Id("bpc"), ...Input })) },
		sessions: { create: async (Input: Json) => (this.#Log("portal.create", Input), { url: "https://billing.stripe.test/session" }) },
	};

	Last(Name: string) {
		return this.Calls.findLast((Call) => Call.Name === Name)?.Input;
	}
}

export function OpenBilling() {
	const Fake = new FakeStripe();
	Object.assign(Env, { STRIPE_SECRET_KEY: "sk_test_x", STRIPE_WEBHOOK_SECRET: Secret });
	UseStripe(Fake as unknown as Stripe);
	return Fake;
}

export function CloseBilling() {
	Object.assign(Env, { STRIPE_SECRET_KEY: undefined, STRIPE_WEBHOOK_SECRET: undefined });
	UseStripe(null);
}

let Sequence = 0;
export const Start = Math.floor(Date.now() / 1000);

export function Unique(Prefix: string) {
	return `${Prefix}_${Date.now().toString(36)}${Sequence++}`;
}

export function MakeSubscription(Target: { Kind: string; Id: string }, Overrides: Json = {}) {
	const { Plan = "pro", Interval = "month", PeriodStart = Start, PeriodEnd = Start + 30 * 86_400, Price, ...Rest } = Overrides;
	return { id: Unique("sub"), object: "subscription", customer: Unique("cus"), status: "active", cancel_at_period_end: false, cancel_at: null, ended_at: null, metadata: { TargetKind: Target.Kind, TargetId: Target.Id }, items: { data: [{ id: Unique("si"), current_period_start: PeriodStart, current_period_end: PeriodEnd, price: Price ?? MakePrice(Plan, Interval) }] }, ...Rest };
}

export function MakeInvoice(Live: Json, Overrides: Json = {}) {
	return { id: Unique("in"), object: "invoice", customer: Live.customer, currency: "eur", amount_paid: 1900, amount_due: 1900, attempt_count: 1, created: Start, hosted_invoice_url: "https://invoice.stripe.test/i", parent: { type: "subscription_details", subscription_details: { subscription: Live.id, metadata: Live.metadata } }, ...Overrides };
}

export function MakeEvent(Type: string, Data: Json, Created = Start) {
	return { id: Unique("evt"), object: "event", type: Type, created: Created, api_version: "2026-12-16.endive", data: { object: Data } };
}

export async function Deliver(Event: Json, Options: { Secret?: string; Tamper?: (Body: string) => string } = {}) {
	const { POST } = await import("@/app/api/stripe/route");
	const Body = JSON.stringify(Event);
	const Signature = Stripe.webhooks.generateTestHeaderString({ payload: Body, secret: Options.Secret ?? Secret });
	return POST(new Request("http://localhost/api/stripe", { method: "POST", body: Options.Tamper ? Options.Tamper(Body) : Body, headers: { "stripe-signature": Signature } }));
}
