import { Building2, Check, CircleAlert, Clock, Download, Minus } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";

import type { Translate } from "@/i18n";
import { BusinessPlans, CommunityPlans, type CommunityEntitlements } from "@/lib/plans";
import { AppError } from "@/server/errors";
import { GetT } from "@/server/i18n";
import { GetBilling, PlanDetails, PlansFor, type BillingTarget } from "@/server/services/billing";
import type { Viewer } from "@/server/session";
import { Badge, Notice } from "@/ui/display";
import { FormatDate, FormatPrice } from "@/ui/time";

import { PilotRequest } from "./pilot-request";
import { Confirming, ManageButtons, PlanChooser, type PlanOption } from "./controls";

function CommunityFeatures(T: Translate): [string, keyof CommunityEntitlements][] {
	return [
		[T("Administrators"), "Admins"],
		[T("Moderators"), "Moderators"],
		[T("Scheduled announcements"), "ScheduledAnnouncements"],
		[T("Community analytics"), "Analytics"],
		[T("Exports for reports and meetings"), "Exports"],
		[T("Cover, color, and shortcuts"), "Branding"],
		[T("Member import"), "MemberImport"],
		[T("Advanced moderation"), "AdvancedModeration"],
		[T("Bookable rooms and equipment"), "Facilities"],
		[T("Priority support"), "PrioritySupport"],
	];
}

function Value(Props: { Item: number | boolean; T: Translate }) {
	if (typeof Props.Item === "number") return <span className="tabular-nums">{Props.Item}</span>;
	return Props.Item ? <Check className="inline size-4 text-brand" role="img" aria-label={Props.T("Included")} /> : <Minus className="inline size-4 text-muted" role="img" aria-label={Props.T("Not included")} />;
}

function Compare(Props: { Columns: string[]; Rows: { Label: string; Values: (number | boolean)[] }[]; T: Translate }) {
	return (
		<table className="w-full text-sm">
			<thead>
				<tr className="border-b border-line text-muted">
					<th scope="col" className="py-2.5 text-left font-medium"><span className="sr-only">{Props.T("What you get")}</span></th>
					{Props.Columns.map((Column) => <th key={Column} scope="col" className="w-16 py-2.5 text-center font-medium sm:w-28">{Column}</th>)}
				</tr>
			</thead>
			<tbody className="divide-y divide-line">
				{Props.Rows.map((Row) => (
					<tr key={Row.Label}>
						<th scope="row" className="py-2.5 pr-3 text-left font-normal">{Row.Label}</th>
						{Row.Values.map((Item, Position) => <td key={Position} className="py-2.5 text-center"><Value Item={Item} T={Props.T} /></td>)}
					</tr>
				))}
			</tbody>
		</table>
	);
}

