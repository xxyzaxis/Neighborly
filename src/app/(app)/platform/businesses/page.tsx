import { FileText } from "lucide-react";
import Link from "next/link";

import { ClaimButtons } from "@/features/platform/forms";
import { OpenPlatform, type Search } from "@/features/platform/guard";
import { Nothing, Pager } from "@/features/platform/parts";
import { BusinessCategories } from "@/lib/catalog";
import { ListClaims } from "@/server/services/businesses";
import { PageHeader, Tabs } from "@/ui/display";
import { FormatDate } from "@/ui/time";

export default async function BusinessesPage(Props: { searchParams: Search }) {
	const { Viewer, T } = await OpenPlatform("moderator");
	const Search = await Props.searchParams;
	const Status = Search.show === "approved" || Search.show === "rejected" ? Search.show : "pending";
	const { Items, HasMore } = await ListClaims(Viewer, { Status, Page: Number(Search.page) || 1 });
	const Views = [{ Key: "pending", Label: T("Waiting") }, { Key: "approved", Label: T("Approved") }, { Key: "rejected", Label: T("Declined") }];
	return (
		<div>
			<PageHeader Title={T("Businesses")} Description={T("People asking to manage a listing. Check that they really represent the business.")} />
			<Tabs Label={T("Filter")} Items={Views.map((View) => ({ Label: View.Label, Href: `/platform/businesses?show=${View.Key}`, IsActive: Status === View.Key }))} />
			{Items.length === 0 ? <Nothing>{Status === "pending" ? T("No requests are waiting.") : T("Nothing here yet.")}</Nothing> : (
				<ul className="divide-y divide-line">
					{Items.map((Item) => (
						<li key={Item.Id} className="grid gap-x-8 gap-y-3 py-5 lg:grid-cols-[minmax(0,1fr)_auto]">
							<div className="min-w-0">
								<h2 className="font-semibold"><Link href={`/directory/${Item.Business.Slug}`} className="hover:underline">{Item.Business.Name}</Link></h2>
								<p className="text-sm text-muted">{[T(BusinessCategories[Item.Business.Category as keyof typeof BusinessCategories] ?? "Other services"), Item.Business.Address, Item.Business.Website].filter(Boolean).join(" · ")}</p>
								<p className="mt-2 break-words whitespace-pre-line">{Item.Evidence}</p>
								<p className="mt-2 text-sm text-muted"><Link href={`/platform/users/${encodeURIComponent(Item.Person.Id)}`} className="font-medium text-ink hover:underline">{Item.Person.Name}</Link> · {Item.Person.Email} · {FormatDate(Item.CreatedAt, T.Language)}</p>
								{Item.HasDocument && (Item.DocumentId ? <a href={`/api/media/${Item.DocumentId}`} target="_blank" rel="noreferrer" className="mt-2 inline-flex min-h-9 items-center gap-2 text-sm font-medium underline underline-offset-2"><FileText className="size-4" aria-hidden />{T("Open the document")}</a> : <p className="mt-2 text-sm text-muted">{T("A document is attached. Only platform administrators can open it.")}</p>)}
								{Item.DecisionNote && <p className="mt-2 text-sm">{T("Reason")}: {Item.DecisionNote}</p>}
							</div>
							{Item.Status === "pending" && <ClaimButtons Id={Item.Id} Business={Item.Business.Name} Person={Item.Person.Name} />}
						</li>
					))}
				</ul>
			)}
			<Pager T={T} Path="/platform/businesses" Search={Search} HasMore={HasMore} />
		</div>
	);
}
