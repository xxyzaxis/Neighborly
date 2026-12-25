import "server-only";

import { and, desc, eq, inArray, isNull, or, sql } from "drizzle-orm";
import Stripe from "stripe";
import { z } from "zod";

import { BusinessPlans, CommunityPlans } from "@/lib/plans";

import { Audit } from "../audit";
import { Db, Tables, type Executor, type Transaction } from "../db";
import { QueueEmail } from "../email";
import { Env } from "../env";
import { AppError } from "../errors";
import { Notify } from "../notify";
import { LogError } from "../observability";
import { RequireGoodStanding, RequireMember } from "../permissions";
import { GetCommunityPlan, IsLive } from "../plans";
import { RateLimit } from "../ratelimit";
import type { Viewer } from "../session";
import { GetPilotState } from "./pilots";

export type PaidPlan = "pro" | "plus" | "organization" | "business_pro";
export type Interval = "month" | "year";
export type BillingTarget = { Kind: "community" | "business" | "organization"; Id: string };
type Choice = { Plan: PaidPlan; Interval: Interval };
type Row = typeof Tables.Subscriptions.$inferSelect;

export const PlansFor: Record<BillingTarget["Kind"], PaidPlan[]> = { community: ["pro", "plus"], business: ["business_pro"], organization: ["organization"] };
const PlansOnContract: Record<BillingTarget["Kind"], string[]> = { community: ["municipal"], business: [], organization: ["municipal"] };
const ChoiceSchema = z.object({ Plan: z.enum(["pro", "plus", "organization", "business_pro"], "Choose a plan."), Interval: z.enum(["month", "year"], "Choose monthly or yearly billing.") });
export const TargetSchema = z.object({ Kind: z.enum(["community", "business", "organization"]), Id: z.uuid() });

let Client: Stripe | null = null;

export function UseStripe(Replacement: Stripe | null) {
	Client = Replacement;
}

export function IsBillingOpen() {
	return Boolean(Env.STRIPE_SECRET_KEY && Env.STRIPE_WEBHOOK_SECRET);
}

function GetStripe() {
	if (!IsBillingOpen()) throw new AppError("Paid plans are not open yet.", "conflict");
	Client ??= new Stripe(Env.STRIPE_SECRET_KEY!, { maxNetworkRetries: 2, timeout: 20_000, appInfo: { name: "Neighborly" } });
	return Client;
}

async function AskStripe<Data>(Work: () => Promise<Data>): Promise<Data> {
	try {
		return await Work();
	} catch (Caught) {
		if (!(Caught instanceof Stripe.errors.StripeError)) throw Caught;
		if (Caught instanceof Stripe.errors.StripeCardError || Caught.statusCode === 402) throw new AppError("The payment did not go through, so nothing changed. Check the payment method and try again.", "conflict");
		await LogError("stripe", new Error(`${Caught.type} ${Caught.code ?? ""}`.trim()));
		throw new AppError("The payment service did not accept that. Nothing changed. Try again in a moment.", "conflict");
	}
}

export function PlanDetails(Plan: string) {
	return Plan in CommunityPlans ? CommunityPlans[Plan as keyof typeof CommunityPlans] : Plan in BusinessPlans ? BusinessPlans[Plan as keyof typeof BusinessPlans] : null;
}

export function MonthlyCents(Plan: string, Term: string) {
	const Details = PlanDetails(Plan);
	return Term === "year" ? Math.round((Details?.YearCents ?? 0) / 12) : (Details?.MonthCents ?? 0);
}

export function PriceCents(Plan: PaidPlan, Term: Interval) {
	const Details = PlanDetails(Plan)!;
	return (Term === "year" ? Details.YearCents : Details.MonthCents)!;
}

export async function DescribeTarget(Target: BillingTarget, Connection: Executor = Db) {
	if (Target.Kind === "community") {
		const [Found] = await Connection.select({ Name: Tables.Communities.Name, Slug: Tables.Communities.Slug }).from(Tables.Communities).where(and(eq(Tables.Communities.Id, Target.Id), isNull(Tables.Communities.DeletedAt)));
		return Found ? { Name: Found.Name, Href: `/c/${Found.Slug}/manage/billing` } : null;
	}
	if (Target.Kind === "business") {
		const [Found] = await Connection.select({ Name: Tables.Businesses.Name, Slug: Tables.Businesses.Slug }).from(Tables.Businesses).where(and(eq(Tables.Businesses.Id, Target.Id), isNull(Tables.Businesses.RemovedAt)));
		return Found ? { Name: Found.Name, Href: `/directory/${Found.Slug}/manage/billing` } : null;
	}
	const [Found] = await Connection.select({ Name: Tables.Organizations.Name, Slug: Tables.Organizations.Slug }).from(Tables.Organizations).where(eq(Tables.Organizations.Id, Target.Id));
	return Found ? { Name: Found.Name, Href: `/organizations/${Found.Slug}/billing` } : null;
}

