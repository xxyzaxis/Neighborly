import Link from "next/link";

import { OpenPlatform, type Search } from "@/features/platform/guard";
import { Nothing, Pager, SearchBar, Table } from "@/features/platform/parts";
import { ListUsers } from "@/server/services/platform";
import { Avatar, Badge, PageHeader, Tabs } from "@/ui/display";
import { FormatDate } from "@/ui/time";

export default async function UsersPage(Props: { searchParams: Search }) {
	const { Viewer, T } = await OpenPlatform("support");
	const Search = await Props.searchParams;
	const { Rows, HasMore, Total } = await ListUsers(Viewer, { Query: Search.q, Show: Search.show, Page: Number(Search.page) });
	const Views = [{ Key: undefined, Label: T("Everyone") }, { Key: "suspended", Label: T("Suspended") }, { Key: "unconfirmed", Label: T("Email not confirmed") }, { Key: "staff", Label: T("Platform team") }];
	const Roles = { user: "", support: T("Support"), moderator: T("Platform moderator"), admin: T("Platform administrator") };
	return (
		<div>
			<PageHeader Title={T("Users")} Description={T.Count(Total, "{n} account", "{n} accounts")} />
			<SearchBar T={T} Label={T("Name, email, or account ID")} Value={Search.q} Keep={{ show: Search.show }} />
			<Tabs Label={T("Filter")} className="mt-3 mb-1" Items={Views.map((View) => ({ Label: View.Label, Href: `/platform/users?${new URLSearchParams({ ...(View.Key ? { show: View.Key } : {}), ...(Search.q ? { q: Search.q } : {}) })}`, IsActive: Search.show === View.Key }))} />
			{Rows.length === 0 ? <Nothing>{T("No account matches.")}</Nothing> : (
				<Table Label={T("Users")} Head={[{ Label: T("Person") }, { Label: T("Communities"), className: "hidden text-right sm:table-cell" }, { Label: T("Joined"), className: "hidden sm:table-cell" }, { Label: T("Status") }]}>
					{Rows.map((Row) => (
						<tr key={Row.Id}>
							<td className="w-full max-w-0">
								<Link href={`/platform/users/${encodeURIComponent(Row.Id)}`} className="flex items-center gap-3 hover:underline">
									<Avatar Name={Row.Name} Image={Row.Image} Size="sm" />
									<span className="min-w-0"><span className="block truncate font-medium">{Row.Name}</span><span className="block truncate text-muted">{Row.Email}</span></span>
								</Link>
							</td>
							<td className="hidden text-right tabular-nums sm:table-cell">{Row.Communities}</td>
							<td className="hidden whitespace-nowrap text-muted sm:table-cell">{FormatDate(Row.CreatedAt, T.Language)}</td>
							<td>
								<span className="flex flex-col items-start gap-1">
									{Row.SuspendedUntil && Row.SuspendedUntil > new Date() ? <Badge Tone="danger">{T("Suspended")}</Badge> : !Row.EmailVerified ? <Badge Tone="amber">{T("Unconfirmed")}</Badge> : Row.Role === "user" && <span className="text-muted">{T("Active")}</span>}
									{Row.Role !== "user" && <Badge Tone="sky">{Roles[Row.Role]}</Badge>}
								</span>
							</td>
						</tr>
					))}
				</Table>
			)}
			<Pager T={T} Path="/platform/users" Search={Search} HasMore={HasMore} />
		</div>
	);
}
