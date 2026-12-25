import { CheckCircle2, ChevronRight } from "lucide-react";
import Link from "next/link";

import { ColumnChart } from "@/features/platform/charts";
import { OpenPlatform } from "@/features/platform/guard";
import { NorthStar, WeekColumn } from "@/features/platform/northstar";
import { Figures } from "@/features/platform/parts";
import { GetPlatformOverview } from "@/server/services/platform";
import { PageHeader } from "@/ui/display";

export default async function PlatformPage() {
	const { Viewer, T } = await OpenPlatform("support");
	const Overview = await GetPlatformOverview(Viewer);
	const { Queues, Weeks } = Overview;
	const Rank = { user: 0, support: 0, moderator: 1, admin: 2 }[Viewer.PlatformRole];
	const Waiting = [
		{ Count: Queues.Escalations, Text: T.Count(Queues.Escalations, "{n} escalated report", "{n} escalated reports"), Href: "/platform/escalations", Needs: 1 },
		{ Count: Queues.Appeals, Text: T.Count(Queues.Appeals, "{n} open appeal", "{n} open appeals"), Href: "/platform/escalations?view=appeals", Needs: 1 },
		{ Count: Queues.Tickets, Text: T.Count(Queues.Tickets, "{n} support ticket", "{n} support tickets"), Href: "/platform/tickets", Needs: 0 },
		{ Count: Queues.Claims, Text: T.Count(Queues.Claims, "{n} business claim", "{n} business claims"), Href: "/platform/businesses", Needs: 1 },
		{ Count: Queues.Sponsorships, Text: T.Count(Queues.Sponsorships, "{n} sponsorship to review", "{n} sponsorships to review"), Href: "/platform/sponsorships", Needs: 1 },
		{ Count: Queues.Ambassadors, Text: T.Count(Queues.Ambassadors, "{n} ambassador application", "{n} ambassador applications"), Href: "/platform/ambassadors", Needs: 1 },
		{ Count: Queues.Pilots, Text: T.Count(Queues.Pilots, "{n} request for a pilot plan", "{n} requests for a pilot plan"), Href: "/platform/pilots", Needs: 2 },
		{ Count: Queues.Failing, Text: T.Count(Queues.Failing, "{n} subscription with a failed payment", "{n} subscriptions with a failed payment"), Href: "/platform/subscriptions?show=failing", Needs: 2 },
		{ Count: Queues.Webhooks, Text: T.Count(Queues.Webhooks, "{n} payment event with a problem", "{n} payment events with a problem"), Href: "/platform/subscriptions?show=webhooks", Needs: 2 },
	].filter((Item) => Item.Count > 0 && Item.Needs <= Rank);
	const Number = (Value: number) => Value.toLocaleString(T.Language);
	const Finished = Weeks.at(-2);
	const Before = Weeks.at(-3);
	const Change = Finished && Before && Before.Total > 0 ? Math.round(((Finished.Total - Before.Total) / Before.Total) * 100) : null;
	return (
		<div>
			<PageHeader Title={T("Overview")} />
			<section aria-labelledby="waiting" className="mb-9">
				<h2 id="waiting" className="mb-1 text-lg">{T("Waiting for you")}</h2>
				{Waiting.length === 0 ? <p className="flex items-center gap-2 border-y border-line py-4 text-muted"><CheckCircle2 className="size-4 text-brand" aria-hidden />{T("Nothing is waiting.")}</p> : (
					<ul className="divide-y divide-line border-y border-line sm:grid sm:grid-cols-2 sm:gap-x-10 sm:divide-y-0">
						{Waiting.map((Item) => (
							<li key={Item.Href} className="sm:-mb-px sm:border-b sm:border-line">
								<Link href={Item.Href} className="-mx-2 flex min-h-11 items-center justify-between gap-3 rounded-sm px-2 font-medium hover:bg-hover">{Item.Text}<ChevronRight className="size-4 text-muted" aria-hidden /></Link>
							</li>
						))}
					</ul>
				)}
			</section>
			<Figures className="mb-9" Items={[
				{ Label: T("Last full week"), Value: Number(Finished?.Total ?? 0), Note: Change === null ? T("meaningful interactions") : T("{change}% on the week before", { change: `${Change > 0 ? "+" : ""}${Change}` }) },
				{ Label: T("People"), Value: Number(Overview.People), Note: T("{n} new in 7 days", { n: Number(Overview.Joined) }) },
				{ Label: T("Seen in 7 days"), Value: Number(Overview.Active), Note: Overview.People > 0 ? T("{n}% of everyone", { n: Math.round((Overview.Active / Overview.People) * 100) }) : undefined },
				{ Label: T("Communities"), Value: Number(Overview.Communities), Note: T("{n} with a post this week", { n: Number(Overview.LivingCommunities) }) },
			]} />
			<div className="space-y-10">
				<NorthStar T={T} Weeks={Weeks} />
				<ColumnChart Title={T("New accounts per week")} Data={Overview.Registrations.map((Row) => WeekColumn(T, Row.Week, Row.Total))} ValueLabel={T("New accounts")} />
			</div>
		</div>
	);
}