export async function RequirePayer(Actor: Viewer, Input: BillingTarget) {
	const Target = TargetSchema.parse(Input);
	const About = await DescribeTarget(Target);
	if (!About) throw new AppError("Not found.", "not_found");
	if (Target.Kind === "community") await RequireMember(Actor, Target.Id, "admin");
	else if (Target.Kind === "business") {
		const [Owned] = await Db.select({ Id: Tables.Businesses.Id }).from(Tables.Businesses).where(and(eq(Tables.Businesses.Id, Target.Id), eq(Tables.Businesses.OwnerId, Actor.Id)));
		if (!Owned) throw new AppError("You do not have permission to do that.", "forbidden");
	} else {
		const [Seat] = await Db.select({ Role: Tables.OrganizationMembers.Role }).from(Tables.OrganizationMembers).where(and(eq(Tables.OrganizationMembers.OrganizationId, Target.Id), eq(Tables.OrganizationMembers.UserId, Actor.Id)));
		if (!Seat) throw new AppError("Not found.", "not_found");
		if (Seat.Role !== "admin" && Seat.Role !== "owner") throw new AppError("You do not have permission to do that.", "forbidden");
	}
	return { Target, About };
}

function TargetColumn(Target: BillingTarget) {
	return Target.Kind === "community" ? Tables.Subscriptions.CommunityId : Target.Kind === "business" ? Tables.Subscriptions.BusinessId : Tables.Subscriptions.OrganizationId;
}

export function TargetValues(Target: BillingTarget) {
	return Target.Kind === "community" ? { CommunityId: Target.Id } : Target.Kind === "business" ? { BusinessId: Target.Id } : { OrganizationId: Target.Id };
}

export function TargetOf(Found: Pick<Row, "CommunityId" | "BusinessId" | "OrganizationId">): BillingTarget {
	if (Found.CommunityId) return { Kind: "community", Id: Found.CommunityId };
	return Found.BusinessId ? { Kind: "business", Id: Found.BusinessId } : { Kind: "organization", Id: Found.OrganizationId! };
}

async function FindSubscription(Target: BillingTarget) {
	const [Found] = await Db.select().from(Tables.Subscriptions).where(eq(TargetColumn(Target), Target.Id));
	return Found ?? null;
}

function IsRunning(Found: Row | null) {
	return Boolean(Found?.StripeSubscriptionId) && ["active", "trialing", "past_due", "unpaid"].includes(Found!.Status);
}

async function FindCover(Target: BillingTarget) {
	if (Target.Kind !== "community") return null;
	const [Parent] = await Db.select({ Name: Tables.Organizations.Name }).from(Tables.Communities).innerJoin(Tables.Organizations, eq(Tables.Organizations.Id, Tables.Communities.OrganizationId)).where(eq(Tables.Communities.Id, Target.Id));
	const { Plan, PilotUntil } = await GetCommunityPlan(Target.Id);
	return Parent && (Plan === "organization" || Plan === "municipal") ? { Name: Parent.Name, Plan, PilotUntil } : null;
}

