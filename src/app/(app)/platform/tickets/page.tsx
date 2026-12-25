import Link from "next/link";

import { SupportTopics } from "@/features/account/labels";
import { TicketButtons } from "@/features/platform/forms";
import { OpenPlatform, type Search } from "@/features/platform/guard";
import { Nothing, Pager } from "@/features/platform/parts";
import { ListTickets } from "@/server/services/platform";
import { Badge, PageHeader, Tabs } from "@/ui/display";
import { Ago } from "@/ui/time";

export default async function TicketsPage(Props: { searchParams: Search }) {
	const { Viewer, T } = await OpenPlatform("support");
	const Search = await Props.searchParams;
	const Status = Search.show === "closed" ? "closed" : "open";
	const { Rows, HasMore } = await ListTickets(Viewer, Status, Number(Search.page));
	return (
		<div>
			<PageHeader Title={T("Support")} Description={T("Priority support first, then the oldest. Answers go out by email.")} />
			<Tabs Label={T("Filter")} Items={[{ Label: T("Open"), Href: "/platform/tickets", IsActive: Status === "open" }, { Label: T("Closed"), Href: "/platform/tickets?show=closed", IsActive: Status === "closed" }]} />
			{Rows.length === 0 ? <Nothing>{Status === "open" ? T("No tickets are waiting.") : T("Nothing here yet.")}</Nothing> : (
				<ul className="divide-y divide-line">
					{Rows.map((Row) => (
						<li key={Row.Id} className="py-5">
							<h2 className="flex flex-wrap items-center gap-2 font-semibold">{T(SupportTopics[Row.Topic as keyof typeof SupportTopics] ?? "Something else")}{Row.IsPriority && <Badge Tone="amber">{T("Priority support")}</Badge>}</h2>
							<p className="text-sm text-muted">{Row.UserId ? <Link href={`/platform/users/${encodeURIComponent(Row.UserId)}`} className="font-medium text-ink hover:underline">{Row.Name}</Link> : T("Not signed in")} · {Row.Email} · <Ago Value={Row.CreatedAt} Language={T.Language} /></p>
							<p className="mt-2 max-w-prose break-words whitespace-pre-line">{Row.Body}</p>
							{Row.Reply && <div className="mt-3 max-w-prose border-l-2 border-brand pl-4"><p className="text-sm text-muted">{T("Our answer")}</p><p className="break-words whitespace-pre-line">{Row.Reply}</p></div>}
							<div className="mt-3"><TicketButtons Id={Row.Id} Email={Row.Email} Status={Row.Status} /></div>
						</li>
					))}
				</ul>
			)}
			<Pager T={T} Path="/platform/tickets" Search={Search} HasMore={HasMore} />
		</div>
	);
}
