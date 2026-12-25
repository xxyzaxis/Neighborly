import { FileText } from "lucide-react";
import Link from "next/link";

import { ChangeButtons, ClaimButtons, PlaceBusinessForm, RemoveOwnerButton } from "@/features/platform/forms";
import { OpenPlatform, type Search } from "@/features/platform/guard";
import { GrantPilotButton } from "@/features/platform/pilot-forms";
import { Nothing, Pager, SearchBar } from "@/features/platform/parts";
import { BusinessCategories } from "@/lib/catalog";
import { ListChanges, ListClaims, ListManagedBusinesses, ListUnplaced } from "@/server/services/businesses";
import { Badge, PageHeader, Tabs } from "@/ui/display";
import { FormatDate } from "@/ui/time";

export default async function BusinessesPage(Props: { searchParams: Search }) {
	const { Viewer, T } = await OpenPlatform("moderator");
	const Search = await Props.searchParams;
	const Status = Search.show === "approved" || Search.show === "rejected" ? Search.show : "pending";
	const Managed = Search.show === "managed" ? await ListManagedBusinesses(Viewer, { Query: Search.q, Page: Number(Search.page) }) : null;
	const [{ Items, HasMore }, Changes, Unplaced] = await Promise.all([ListClaims(Viewer, { Status, Page: Number(Search.page) || 1 }), Status === "pending" ? ListChanges(Viewer) : [], Status === "pending" ? ListUnplaced(Viewer) : []]);
	const Kind = (Key: string) => T(BusinessCategories[Key as keyof typeof BusinessCategories] ?? "Other services");
	const Views = [{ Key: "pending", Label: T("Waiting") }, { Key: "approved", Label: T("Approved") }, { Key: "rejected", Label: T("Declined") }, { Key: "managed", Label: T("Managed") }];
	return (
		<div>
			<PageHeader Title={T("Businesses")} Description={T("People asking to manage a listing. Check that they really represent the business.")} />
			<Tabs Label={T("Filter")} Items={Views.map((View) => ({ Label: View.Label, Href: `/platform/businesses?show=${View.Key}`, IsActive: (Managed ? "managed" : Status) === View.Key }))} />
			{Managed && (
				<div className="mt-4">
					<SearchBar T={T} Label={T("Name of the business or the manager")} Value={Search.q} Keep={{ show: "managed" }} />
					{Managed.Items.length === 0 ? <div className="mt-4"><Nothing>{Search.q ? T("Nothing here yet.") : T("No business is managed by anyone yet.")}</Nothing></div> : (
						<ul className="mt-2 divide-y divide-line">
							{Managed.Items.map((Item) => (
								<li key={Item.Id} className="flex flex-wrap items-center justify-between gap-x-8 gap-y-3 py-4">
									<div className="min-w-0"><h2 className="font-semibold"><Link href={`/directory/${Item.Slug}`} className="hover:underline">{Item.Name}</Link></h2><p className="text-sm text-muted">{Kind(Item.Category)} · <Link href={`/platform/users/${encodeURIComponent(Item.Owner.Id)}`} className="font-medium text-ink hover:underline">{Item.Owner.Name}</Link></p></div>
									<div className="flex flex-wrap items-start gap-2">{Viewer.PlatformRole === "admin" && <GrantPilotButton Target={{ Kind: "business", Id: Item.Id }} Name={Item.Name} />}{Item.Owner.Id !== Viewer.Id && <RemoveOwnerButton BusinessId={Item.Id} Business={Item.Name} Person={Item.Owner.Name} />}</div>
								</li>
							))}
						</ul>
					)}
				</div>
			)}
			{!Managed && Changes.length > 0 && (
				<section className="mt-6 mb-8">
					<h2 className="border-b border-line pb-2 text-lg">{T("New names and categories")}</h2>
					<p className="mt-2 text-sm text-muted">{T("These businesses are verified. Neighbors see the old name until you decide.")}</p>
					<ul className="divide-y divide-line">
						{Changes.map((Item) => (
							<li key={Item.Id} className="grid gap-x-8 gap-y-3 py-5 lg:grid-cols-[minmax(0,1fr)_auto]">
								<div className="min-w-0">
									<h3 className="flex flex-wrap items-center gap-2 font-semibold wrap-anywhere">{Item.Name}{Item.IsFlagged && <Badge Tone="danger">{T("Sounds official or taken")}</Badge>}</h3>
									<p className="mt-1 text-sm">{T("Now")}: <Link href={`/directory/${Item.Slug}`} className="font-medium hover:underline">{Item.OldName}</Link>{Item.OldCategory !== Item.Category && `, ${Kind(Item.OldCategory)} → ${Kind(Item.Category)}`}</p>
									<p className="mt-1 text-sm text-muted">{Item.Person && <><Link href={`/platform/users/${encodeURIComponent(Item.Person.Id)}`} className="font-medium text-ink hover:underline">{Item.Person.Name}</Link> · </>}{FormatDate(Item.CreatedAt, T.Language)}</p>
								</div>
								<ChangeButtons Id={Item.Id} Name={Item.Name} IsFlagged={Item.IsFlagged} />
							</li>
						))}
					</ul>
				</section>
			)}
			{!Managed && Unplaced.length > 0 && (
				<section className="mt-6 mb-8">
					<h2 className="border-b border-line pb-2 text-lg">{T("Businesses without a place")}</h2>
					<p className="mt-2 text-sm text-muted">{T("They stay in the directory, at the end of every list. The owner is asked for the town or neighborhood. If nobody manages the page, set it here.")}</p>
					<ul className="divide-y divide-line">
						{Unplaced.map((Item) => (
							<li key={Item.Id} className="flex flex-wrap items-center justify-between gap-x-8 gap-y-3 py-4">
								<div className="min-w-0"><h3 className="font-semibold"><Link href={`/directory/${Item.Slug}`} className="hover:underline">{Item.Name}</Link></h3><p className="text-sm text-muted">{[Item.Address, Item.ServiceArea, Item.Owner ? Item.Owner.Name : T("Nobody manages it")].filter(Boolean).join(" · ")}</p></div>
								<PlaceBusinessForm BusinessId={Item.Id} Name={Item.Name} />
							</li>
						))}
					</ul>
				</section>
			)}
			{!Managed && Changes.length + Unplaced.length > 0 && <h2 className="border-b border-line pb-2 text-lg">{T("Requests to manage a business")}</h2>}
			{Managed ? null : Items.length === 0 ? <Nothing>{Status === "pending" ? T("No requests are waiting.") : T("Nothing here yet.")}</Nothing> : (
				<ul className="divide-y divide-line">
					{Items.map((Item) => (
						<li key={Item.Id} className="grid gap-x-8 gap-y-3 py-5 lg:grid-cols-[minmax(0,1fr)_auto]">
							<div className="min-w-0">
								<h2 className="font-semibold"><Link href={`/directory/${Item.Business.Slug}`} className="hover:underline">{Item.Business.Name}</Link>{Item.Status === "pending" && Item.Rivals > 0 && <Badge Tone="amber" className="ml-2">{T.Count(Item.Rivals + 1, "{n} person claims this", "{n} people claim this")}</Badge>}{Item.Status === "pending" && Item.IsFlagged && <Badge Tone="danger" className="ml-2">{T("Sounds official")}</Badge>}</h2>
								<p className="text-sm text-muted">{[T(BusinessCategories[Item.Business.Category as keyof typeof BusinessCategories] ?? "Other services"), Item.Business.Address, Item.Business.Website].filter(Boolean).join(" · ")}</p>
								<p className="mt-2 break-words whitespace-pre-line">{Item.Evidence}</p>
								<p className="mt-2 text-sm text-muted"><Link href={`/platform/users/${encodeURIComponent(Item.Person.Id)}`} className="font-medium text-ink hover:underline">{Item.Person.Name}</Link> · {Item.Person.Email} · {FormatDate(Item.CreatedAt, T.Language)}</p>
								{Item.HasDocument && (Item.DocumentId ? <a href={`/api/media/${Item.DocumentId}`} target="_blank" rel="noreferrer" className="mt-2 inline-flex min-h-9 items-center gap-2 text-sm font-medium underline underline-offset-2"><FileText className="size-4" aria-hidden />{T("Open the document")}</a> : <p className="mt-2 text-sm text-muted">{T("A document is attached. Only platform administrators can open it.")}</p>)}
								{Item.DecisionNote && <p className="mt-2 text-sm">{T("Reason")}: {Item.DecisionNote}</p>}
							</div>
							{Item.Status === "pending" && <ClaimButtons Id={Item.Id} Business={Item.Business.Name} Person={Item.Person.Name} Rivals={Item.Rivals} />}
							{Item.Status === "approved" && (Item.Business.OwnerId === Item.Person.Id ? <div className="flex flex-wrap items-start gap-2">{Viewer.PlatformRole === "admin" && <GrantPilotButton Target={{ Kind: "business", Id: Item.Business.Id }} Name={Item.Business.Name} />}{Item.Person.Id !== Viewer.Id && <RemoveOwnerButton BusinessId={Item.Business.Id} Business={Item.Business.Name} Person={Item.Person.Name} />}</div> : <p className="text-sm text-muted">{T("No longer manages it")}</p>)}
						</li>
					))}
				</ul>
			)}
			<Pager T={T} Path="/platform/businesses" Search={Search} HasMore={Managed?.HasMore ?? HasMore} />
		</div>
	);
}