export async function GetBilling(Actor: Viewer, Input: BillingTarget) {
	const { Target, About } = await RequirePayer(Actor, Input);
	const Found = await FindSubscription(Target);
	const Invoices = Found ? await Db.select({ Id: Tables.Payments.Id, AmountCents: Tables.Payments.AmountCents, Currency: Tables.Payments.Currency, Status: Tables.Payments.Status, InvoiceUrl: Tables.Payments.InvoiceUrl, CreatedAt: Tables.Payments.CreatedAt }).from(Tables.Payments).where(eq(Tables.Payments.SubscriptionId, Found.Id)).orderBy(desc(Tables.Payments.CreatedAt)).limit(24) : [];
	const IsShown = Found && Found.Status !== "incomplete";
	const Cover = Found?.Plan === "municipal" ? null : await FindCover(Target);
	const { Pilot, Request, Ended } = await GetPilotState(Target);
	const IsPaid = Found !== null && IsLive(Found);
	return {
		IsOpen: IsBillingOpen(),
		Name: About.Name,
		Href: About.Href,
		Subscription: IsShown ? { Plan: Found.Plan, Interval: Found.Interval as Interval, Status: Found.Status, CurrentPeriodEnd: Found.CurrentPeriodEnd, GraceEndsAt: Found.Status === "past_due" && Found.CurrentPeriodEnd ? new Date(Found.CurrentPeriodEnd.getTime() + 14 * 86_400_000) : null, CancelAtPeriodEnd: Found.CancelAtPeriodEnd, IsManaged: IsRunning(Found) } : null,
		CoveredBy: Cover?.Name ?? null,
		CoverPilotUntil: Cover?.PilotUntil ?? null,
		Pilot: IsPaid ? null : Pilot,
		PilotEnded: IsPaid ? null : Ended,
		PilotRequest: Request,
		CanAskForPilot: !IsBillingOpen() && !IsPaid && !Pilot && !Cover && Request?.Status !== "pending",
		CoverPlan: Cover?.Plan ?? ("organization" as const),
		HasCustomer: Boolean(Found?.StripeCustomerId),
		Invoices,
	};
}

async function FindPrice(Wanted: Choice) {
	const Found = await GetStripe().prices.list({ lookup_keys: [`${Wanted.Plan}_${Wanted.Interval}`], active: true, limit: 1 });
	const Price = Found.data[0];
	if (!Price || Price.unit_amount !== PriceCents(Wanted.Plan, Wanted.Interval) || Price.currency !== "eur") {
		await LogError("stripe", new Error(`Price ${Wanted.Plan}_${Wanted.Interval} is missing or does not match src/lib/plans.ts. Run scripts/stripe-setup.ts`));
		throw new AppError("This plan cannot be bought right now. Nothing was charged.", "conflict");
	}
	return Price;
}

export async function StartCheckout(Actor: Viewer, Input: BillingTarget, Wanted: Choice) {
	RequireGoodStanding(Actor);
	const { Target, About } = await RequirePayer(Actor, Input);
	const Chosen = ChoiceSchema.parse(Wanted);
	if (!PlansFor[Target.Kind].includes(Chosen.Plan)) throw new AppError("Choose a plan.");
	if (await FindCover(Target).then((Cover) => Cover && !Cover.PilotUntil)) throw new AppError("The organization's plan already covers this community. You do not need another one.", "conflict");
	const Api = GetStripe();
	await RateLimit(`checkout:${Actor.Id}`, 20, 3600);
	await Db.insert(Tables.Subscriptions).values({ ...TargetValues(Target), Plan: Chosen.Plan, Interval: Chosen.Interval, BilledBy: Actor.Id }).onConflictDoNothing();
	const Found = (await FindSubscription(Target))!;
	if (IsRunning(Found)) throw new AppError("There is already a subscription. Change the plan instead.", "conflict");
	const Url = await AskStripe(async () => {
		const Price = await FindPrice(Chosen);
		const Metadata = { TargetKind: Target.Kind, TargetId: Target.Id, ActorId: Actor.Id };
		const CustomerId = Found.StripeCustomerId ?? (await Api.customers.create({ email: Actor.Email, name: About.Name, metadata: Metadata, preferred_locales: [Actor.Language] }, { idempotencyKey: `customer:${Found.Id}:${Actor.Id}` })).id;
		if (!Found.StripeCustomerId) await Db.update(Tables.Subscriptions).set({ StripeCustomerId: CustomerId, UpdatedAt: new Date() }).where(eq(Tables.Subscriptions.Id, Found.Id));
		const Running = await Api.subscriptions.list({ customer: CustomerId, limit: 10 });
		if (Running.data.some((Item) => ["active", "trialing", "past_due", "unpaid"].includes(Item.status))) throw new AppError("A payment for this is already being confirmed. Reload the page in a moment.", "conflict");
		const Open = await Api.checkout.sessions.list({ customer: CustomerId, status: "open", limit: 10 });
		for (const Item of Open.data) await Api.checkout.sessions.expire(Item.id);
		const Session = await Api.checkout.sessions.create({
			mode: "subscription",
			customer: CustomerId,
			client_reference_id: Found.Id,
			line_items: [{ price: Price.id, quantity: 1 }],
			automatic_tax: { enabled: true },
			tax_id_collection: { enabled: true },
			customer_update: { address: "auto", name: "auto" },
			billing_address_collection: "required",
			locale: Actor.Language,
			metadata: Metadata,
			subscription_data: { metadata: Metadata },
			success_url: `${Env.APP_URL}${About.Href}?checkout=done`,
			cancel_url: `${Env.APP_URL}${About.Href}`,
		});
		return Session.url!;
	});
	await Audit(Actor.Id, "billing.checkout_started", { CommunityId: Target.Kind === "community" ? Target.Id : null, TargetType: Target.Kind, TargetId: Target.Id, Data: Chosen });
	return { Url };
}

