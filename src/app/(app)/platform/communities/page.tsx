import Link from "next/link";

import { CommunityButtons, VerifyOrganizationButton } from "@/features/platform/forms";
import { GrantPilotButton } from "@/features/platform/pilot-forms";
import { OpenPlatform, type Search } from "@/features/platform/guard";
import { Nothing, Pager, SearchBar, Table } from "@/features/platform/parts";
import { CommunityKinds, OrganizationKinds, type OrganizationKind } from "@/lib/catalog";
import { ListCommunitiesForPlatform, ListOrganizationsForPlatform } from "@/server/services/platform";
import { PageHeader, Tabs, VerifiedMark } from "@/ui/display";
import { FormatDate } from "@/ui/time";

export default async function CommunitiesPage(Props: { searchParams: Search }) {
	const { Viewer, T } = await OpenPlatform("support");
	const Search = await Props.searchParams;
	const IsAdmin = Viewer.PlatformRole === "admin";
	const IsOrganizations = Search.show === "organizations";
	const Views = [{ Key: undefined, Label: T("Open") }, { Key: "unverified", Label: T("Not verified") }, { Key: "verified", Label: T("Verified") }, { Key: "closed", Label: T("Closed") }, { Key: "organizations", Label: T("Organizations") }];
	const Listed = IsOrganizations ? null : await ListCommunitiesForPlatform(Viewer, { Query: Search.q, Show: Search.show, Page: Number(Search.page) });
	const Organizations = IsOrganizations ? await ListOrganizationsForPlatform(Viewer) : [];
	return (
		<div>
			<PageHeader Title={T("Communities")} />
			{!IsOrganizations && <SearchBar T={T} Label={T("Name or address")} Value={Search.q} Keep={{ show: Search.show }} />}
			<Tabs Label={T("Filter")} className="mt-3 mb-1" Items={Views.map((View) => ({ Label: View.Label, Href: `/platform/communities${View.Key ? `?show=${View.Key}` : ""}`, IsActive: Search.show === View.Key }))} />
			{Listed && (Listed.Rows.length === 0 ? <Nothing>{T("No community matches.")}</Nothing> : (
				<Table Label={T("Communities")} Head={[{ Label: T("Community") }, { Label: T("Members"), className: "hidden text-right sm:table-cell" }, { Label: T("Reports"), className: "hidden text-right sm:table-cell" }, { Label: T("Created"), className: "hidden lg:table-cell" }, ...(IsAdmin ? [{ Label: T("Actions"), IsHidden: true }] : [])]}>
					{Listed.Rows.map((Row) => (
						<tr key={Row.Id}>
							<td className="w-full max-w-0">
								<span className="block truncate font-medium">{Row.DeletedAt ? Row.Name : <Link href={`/c/${Row.Slug}`} className="hover:underline">{Row.Name}</Link>} {Row.VerifiedAt && <VerifiedMark Label={T("Verified")} />}</span>
								<span className="block truncate text-muted">{T(CommunityKinds[Row.Kind])} · {Row.Owner ?? T("no owner")}{Row.Organization && ` · ${Row.Organization}`}</span>
								<span className="block text-muted sm:hidden">{T.Count(Row.Members, "{n} member", "{n} members")}{Row.DeletedAt && ` · ${T("closed {date}", { date: FormatDate(Row.DeletedAt, T.Language) })}`}</span>
							</td>
							<td className="hidden text-right tabular-nums sm:table-cell">{Row.Members}</td>
							<td className="hidden text-right tabular-nums sm:table-cell">{Row.Reports || <span className="text-muted">0</span>}</td>
							<td className="hidden whitespace-nowrap text-muted lg:table-cell">{FormatDate(Row.CreatedAt, T.Language)}</td>
							{IsAdmin && <td><span className="flex flex-col items-end gap-1 sm:flex-row sm:justify-end">{!Row.DeletedAt && <GrantPilotButton Target={{ Kind: "community", Id: Row.Id }} Name={Row.Name} />}<CommunityButtons Id={Row.Id} Name={Row.Name} IsVerified={Row.VerifiedAt !== null} IsClosed={Row.DeletedAt !== null} /></span></td>}
						</tr>
					))}
				</Table>
			))}
			{IsOrganizations && (Organizations.length === 0 ? <Nothing>{T("No organizations yet.")}</Nothing> : (
				<Table Label={T("Organizations")} Head={[{ Label: T("Organization") }, { Label: T("Communities"), className: "hidden text-right sm:table-cell" }, { Label: T("Created"), className: "hidden sm:table-cell" }, ...(IsAdmin ? [{ Label: T("Actions"), IsHidden: true }] : [])]}>
					{Organizations.map((Row) => (
						<tr key={Row.Id}>
							<td className="w-full max-w-0"><span className="block truncate font-medium">{Row.Name} {Row.VerifiedAt && <VerifiedMark Label={T("Verified")} />}</span><span className="block truncate text-muted">{T(OrganizationKinds[Row.Kind as OrganizationKind] ?? "Something else")} · {Row.Owner ?? T("no owner")}</span></td>
							<td className="hidden text-right tabular-nums sm:table-cell">{Row.Communities}</td>
							<td className="hidden whitespace-nowrap text-muted sm:table-cell">{FormatDate(Row.CreatedAt, T.Language)}</td>
							{IsAdmin && <td className="whitespace-nowrap"><span className="flex flex-col items-end gap-1 xl:flex-row xl:justify-end"><GrantPilotButton Target={{ Kind: "organization", Id: Row.Id }} Name={Row.Name} /><VerifyOrganizationButton Id={Row.Id} Name={Row.Name} IsVerified={Row.VerifiedAt !== null} /></span></td>}
						</tr>
					))}
				</Table>
			))}
			{Listed && <Pager T={T} Path="/platform/communities" Search={Search} HasMore={Listed.HasMore} />}
		</div>
	);
}
