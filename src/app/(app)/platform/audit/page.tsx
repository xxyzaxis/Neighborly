import Link from "next/link";

import { AreaLabel, DescribeAction, ListFacts } from "@/features/platform/audit";
import { OpenPlatform, type Search } from "@/features/platform/guard";
import { Nothing, Pager, SearchBar, Table } from "@/features/platform/parts";
import { ListAudit } from "@/server/services/platform";
import { ButtonClass } from "@/ui/button";
import { PageHeader } from "@/ui/display";
import { FormatDate } from "@/ui/time";

export default async function AuditPage(Props: { searchParams: Search }) {
	const { Viewer, T } = await OpenPlatform("admin");
	const Search = await Props.searchParams;
	const { Rows, HasMore, Areas } = await ListAudit(Viewer, { Area: Search.area, Query: Search.q, Page: Number(Search.page) });
	const Raw = (Data: Record<string, unknown>) => Object.entries(Data).filter(([, Value]) => Value !== null && Value !== "").map(([Key, Value]) => `${Key}: ${typeof Value === "object" ? JSON.stringify(Value) : String(Value)}`).join(" · ");
	return (
		<div>
			<PageHeader Title={T("Audit log")} Description={T("Every sensitive action by staff, administrators, and the payment system. Entries cannot be edited.")} />
			<SearchBar T={T} Label={T("Person, action, or ID")} Value={Search.q} Keep={{ area: Search.area }} />
			<nav aria-label={T("Area")} className="mt-3 mb-3 flex flex-wrap gap-1.5">
				{[undefined, ...Areas].map((Area) => <Link key={Area ?? "all"} href={`/platform/audit${Area ? `?area=${encodeURIComponent(Area)}` : ""}`} aria-current={Search.area === Area ? "page" : undefined} className={`${ButtonClass({ Kind: Search.area === Area ? "secondary" : "ghost", Size: "sm" })}`}>{Area ? AreaLabel(T, Area) : T("Everything")}</Link>)}
			</nav>
			{Rows.length === 0 ? <Nothing>{T("No entries match.")}</Nothing> : (
				<Table Label={T("Audit log")} Head={[{ Label: T("Action") }, { Label: T("By"), className: "hidden sm:table-cell" }, { Label: T("When"), className: "hidden sm:table-cell" }]}>
					{Rows.map((Row) => (
						<tr key={Row.Id}>
							<td className="w-full max-w-0">
								<span className="block font-medium wrap-anywhere">{Row.Href ? <Link href={Row.Href} className="hover:underline">{DescribeAction(T, Row)}</Link> : DescribeAction(T, Row)}</span>
								<span className="block text-muted sm:hidden">{Row.ActorName ?? T("System")} · {FormatDate(Row.CreatedAt, T.Language, { dateStyle: "medium", timeStyle: "short" })}</span>
								<span className="line-clamp-3 break-words text-muted">{[Row.Community, ...ListFacts(T, Row.Data)].filter(Boolean).join(" · ")}</span>
								<details className="text-xs text-muted"><summary className="inline-flex min-h-7 items-center">{T("Codes for support")}</summary><span className="block font-mono wrap-anywhere">{[Row.Action, Row.TargetType && `${Row.TargetType} ${Row.TargetId}`, Raw(Row.Data)].filter(Boolean).join(" · ")}</span></details>
							</td>
							<td className="hidden max-w-40 truncate sm:table-cell">{Row.ActorId ? <Link href={`/platform/users/${encodeURIComponent(Row.ActorId)}`} className="hover:underline">{Row.ActorName}</Link> : <span className="text-muted">{T("System")}</span>}</td>
							<td className="hidden whitespace-nowrap text-muted sm:table-cell">{FormatDate(Row.CreatedAt, T.Language, { dateStyle: "medium", timeStyle: "short" })}</td>
						</tr>
					))}
				</Table>
			)}
			<Pager T={T} Path="/platform/audit" Search={Search} HasMore={HasMore} />
		</div>
	);
}