async function RequireRunning(Actor: Viewer, Input: BillingTarget) {
	const { Target, About } = await RequirePayer(Actor, Input);
	const Api = GetStripe();
	const Found = await FindSubscription(Target);
	if (!Found || !IsRunning(Found)) throw new AppError("There is no active subscription to change.", "conflict");
	return { Target, About, Api, Found, SubscriptionId: Found.StripeSubscriptionId! };
}

function IsUpgrade(Current: Pick<Row, "Plan" | "Interval">, Wanted: Choice) {
	const Difference = (PlanDetails(Wanted.Plan)?.MonthCents ?? 0) - (PlanDetails(Current.Plan)?.MonthCents ?? 0);
	return Difference > 0 || (Difference === 0 && Current.Interval === "month" && Wanted.Interval === "year");
}

async function PrepareChange(Actor: Viewer, Input: BillingTarget, Wanted: Choice) {
	const Current = await RequireRunning(Actor, Input);
	const Chosen = ChoiceSchema.parse(Wanted);
	if (!PlansFor[Current.Target.Kind].includes(Chosen.Plan)) throw new AppError("Choose a plan.");
	if (Current.Found.Status !== "active" && Current.Found.Status !== "trialing") throw new AppError("Fix the failed payment first. Then you can change the plan.", "conflict");
	if (Current.Found.Plan === Chosen.Plan && Current.Found.Interval === Chosen.Interval) throw new AppError("You are already on this plan.", "conflict");
	const [Price, Live] = await AskStripe(() => Promise.all([FindPrice(Chosen), Current.Api.subscriptions.retrieve(Current.SubscriptionId)]));
	const Item = Live.items.data[0];
	if (!Item) throw new AppError("There is no active subscription to change.", "conflict");
	return { ...Current, Chosen, Items: [{ id: Item.id, price: Price.id }], Live, IsUp: IsUpgrade(Current.Found, Chosen) };
}

export async function PreviewChange(Actor: Viewer, Input: BillingTarget, Wanted: Choice) {
	const Change = await PrepareChange(Actor, Input, Wanted);
	await RateLimit(`billing:${Actor.Id}`, 60, 3600);
	if (!Change.IsUp) return { IsUpgrade: false, DueCents: 0 };
	const Preview = await AskStripe(() => Change.Api.invoices.createPreview({ subscription: Change.SubscriptionId, automatic_tax: { enabled: true }, subscription_details: { items: Change.Items, proration_behavior: "always_invoice" } }));
	return { IsUpgrade: true, DueCents: Preview.amount_due };
}

export async function ChangePlan(Actor: Viewer, Input: BillingTarget, Wanted: Choice) {
	RequireGoodStanding(Actor);
	const Change = await PrepareChange(Actor, Input, Wanted);
	await RateLimit(`billing:${Actor.Id}`, 60, 3600);
	await AskStripe(async () => {
		if (IsEnding(Change.Live)) await Change.Api.subscriptions.update(Change.SubscriptionId, KeepGoing(Change.Live));
		await Change.Api.subscriptions.update(Change.SubscriptionId, { items: Change.Items, proration_behavior: Change.IsUp ? "always_invoice" : "create_prorations", payment_behavior: Change.IsUp ? "error_if_incomplete" : "allow_incomplete" });
	});
	await Audit(Actor.Id, "billing.change_requested", { CommunityId: Change.Found.CommunityId, TargetType: Change.Target.Kind, TargetId: Change.Target.Id, Data: Change.Chosen });
}

function IsEnding(Live: Stripe.Subscription) {
	return Live.cancel_at_period_end || Live.cancel_at !== null;
}

function KeepGoing(Live: Stripe.Subscription): Stripe.SubscriptionUpdateParams {
	return Live.cancel_at_period_end ? { cancel_at_period_end: false } : { cancel_at: "" };
}

