import { OpenPlatform, type Search } from "@/features/platform/guard";
import { StatusNames } from "@/features/platform/labels";
import { Nothing, Pager, Table } from "@/features/platform/parts";
import { ListPaymentFailures, ListSubscriptions, ListWebhooks } from "@/server/services/platform";
import { Badge, PageHeader, Tabs } from "@/ui/display";
import { FormatDate, FormatPrice } from "@/ui/time";

export default async function SubscriptionsPage(Props: { searchParams: Search }) {
	const { Viewer, T } = await OpenPlatform("admin");
	const Search = await Props.searchParams;
	const Show = ["failing", "ended", "webhooks"].includes(Search.show ?? "") ? Search.show! : "running";
	const Listed = Show === "webhooks" ? null : await ListSubscriptions(Viewer, { Show, Page: Number(Search.page) });
	const Failures = Show === "failing" ? await ListPaymentFailures(Viewer) : [];
	const Webhooks = Show === "webhooks" ? await ListWebhooks(Viewer, Search.only === "problems", Number(Search.page)) : null;
	const Statuses = StatusNames(T);
	const Kinds = { community: T("Community"), business: T("Business"), organization: T("Organization") };
	const Views = [{ Key: "running", Label: T("Running") }, { Key: "failing", Label: T("Payment failures") }, { Key: "ended", Label: T("Ended") }, { Key: "webhooks", Label: T("Payment events") }];
	return (
		<div>
			<PageHeader Title={T("Subscriptions")} Description={T("Read only. Changes happen in Stripe and arrive here as signed events.")} />
			<Tabs Label={T("Filter")} Items={Views.map((View) => ({ Label: View.Label, Href: `/platform/subscriptions?show=${View.Key}`, IsActive: Show === View.Key }))} />
			{Listed && (Listed.Rows.length === 0 ? <Nothing>{Show === "failing" ? T("Every payment is fine.") : T("Nothing here yet.")}</Nothing> : (
				<Table Label={T("Subscriptions")} Head={[{ Label: T("Customer") }, { Label: T("Status") }, { Label: T("Per month"), className: "text-right" }, { Label: Show === "ended" ? T("Ended") : T("Paid until"), className: "hidden sm:table-cell" }]}>
					{Listed.Rows.map((Row) => (
						<tr key={Row.Id}>
							<td className="w-full max-w-0"><span className="block truncate font-medium">{Row.Name}</span><span className="block text-muted">{Row.Plan === Kinds[Row.Kind] ? "" : `${Kinds[Row.Kind]} · `}{Row.Plan}, {Row.Interval === "year" ? T("yearly") : T("monthly")}</span></td>
							<td><Badge Tone={Statuses[Row.Status]!.Tone}>{Statuses[Row.Status]!.Label}</Badge>{Row.CancelAtPeriodEnd && <span className="mt-1 block text-muted">{T("Ending")}</span>}</td>
							<td className="text-right whitespace-nowrap tabular-nums">{Row.MonthlyCents > 0 ? FormatPrice(Row.MonthlyCents, T.Language) : T("Contract")}</td>
							<td className="hidden whitespace-nowrap text-muted sm:table-cell">{Row.CurrentPeriodEnd ? FormatDate(Row.CurrentPeriodEnd, T.Language) : "–"}</td>
						</tr>
					))}
				</Table>
			))}
			{Failures.length > 0 && (
				<section className="mt-9" aria-labelledby="failures">
					<h2 id="failures" className="mb-1 text-lg">{T("Unpaid invoices")}</h2>
					<Table Label={T("Unpaid invoices")} Head={[{ Label: T("Customer") }, { Label: T("Amount"), className: "text-right" }, { Label: T("Date") }, { Label: T("Invoice"), className: "hidden md:table-cell" }]}>
						{Failures.map((Row) => <tr key={Row.Id}><td className="w-full max-w-0 truncate font-medium">{Row.Name || T("Deleted")}</td><td className="text-right whitespace-nowrap tabular-nums">{FormatPrice(Row.AmountCents, T.Language, Row.Currency)}</td><td className="whitespace-nowrap text-muted">{FormatDate(Row.CreatedAt, T.Language)}</td><td className="hidden font-mono text-xs text-muted md:table-cell">{Row.InvoiceId ?? "–"}</td></tr>)}
					</Table>
				</section>
			)}
			{Webhooks && (Webhooks.Rows.length === 0 ? <Nothing>{T("No payment events yet.")}</Nothing> : (
				<Table Label={T("Payment events")} Head={[{ Label: T("Recorded action") }, { Label: T("Result") }, { Label: T("Received"), className: "hidden sm:table-cell" }]}>
					{Webhooks.Rows.map((Row) => (
						<tr key={Row.Id}>
							<td className="w-full max-w-0"><span className="block truncate font-mono text-xs">{Row.Kind}</span><span className="block truncate font-mono text-xs text-muted">{Row.Id}</span>{Row.Error && <span className="mt-1 block break-words text-danger">{Row.Error}</span>}</td>
							<td>{Row.Error ? <Badge Tone="danger">{Row.ProcessedAt ? T("Refused") : T("Failed")}</Badge> : <Badge Tone="brand">{T("Processed")}</Badge>}</td>
							<td className="hidden whitespace-nowrap text-muted sm:table-cell">{FormatDate(Row.CreatedAt, T.Language, { dateStyle: "medium", timeStyle: "short" })}</td>
						</tr>
					))}
				</Table>
			))}
			<Pager T={T} Path="/platform/subscriptions" Search={Search} HasMore={Listed?.HasMore ?? Webhooks?.HasMore ?? false} />
		</div>
	);
}
