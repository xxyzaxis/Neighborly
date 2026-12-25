import { ReceiptText } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { GetT } from "@/server/i18n";
import { BusinessPlans, CommunityPlans } from "@/lib/plans";
import { ListManageable, ListSubscriptions } from "@/server/services/account";
import { RequirePageViewer } from "@/server/session";
import { LinkButton } from "@/ui/button";
import { Badge, Empty, PageHeader } from "@/ui/display";
import { FormatDate } from "@/ui/time";

export async function generateMetadata(): Promise<Metadata> {
	return { title: (await GetT())("Subscriptions") };
}

export default async function SubscriptionsPage() {
	const [Viewer, T] = await Promise.all([RequirePageViewer(), GetT()]);
	const [Rows, Manageable] = await Promise.all([ListSubscriptions(Viewer), ListManageable(Viewer)]);
	const Plans: Record<string, { Name: string }> = { ...CommunityPlans, ...BusinessPlans };
	const States: Record<string, [string, "brand" | "amber" | "danger" | "neutral"]> = { active: [T("Active"), "brand"], trialing: [T("Trial"), "brand"], past_due: [T("Payment failed"), "danger"], unpaid: [T("Unpaid"), "danger"], canceled: [T("Ended"), "neutral"] };
	const Free = Manageable.filter((Item) => !Rows.some((Row) => Row.Href === Item.Href));
	return (
		<div className="max-w-2xl">
			<PageHeader Title={T("Subscriptions")} Description={T("Neighborly is free for residents. Paid plans belong to a community, an organization, or a business.")} Back={{ Href: "/settings", Label: T("Settings") }} />
			{Rows.length > 0 && (
				<ul className="divide-y divide-line border-y border-line">
					{Rows.map((Row) => {
						const [Label, Tone] = Row.CancelAtPeriodEnd && Row.Status === "active" ? [T("Ends soon"), "amber" as const] : (States[Row.Status] ?? [Row.Status, "neutral" as const]);
						return (
							<li key={Row.Id} className="flex items-center gap-4 py-4">
								<div className="min-w-0 flex-1">
									<p className="flex flex-wrap items-center gap-2"><span className="font-medium">{Row.Name}</span><Badge Tone={Tone}>{Label}</Badge></p>
									<p className="mt-0.5 text-sm text-muted">{[Plans[Row.Plan]?.Name ?? Row.Plan, Row.Interval === "year" ? T("yearly") : T("monthly"), Row.CurrentPeriodEnd && (Row.CancelAtPeriodEnd || Row.Status === "canceled" ? T("until {date}", { date: FormatDate(Row.CurrentPeriodEnd, T.Language) }) : T("renews {date}", { date: FormatDate(Row.CurrentPeriodEnd, T.Language) }))].filter(Boolean).join(" · ")}</p>
									{Row.IsPayer && <p className="text-sm text-muted">{T("You pay for this one.")}</p>}
								</div>
								<LinkButton href={Row.Href} Size="sm">{T("Manage")}</LinkButton>
							</li>
						);
					})}
				</ul>
			)}
			{Rows.length === 0 && Free.length === 0 && <Empty Icon={<ReceiptText />} Title={T("Nothing to pay for")} Text={T("When you run a community or a business, its plan and invoices are here.")} Action={<LinkButton href="/pricing">{T("See plans")}</LinkButton>} />}
			{Rows.length > 0 && <p className="mt-4 text-sm text-muted">{T("Charged by mistake, or missing an invoice?")} <Link href="/support?topic=billing" className="font-medium text-brand-ink underline underline-offset-2">{T("Write to us about a payment")}</Link></p>}
			{Free.length > 0 && (
				<section className={Rows.length > 0 ? "mt-9" : undefined}>
					<h2 className="text-lg">{T("On the free plan")}</h2>
					<ul className="mt-2 divide-y divide-line border-y border-line">{Free.map((Item) => <li key={Item.Href} className="flex min-h-14 items-center gap-4 py-2"><span className="min-w-0 flex-1 truncate font-medium">{Item.Name}</span><Link href={Item.Href} className="inline-flex min-h-9 shrink-0 items-center font-medium text-brand-ink underline underline-offset-2 pointer-coarse:min-h-11">{T("See plans")}</Link></li>)}</ul>
				</section>
			)}
		</div>
	);
}