export async function CancelPlan(Actor: Viewer, Input: BillingTarget) {
	const Current = await RequireRunning(Actor, Input);
	await AskStripe(() => Current.Api.subscriptions.update(Current.SubscriptionId, { cancel_at_period_end: true }));
	await Audit(Actor.Id, "billing.cancel_requested", { CommunityId: Current.Found.CommunityId, TargetType: Current.Target.Kind, TargetId: Current.Target.Id });
}

export async function ResumePlan(Actor: Viewer, Input: BillingTarget) {
	const Current = await RequireRunning(Actor, Input);
	await AskStripe(async () => {
		const Live = await Current.Api.subscriptions.retrieve(Current.SubscriptionId);
		if (IsEnding(Live)) await Current.Api.subscriptions.update(Current.SubscriptionId, KeepGoing(Live));
	});
	await Audit(Actor.Id, "billing.resume_requested", { CommunityId: Current.Found.CommunityId, TargetType: Current.Target.Kind, TargetId: Current.Target.Id });
}

export async function OpenPortal(Actor: Viewer, Input: BillingTarget) {
	const { Target, About } = await RequirePayer(Actor, Input);
	const Api = GetStripe();
	const Found = await FindSubscription(Target);
	if (!Found?.StripeCustomerId) throw new AppError("There are no billing details yet.", "conflict");
	await RateLimit(`billing:${Actor.Id}`, 60, 3600);
	return AskStripe(async () => {
		const Configurations = await Api.billingPortal.configurations.list({ active: true, limit: 100 });
		const Ours = Configurations.data.find((Item) => Item.metadata?.App === "neighborly");
		const Session = await Api.billingPortal.sessions.create({ customer: Found.StripeCustomerId!, return_url: `${Env.APP_URL}${About.Href}`, locale: Actor.Language, configuration: Ours?.id });
		return { Url: Session.url };
	});
}

class Refusal extends Error {}
type Mail = { UserIds: string[]; Content: Parameters<typeof QueueEmail>[2] };

export async function HandleWebhook(RawBody: string, Signature: string | null): Promise<{ Status: 200 | 400 | 500 | 503; Outcome: string }> {
	if (!IsBillingOpen()) return { Status: 503, Outcome: "closed" };
	let Event: Stripe.Event;
	try {
		Event = GetStripe().webhooks.constructEvent(RawBody, Signature ?? "", Env.STRIPE_WEBHOOK_SECRET!);
	} catch {
		return { Status: 400, Outcome: "bad_signature" };
	}
	const Mails: Mail[] = [];
	try {
		const Outcome = await Db.transaction(async (Connection) => {
			await Connection.insert(Tables.WebhookEvents).values({ Id: Event.id, Kind: Event.type }).onConflictDoNothing();
			const [Known] = await Connection.select().from(Tables.WebhookEvents).where(eq(Tables.WebhookEvents.Id, Event.id)).for("update");
			if (Known!.ProcessedAt) return "duplicate";
			const Result = await Connection.transaction((Nested) => ApplyEvent(Nested, Event, Mails)).catch((Caught) => {
				if (Caught instanceof Refusal) return `refused: ${Caught.message}`;
				throw Caught;
			});
			await Connection.update(Tables.WebhookEvents).set({ ProcessedAt: new Date(), Error: Result.startsWith("refused") ? Result : null }).where(eq(Tables.WebhookEvents.Id, Event.id));
			return Result;
		});
		if (Outcome.startsWith("refused")) await LogError("billing", new Error(`${Event.type} ${Outcome}`));
		else await SendMails(Mails);
		return { Status: 200, Outcome };
	} catch (Caught) {
		await LogError("billing", Caught);
		const Message = Caught instanceof Error ? Caught.message.split("\nparams:")[0]!.slice(0, 300) : "unknown";
		await Db.insert(Tables.WebhookEvents).values({ Id: Event.id, Kind: Event.type, Error: Message }).onConflictDoUpdate({ target: Tables.WebhookEvents.Id, set: { Error: Message }, setWhere: isNull(Tables.WebhookEvents.ProcessedAt) });
		return { Status: 500, Outcome: "failed" };
	}
}

