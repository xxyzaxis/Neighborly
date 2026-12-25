import { Clock } from "lucide-react";

import { ColumnChart } from "@/features/platform/charts";
import { OpenPlatform } from "@/features/platform/guard";
import { Figures, Nothing, Table } from "@/features/platform/parts";
import { GetRevenue } from "@/server/services/platform";
import { Notice, PageHeader } from "@/ui/display";
import { FormatDate, FormatPrice } from "@/ui/time";

export default async function RevenuePage() {
	const { Viewer, T } = await OpenPlatform("admin");
	const Revenue = await GetRevenue(Viewer);
	const Price = (Cents: number) => FormatPrice(Cents, T.Language);
	return (
		<div>
			<PageHeader Title={T("Revenue")} Description={T("Counted from subscriptions and payments confirmed by Stripe. List prices, VAT included.")} />
			{!Revenue.IsOpen && <Notice Icon={<Clock aria-hidden />} Title={T("Payments are not connected")} className="mb-6">{T("Stripe keys are missing on this server, so nobody can buy a plan. The numbers show what is stored.")}</Notice>}
			<Figures className="mb-9" Items={[
				{ Label: T("Monthly recurring"), Value: Price(Revenue.MonthlyCents), Note: T.Count(Revenue.Paying, "{n} paying customer", "{n} paying customers") },
				{ Label: T("At risk"), Value: Price(Revenue.AtRiskCents), Note: T("payment failed") },
				{ Label: T("Ending"), Value: Price(Revenue.EndingCents), Note: T("cancelled, still running") },
				{ Label: T("Churn, 30 days"), Value: Revenue.ChurnRate === null ? "–" : Revenue.ChurnRate.toLocaleString(T.Language, { style: "percent", maximumFractionDigits: 1 }), Note: T("{ended} ended, {started} started", { ended: Revenue.Ended, started: Revenue.Started }) },
			]} />
			<ColumnChart Title={T("Payments received per month")} Summary={T("This month is still running.")} TickPrefix="€" TickDivisor={100} ValueLabel={T("Received")} Data={Revenue.Months.map((Row) => {
				const Start = new Date(`${Row.Month}T12:00:00Z`);
				return { Label: FormatDate(Start, T.Language, { month: "long", year: "numeric" }), Short: FormatDate(Start, T.Language, { month: "short" }), Value: Row.Cents, Text: Price(Row.Cents) };
			})} />
			<h2 className="mt-9 mb-1 text-lg">{T("By plan")}</h2>
			{Revenue.Plans.length === 0 ? <Nothing>{T("No paid plans yet.")}</Nothing> : (
				<Table Label={T("By plan")} Head={[{ Label: T("Plan") }, { Label: T("Customers"), className: "text-right" }, { Label: T("Per month"), className: "text-right" }]}>
					{Revenue.Plans.map((Row) => <tr key={Row.Plan}><td className="w-full font-medium">{Row.Name}</td><td className="text-right tabular-nums">{Row.Count}</td><td className="text-right whitespace-nowrap tabular-nums">{Price(Row.MonthlyCents)}</td></tr>)}
				</Table>
			)}
		</div>
	);
}
