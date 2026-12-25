import { BarList } from "@/features/platform/charts";
import { OpenPlatform } from "@/features/platform/guard";
import { NorthStar } from "@/features/platform/northstar";
import { Nothing, Table } from "@/features/platform/parts";
import { GetMetrics } from "@/server/services/metrics";
import { PageHeader } from "@/ui/display";

export default async function MetricsPage() {
	const { Viewer, T } = await OpenPlatform("support");
	const Metrics = await GetMetrics(Viewer);
	const Names = { registered: T("Created an account"), confirmed: T("Confirmed the email"), onboarded: T("Finished the introduction"), joined: T("Joined a community"), contributed: T("Took part for the first time"), returned: T("Came back after a week") };
	const First = Metrics.Funnel[0].People;
	const Percent = (Value: number) => Value.toLocaleString(T.Language, { style: "percent" });
	return (
		<div>
			<PageHeader Title={T("Metrics")} Description={T("We measure whether neighbors help each other, not how long they scroll.")} />
			<NorthStar T={T} Weeks={Metrics.Weeks} />
			<section aria-labelledby="funnel" className="mt-10">
				<h2 id="funnel" className="text-lg">{T("From a new account to a neighbor who returns")}</h2>
				<p className="mb-4 text-sm text-muted">{T("Accounts created in the last 90 days. Very new accounts have not had a week to come back yet.")}</p>
				{First === 0 ? <Nothing>{T("No new accounts in this period.")}</Nothing> : (
					<BarList Label={T("Steps")} Rows={Metrics.Funnel.map((Step, Position) => {
						const Previous = Position > 0 ? Metrics.Funnel[Position - 1]!.People : 0;
						return { Label: Names[Step.Key], Hint: Position > 0 && Previous > 0 ? T("{share} of the step before", { share: Percent(Step.People / Previous) }) : undefined, Value: Step.People, Text: Step.People.toLocaleString(T.Language) };
					})} />
				)}
			</section>
			<section aria-labelledby="usage" className="mt-10">
				<h2 id="usage" className="text-lg">{T("Use of features, 28 days")}</h2>
				<p className="mb-2 text-sm text-muted">{T("{share} of people allow usage statistics. Everyone else is counted without a name. Fewer than five people are not shown.", { share: Percent(Metrics.Consent.Total > 0 ? Metrics.Consent.Agreed / Metrics.Consent.Total : 0) })}</p>
				{Metrics.Usage.length === 0 ? <Nothing>{T("Nothing recorded yet.")}</Nothing> : (
					<Table Label={T("Use of features, 28 days")} Head={[{ Label: T("Recorded action") }, { Label: T("Times"), className: "text-right" }, { Label: T("People"), className: "text-right" }]}>
						{Metrics.Usage.map((Row) => <tr key={Row.Kind}><td className="w-full font-mono text-xs">{Row.Kind}</td><td className="text-right tabular-nums">{Row.Total.toLocaleString(T.Language)}</td><td className="text-right whitespace-nowrap tabular-nums">{Row.People ?? T("under 5")}</td></tr>)}
					</Table>
				)}
			</section>
		</div>
	);
}