async function ApplyEvent(Connection: Transaction, Event: Stripe.Event, Mails: Mail[]) {
	const At = new Date(Event.created * 1000);
	switch (Event.type) {
		case "checkout.session.completed":
		case "checkout.session.async_payment_succeeded": {
			const Session = Event.data.object;
			if (Session.mode !== "subscription" || !Session.subscription) return "ignored";
			const Live = typeof Session.subscription === "string" ? await GetStripe().subscriptions.retrieve(Session.subscription) : Session.subscription;
			return ApplySubscription(Connection, Live, At, false, Mails);
		}
		case "customer.subscription.created":
			return ApplySubscription(Connection, Event.data.object, At, true, Mails);
		case "customer.subscription.updated":
		case "customer.subscription.deleted":
		case "customer.subscription.paused":
		case "customer.subscription.resumed":
			return ApplySubscription(Connection, Event.data.object, At, false, Mails);
		case "invoice.paid":
		case "invoice.payment_failed":
			return ApplyInvoice(Connection, Event.data.object, Event.type === "invoice.paid", Mails);
		default:
			return "ignored";
	}
}

function StatusOf(Live: Stripe.Subscription): Row["Status"] {
	if (["active", "trialing", "past_due", "canceled", "unpaid", "incomplete"].includes(Live.status)) return Live.status as Row["Status"];
	return Live.status === "incomplete_expired" ? "canceled" : "unpaid";
}

async function ApplySubscription(Connection: Transaction, Live: Stripe.Subscription, At: Date, IsCreation: boolean, Mails: Mail[]) {
	const Parsed = TargetSchema.safeParse({ Kind: Live.metadata.TargetKind, Id: Live.metadata.TargetId });
	const CustomerId = typeof Live.customer === "string" ? Live.customer : Live.customer.id;
	const [Known] = await Connection.select().from(Tables.Subscriptions).where(eq(Tables.Subscriptions.StripeSubscriptionId, Live.id));
	if (!Known && !Parsed.success) return "ignored";
	const Target = Known ? TargetOf(Known) : Parsed.data!;
	const About = await DescribeTarget(Target, Connection);
	const Status = StatusOf(Live);
	if (!About && Status !== "canceled") throw new Refusal(`the ${Target.Kind} no longer exists`);
	const Item = Live.items.data[0];
	const Plan = Item?.price.metadata.Plan ?? "";
	if (![...PlansFor[Target.Kind], ...PlansOnContract[Target.Kind]].includes(Plan)) throw new Refusal(`price ${Item?.price.id ?? "none"} is not a ${Target.Kind} plan`);
	const Term = Item!.price.recurring?.interval === "year" ? "year" : "month";
	await Connection.insert(Tables.Subscriptions).values({ ...TargetValues(Target), Plan, Interval: Term }).onConflictDoNothing();
	const [Current] = await Connection.select().from(Tables.Subscriptions).where(eq(TargetColumn(Target), Target.Id)).for("update");
	if (!Current) return "ignored";
	const IsSame = Current.StripeSubscriptionId === Live.id;
	if (Current.LastEventAt && At < Current.LastEventAt) return "stale";
	if (IsSame && (Current.Status === "canceled" || (IsCreation && At.getTime() === Current.LastEventAt?.getTime()) || (Status === "incomplete" && Current.Status !== "incomplete"))) return "stale";
	if (!IsSame && Current.StripeSubscriptionId && ["canceled", "incomplete"].includes(Status)) return "ignored";
	if (!IsSame && IsRunning(Current)) throw new Refusal(`a second subscription ${Live.id} exists for the same ${Target.Kind}`);
	const PaidUntil = Status === "past_due" || Status === "unpaid" ? Item!.current_period_start : Item!.current_period_end;
	const Payer = typeof Live.metadata.ActorId === "string" ? Live.metadata.ActorId : null;
	const [Exists] = Payer ? await Connection.select({ Id: Tables.user.id }).from(Tables.user).where(eq(Tables.user.id, Payer)) : [];
	await Connection.update(Tables.Subscriptions).set({ Plan, Interval: Term, Status, StripeCustomerId: CustomerId, StripeSubscriptionId: Live.id, CurrentPeriodEnd: new Date((Status === "canceled" ? (Live.ended_at ?? PaidUntil) : PaidUntil) * 1000), CancelAtPeriodEnd: Status !== "canceled" && IsEnding(Live), LastEventAt: At, BilledBy: Exists?.Id ?? Current.BilledBy, UpdatedAt: new Date() }).where(eq(Tables.Subscriptions.Id, Current.Id));
	const WasPaying = IsSame && ["active", "trialing", "past_due", "unpaid"].includes(Current.Status);
	const IsPaying = ["active", "trialing", "past_due", "unpaid"].includes(Status);
	const Change = !WasPaying && IsPaying ? "activated" : WasPaying && !IsPaying ? "canceled" : IsPaying && (Current.Plan !== Plan || Current.Interval !== Term) ? "changed" : Current.Status !== Status ? Status : IsEnding(Live) && !Current.CancelAtPeriodEnd ? "cancel_scheduled" : Current.CancelAtPeriodEnd && !IsEnding(Live) ? "resumed" : null;
	if (Change) await Audit(null, `subscription.${Change}`, { CommunityId: Target.Kind === "community" && About ? Target.Id : null, TargetType: Target.Kind, TargetId: Target.Id, Data: { Plan, Interval: Term, Status, MonthlyCents: IsPaying ? MonthlyCents(Plan, Term) : 0, PreviousMonthlyCents: WasPaying ? MonthlyCents(Current.Plan, Current.Interval) : 0 } }, Connection);
	if (!About) return "applied";
	const People = await ListPayers(Target, Connection);
	const Values = { name: About.Name, plan: PlanDetails(Plan)!.Name };
	const Details = { Kind: "membership" as const, Href: About.Href, CommunityId: Target.Kind === "community" ? Target.Id : undefined, Params: Values, GroupKey: `billing:${Current.Id}` };
	if (Change === "activated") await Notify(People, { ...Details, Template: "{plan} is active for {name}" }, Connection);
	if (Change === "canceled") {
		await Notify(People, { ...Details, Template: "{plan} for {name} has ended. Nothing was deleted.", Priority: "important" }, Connection);
		Mails.push({ UserIds: People, Content: { Subject: "{plan} for {name} has ended", Intro: "The {plan} subscription for {name} has ended. Nothing was deleted. Paid tools are switched off, and everything else keeps working.", Action: "See plans", Url: `${Env.APP_URL}${About.Href}`, Values } });
	}
	return "applied";
}