export async function BillingPanel(Props: { Viewer: Viewer; Target: BillingTarget; IsReturning: boolean; Header: ReactNode }) {
	const T = await GetT();
	const Billing = await GetBilling(Props.Viewer, Props.Target).catch((Caught) => {
		if (Caught instanceof AppError && (Caught.Code === "not_found" || Caught.Code === "forbidden")) notFound();
		throw Caught;
	});
	const { Subscription } = Billing;
	const When = (Value: Date) => FormatDate(Value, T.Language, { dateStyle: "long" });
	const IsFailing = Subscription?.Status === "past_due" || Subscription?.Status === "unpaid";
	const IsLive = Subscription !== null && Subscription.Status !== "canceled";
	const Plan = IsLive ? PlanDetails(Subscription.Plan) : null;
	const Covering = CommunityPlans[Billing.CoverPlan];
	const Options: PlanOption[] = [
		...(Props.Target.Kind === "community" ? [{ Key: "free" as const, Name: CommunityPlans.free.Name, Audience: T("Feed, events, exchange, help, and messages, with no limits"), MonthCents: 0, YearCents: 0 }] : []),
		...(Props.Target.Kind === "business" ? [{ Key: "free" as const, Name: T(BusinessPlans.business_free.Name), Audience: T("Your page, hours, contacts, and reviews"), MonthCents: 0, YearCents: 0 }] : []),
		...PlansFor[Props.Target.Kind].map((Key) => {
			const Details = PlanDetails(Key)!;
			return { Key, Name: Details.Name, Audience: "Audience" in Details ? T(Details.Audience) : T("Photos, services, news, numbers, and featured placement"), MonthCents: Details.MonthCents!, YearCents: Details.YearCents! };
		}),
	];
	const Business = [BusinessPlans.business_free.Entitlements, BusinessPlans.business_pro.Entitlements];

	return (
		<div className="max-w-3xl">
			{Props.Header}
			{Props.IsReturning && Billing.IsOpen && <Confirming Href={Billing.Href} IsDone={IsLive && !IsFailing} />}
			{Billing.CoveredBy && <Notice Tone="brand" Icon={<Building2 aria-hidden />} Title={T("Covered by {organization}", { organization: Billing.CoveredBy })} className="mb-6">{Billing.CoverPilotUntil ? T("The organization has the paid tools as a pilot, free until {date}. This community has them too.", { date: When(Billing.CoverPilotUntil) }) : T("The organization's plan already includes every paid tool for this community. You do not need a separate plan.")}</Notice>}
			{Billing.Pilot && (
				<section aria-labelledby="pilot" className="mb-8 rounded-lg border border-line bg-surface p-5">
					<div className="flex flex-wrap items-center gap-x-3 gap-y-1"><h2 id="pilot" className="text-lg">{PlanDetails(Billing.Pilot.Plan)?.Name}</h2><Badge Tone="brand">{T("Pilot, free until {date}", { date: When(Billing.Pilot.EndsAt) })}</Badge></div>
					<p className="mt-1 text-muted">{T("Neighborly switched the paid tools on for a limited time. Nobody pays, and the pilot never turns into a paid plan. After that day the tools stop, and nothing is deleted.")}</p>
				</section>
			)}
			{Billing.PilotEnded && !Billing.CoveredBy && <p className="mb-6 text-muted">{T("The pilot ended on {date}. Nothing was deleted.", { date: When(Billing.PilotEnded.EndedAt) })}</p>}
			{!Billing.IsOpen && !Billing.CoveredBy && !Billing.Pilot && <Notice Icon={<Clock aria-hidden />} Title={IsLive ? T("Payments are switched off") : T("Paid plans are not open yet")} className="mb-6">{IsLive ? T("The plan keeps running. It cannot be changed here right now.") : T("Everything on the free plan works without limits in time. You will be able to choose a plan here once payments are switched on.")}</Notice>}
			{Billing.PilotRequest?.Status === "pending" && !Billing.Pilot && !Billing.CoveredBy && <Notice Tone="sky" className="mb-6" Title={T("Your request for a pilot is with Neighborly")}>{T("Sent on {date}. You will get a notification when it is decided.", { date: When(Billing.PilotRequest.CreatedAt) })}</Notice>}
			{Billing.PilotRequest?.Status === "rejected" && Billing.CanAskForPilot && <Notice Tone="amber" className="mb-6" Title={T("Your last request for a pilot was declined")}>{Billing.PilotRequest.DecisionNote}</Notice>}
			{Billing.CanAskForPilot && <PilotRequest Target={Props.Target} />}
			{IsFailing && Subscription && (
				<Notice Tone="danger" Icon={<CircleAlert aria-hidden />} Title={T("The last payment did not go through")} className="mb-6">
					{Subscription.GraceEndsAt && Subscription.GraceEndsAt > new Date() ? T("Paid tools keep working until {date}. Update the payment method to keep them. Nothing is deleted either way.", { date: When(Subscription.GraceEndsAt) }) : T("Paid tools are switched off until the payment goes through. Nothing was deleted.")}
				</Notice>
			)}

			{IsLive && Plan && (
				<section aria-labelledby="current-plan" className="mb-8 rounded-lg border border-line bg-surface p-5">
					<div className="flex flex-wrap items-center gap-x-3 gap-y-1">
						<h2 id="current-plan" className="text-lg">{Plan.Name}</h2>
						{IsFailing ? <Badge Tone="danger">{T("Payment failed")}</Badge> : Subscription.CancelAtPeriodEnd ? <Badge Tone="amber">{T("Ending")}</Badge> : <Badge Tone="brand">{T("Active")}</Badge>}
					</div>
					<p className="mt-1 text-muted">
						{Plan.MonthCents !== null && `${FormatPrice((Subscription.Interval === "year" ? Plan.YearCents : Plan.MonthCents)!, T.Language)} ${Subscription.Interval === "year" ? T("per year") : T("per month")}. `}
						{Subscription.CurrentPeriodEnd && !IsFailing && (Subscription.CancelAtPeriodEnd ? T("Ends on {date}.", { date: When(Subscription.CurrentPeriodEnd) }) : T("Renews on {date}.", { date: When(Subscription.CurrentPeriodEnd) }))}
					</p>
					{Billing.IsOpen && Billing.HasCustomer && <div className="mt-4"><ManageButtons Target={Props.Target} PlanName={Plan.Name} EndsOn={Subscription.CurrentPeriodEnd ? When(Subscription.CurrentPeriodEnd) : ""} IsEnding={Subscription.CancelAtPeriodEnd} IsManaged={Subscription.IsManaged} IsFailing={IsFailing} /></div>}
				</section>
			)}
			{Subscription?.Status === "canceled" && Subscription.CurrentPeriodEnd && <p className="mb-6 text-muted">{T("{plan} ended on {date}. Nothing was deleted.", { plan: PlanDetails(Subscription.Plan)?.Name ?? "", date: When(Subscription.CurrentPeriodEnd) })}</p>}

			{Billing.CoveredBy ? (
				<section aria-labelledby="plans" className="mb-8">
					<h2 id="plans" className="mb-3 text-lg">{T("Current plan")}</h2>
					<div className="flex items-center gap-4 border-y border-line py-4">
						<div className="min-w-0 flex-1"><h3 className="font-semibold">{Covering.Name}</h3><p className="text-sm text-muted">{Billing.CoverPilotUntil ? T("Pilot, free until {date}", { date: When(Billing.CoverPilotUntil) }) : T("Paid by {organization}", { organization: Billing.CoveredBy })}</p></div>
						<Check className="size-5 shrink-0 text-brand" aria-hidden />
					</div>
					{IsLive && Subscription.IsManaged && !Subscription.CancelAtPeriodEnd && <p className="mt-3 text-sm text-muted">{T("This community also pays for its own plan. You can cancel that one, the organization covers the same tools.")}</p>}
				</section>
			) : <section aria-labelledby="plans" className="mb-8">
				<h2 id="plans" className="mb-3 text-lg">{T("Plans")}</h2>
				<PlanChooser Target={Props.Target} Options={Options} PilotPlan={Billing.Pilot?.Plan} Current={IsLive ? { Plan: Subscription.Plan, Interval: Subscription.Interval, IsManaged: Subscription.IsManaged, IsFailing } : null} IsOpen={Billing.IsOpen && (!IsLive || Subscription.IsManaged)} />
				{Props.Target.Kind !== "business" && <p className="mt-3 text-sm text-muted">{T("Towns and larger organizations get a contract instead of a listed price.")} <Link href="/support" className="font-medium text-ink underline underline-offset-2">{T("Write to us")}</Link></p>}
			</section>}

			<section aria-labelledby="compare" className="mb-8">
				<h2 id="compare" className="mb-1 text-lg">{T("What you get")}</h2>
				{Billing.CoveredBy && <Compare T={T} Columns={[T("Included")]} Rows={CommunityFeatures(T).map(([Label, Key]) => ({ Label, Values: [Covering.Entitlements[Key]] }))} />}
				{Props.Target.Kind === "community" && !Billing.CoveredBy && <Compare T={T} Columns={[T("Free"), "Pro", "Plus"]} Rows={CommunityFeatures(T).map(([Label, Key]) => ({ Label, Values: [CommunityPlans.free.Entitlements[Key], CommunityPlans.pro.Entitlements[Key], CommunityPlans.plus.Entitlements[Key]] }))} />}
				{Props.Target.Kind === "business" && <Compare T={T} Columns={[T("Free"), "Pro"]} Rows={[[T("Photos in the gallery"), "GalleryImages"], [T("Listed services"), "Services"], [T("Business news"), "Updates"], [T("Visits and inquiries over time"), "Analytics"], [T("Featured placement, always labeled"), "Featured"]].map(([Label, Key]) => ({ Label: Label!, Values: Business.map((Item) => Item[Key as keyof typeof Item]) }))} />}
				{Props.Target.Kind === "organization" && <Compare T={T} Columns={[T("Included")]} Rows={[{ Label: T("Covers every linked community"), Values: [true] }, { Label: T("Overview of all communities in one place"), Values: [true] }, ...CommunityFeatures(T).map(([Label, Key]) => ({ Label: typeof CommunityPlans.organization.Entitlements[Key] === "number" ? T("{what} in each community", { what: Label }) : Label, Values: [CommunityPlans.organization.Entitlements[Key]] }))]} />}
			</section>

			{Billing.Invoices.length > 0 && (
				<section aria-labelledby="invoices">
					<h2 id="invoices" className="mb-1 text-lg">{T("Invoices")}</h2>
					<ul className="divide-y divide-line">
						{Billing.Invoices.map((Item) => (
							<li key={Item.Id} className="flex min-h-12 items-center gap-3 py-2">
								<span className="min-w-0 flex-1">{FormatDate(Item.CreatedAt, T.Language)}</span>
								{Item.Status === "failed" && <Badge Tone="danger">{T("Not paid")}</Badge>}
								<span className="tabular-nums">{FormatPrice(Item.AmountCents, T.Language, Item.Currency)}</span>
								{Item.InvoiceUrl ? <a href={Item.InvoiceUrl} target="_blank" rel="noreferrer" aria-label={T("Open the invoice from {date}", { date: FormatDate(Item.CreatedAt, T.Language) })} className="flex size-9 items-center justify-center rounded-md text-muted hover:bg-hover hover:text-ink pointer-coarse:size-11"><Download className="size-4" /></a> : <span className="size-9 pointer-coarse:size-11" />}
							</li>
						))}
					</ul>
				</section>
			)}
		</div>
	);
}