async function ApplyInvoice(Connection: Transaction, Invoice: Stripe.Invoice, IsPaid: boolean, Mails: Mail[]) {
	const Details = Invoice.parent?.subscription_details;
	const CustomerId = typeof Invoice.customer === "string" ? Invoice.customer : (Invoice.customer?.id ?? "");
	const SubscriptionId = typeof Details?.subscription === "string" ? Details.subscription : (Details?.subscription?.id ?? "");
	if (!SubscriptionId || !Invoice.id) return "ignored";
	const [Current] = await Connection.select().from(Tables.Subscriptions).where(or(eq(Tables.Subscriptions.StripeSubscriptionId, SubscriptionId), eq(Tables.Subscriptions.StripeCustomerId, CustomerId))).orderBy(sql`${Tables.Subscriptions.StripeSubscriptionId} is distinct from ${SubscriptionId}`).limit(1).for("update");
	if (!Current) {
		if (Details?.metadata?.TargetId) throw new Error(`Invoice ${Invoice.id} arrived before its subscription`);
		return "ignored";
	}
	const AmountCents = IsPaid ? Invoice.amount_paid : Invoice.amount_due;
	if (AmountCents === 0) return "ignored";
	const Values = { SubscriptionId: Current.Id, StripeInvoiceId: Invoice.id, AmountCents, Currency: Invoice.currency.toUpperCase(), Status: IsPaid ? "paid" : "failed", InvoiceUrl: Invoice.hosted_invoice_url ?? null, CreatedAt: new Date(Invoice.created * 1000) };
	const Written = await Connection.insert(Tables.Payments).values(Values).onConflictDoUpdate({ target: Tables.Payments.StripeInvoiceId, set: { AmountCents, Status: Values.Status, InvoiceUrl: Values.InvoiceUrl }, setWhere: sql`${Tables.Payments.Status} <> 'paid'` }).returning({ Id: Tables.Payments.Id });
	if (Written.length === 0) return "stale";
	if (IsPaid) return "applied";
	const Target = TargetOf(Current);
	const About = await DescribeTarget(Target, Connection);
	if (!About || Current.Status === "incomplete") return "applied";
	await Audit(null, "payment.failed", { CommunityId: Current.CommunityId, TargetType: Target.Kind, TargetId: Target.Id, Data: { AmountCents, Attempt: Invoice.attempt_count } }, Connection);
	const People = await ListPayers(Target, Connection);
	const Texts = { name: About.Name, plan: PlanDetails(Current.Plan)?.Name ?? Current.Plan };
	await Notify(People, { Kind: "membership", Template: "The payment for {name} did not go through. Paid tools keep working for 14 days while you sort it out.", Params: Texts, Href: About.Href, CommunityId: Current.CommunityId ?? undefined, GroupKey: `billing:${Current.Id}`, Priority: "important" }, Connection);
	if (Invoice.attempt_count <= 1) Mails.push({ UserIds: People, Content: { Subject: "The payment for {name} did not go through", Intro: "We could not collect the payment for {plan}. Your card may have expired or the bank may have declined it. Paid tools keep working for 14 days, and we will try again before then.", Action: "Update the payment method", Url: `${Env.APP_URL}${About.Href}`, Outro: "If you do nothing, paid tools switch off. Nothing is deleted.", Values: Texts } });
	return "applied";
}

async function ListPayers(Target: BillingTarget, Connection: Transaction) {
	const Staff = ["admin", "owner"] as const;
	const Found: { Id: string | null }[] =
		Target.Kind === "community"
			? await Connection.select({ Id: Tables.Memberships.UserId }).from(Tables.Memberships).where(and(eq(Tables.Memberships.CommunityId, Target.Id), eq(Tables.Memberships.Status, "active"), inArray(Tables.Memberships.Role, Staff)))
			: Target.Kind === "business"
				? await Connection.select({ Id: Tables.Businesses.OwnerId }).from(Tables.Businesses).where(eq(Tables.Businesses.Id, Target.Id))
				: await Connection.select({ Id: Tables.OrganizationMembers.UserId }).from(Tables.OrganizationMembers).where(and(eq(Tables.OrganizationMembers.OrganizationId, Target.Id), inArray(Tables.OrganizationMembers.Role, Staff)));
	return Found.flatMap((Person) => Person.Id ?? []);
}

async function SendMails(Mails: Mail[]) {
	for (const Mail of Mails) {
		for (const UserId of Mail.UserIds) {
			const [Person] = await Db.select({ Email: Tables.user.email }).from(Tables.user).where(eq(Tables.user.id, UserId));
			if (Person) await QueueEmail(UserId, Person.Email, Mail.Content);
		}
	}
}

export async function SetUpCatalog(Api: Stripe) {
	const Log: string[] = [];
	const Existing = new Map<string, Stripe.Product>();
	for await (const Product of Api.products.list({ active: true, limit: 100 })) if (Product.metadata.App === "neighborly" && Product.metadata.Plan) Existing.set(Product.metadata.Plan, Product);
	for (const Plan of ["pro", "plus", "organization", "business_pro"] as const) {
		const Details = PlanDetails(Plan)!;
		const Product = Existing.get(Plan) ?? (await Api.products.create({ name: `Neighborly ${Details.Name}`, tax_code: "txcd_10103001", metadata: { App: "neighborly", Plan } }, { idempotencyKey: `neighborly-product-${Plan}` }));
		Log.push(`${Existing.has(Plan) ? "Kept" : "Created"} product ${Details.Name}`);
		for (const Term of ["month", "year"] as const) {
			const Key = `${Plan}_${Term}`;
			const Amount = PriceCents(Plan, Term);
			const [Price] = (await Api.prices.list({ lookup_keys: [Key], active: true, limit: 1 })).data;
			if (Price && Price.unit_amount === Amount && Price.currency === "eur" && Price.metadata.Plan === Plan) {
				Log.push(`Kept price ${Key}`);
				continue;
			}
			await Api.prices.create({ product: Product.id, currency: "eur", unit_amount: Amount, recurring: { interval: Term }, tax_behavior: "inclusive", lookup_key: Key, transfer_lookup_key: true, metadata: { App: "neighborly", Plan } });
			Log.push(`${Price ? "Replaced" : "Created"} price ${Key}: ${(Amount / 100).toFixed(2)} EUR`);
		}
	}
	const Portals = await Api.billingPortal.configurations.list({ active: true, limit: 100 });
	if (!Portals.data.some((Item) => Item.metadata?.App === "neighborly")) {
		await Api.billingPortal.configurations.create({ metadata: { App: "neighborly" }, business_profile: { headline: "Neighborly" }, features: { customer_update: { enabled: true, allowed_updates: ["email", "address", "name", "tax_id"] }, invoice_history: { enabled: true }, payment_method_update: { enabled: true }, subscription_cancel: { enabled: true, mode: "at_period_end" } } });
		Log.push("Created customer portal settings");
	}
	return Log;
}
