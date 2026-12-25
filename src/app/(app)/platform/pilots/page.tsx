import Link from "next/link";

import { OpenPlatform, type Search } from "@/features/platform/guard";
import { Nothing, Pager } from "@/features/platform/parts";
import { DeclinePilotButton, GrantPilotButton, RevokePilotButton } from "@/features/platform/pilot-forms";
import { ListPilotRequests, ListPilots } from "@/server/services/pilots";
import { Badge, PageHeader, Tabs } from "@/ui/display";
import { Ago, FormatDate } from "@/ui/time";

export default async function PilotsPage(Props: { searchParams: Search }) {
	const { Viewer, T } = await OpenPlatform("admin");
	const Search = await Props.searchParams;
	const Show = Search.show === "ended" ? "ended" : "running";
	const [Requests, { Rows, HasMore }] = await Promise.all([ListPilotRequests(Viewer), ListPilots(Viewer, Show, Number(Search.page) || 1)]);
	const Kinds = { community: T("Community"), business: T("Business"), organization: T("Organization") };
	const Title = (Item: { Name: string; Link: string | null }) => (Item.Link ? <Link href={Item.Link} className="hover:underline">{Item.Name}</Link> : Item.Name);
	const When = (Value: Date) => FormatDate(Value, T.Language, { dateStyle: "long" });
	return (
		<div>
			<PageHeader Title={T("Pilots")} Description={T("Paid tools for free, for a limited time. A pilot ends by itself, never touches Stripe, and does nothing while a paid plan is active.")} />
			{Requests.length > 0 && (
				<section aria-labelledby="requests" className="mb-9">
					<h2 id="requests" className="border-b border-line pb-2 text-lg">{T("Waiting for an answer")}</h2>
					<ul className="divide-y divide-line">
						{Requests.map((Item) => (
							<li key={Item.Id} className="grid gap-x-8 gap-y-3 py-5 lg:grid-cols-[minmax(0,1fr)_auto]">
								<div className="min-w-0">
									<h3 className="font-semibold wrap-anywhere">{Title(Item)}</h3>
									<p className="text-sm text-muted">{Kinds[Item.Target.Kind]}{Item.Person && <> · <Link href={`/platform/users/${encodeURIComponent(Item.Person.Id)}`} className="font-medium text-ink hover:underline">{Item.Person.Name}</Link></>} · <Ago Value={Item.CreatedAt} Language={T.Language} /></p>
									<p className="mt-2 max-w-prose whitespace-pre-line wrap-anywhere">{Item.Note}</p>
								</div>
								<div className="flex flex-wrap items-start gap-2"><GrantPilotButton Target={Item.Target} Name={Item.Name} IsPrimary /><DeclinePilotButton Id={Item.Id} Name={Item.Name} /></div>
							</li>
						))}
					</ul>
				</section>
			)}
			<Tabs Label={T("Filter")} Items={[{ Label: T("Running"), Href: "/platform/pilots", IsActive: Show === "running" }, { Label: T("Ended"), Href: "/platform/pilots?show=ended", IsActive: Show === "ended" }]} />
			{Rows.length === 0 ? <Nothing>{Show === "running" ? T("No pilot is running. Start one from the list of communities, organizations, or businesses.") : T("Nothing here yet.")}</Nothing> : (
				<ul className="divide-y divide-line">
					{Rows.map((Row) => (
						<li key={Row.Id} className="grid gap-x-8 gap-y-3 py-4 lg:grid-cols-[minmax(0,1fr)_auto]">
							<div className="min-w-0">
								<h3 className="flex flex-wrap items-center gap-2 font-semibold wrap-anywhere">{Title(Row)}<Badge>{Row.Plan}</Badge>{Show === "running" && Row.IsPaid && <Badge Tone="brand">{T("Paid plan active, pilot not used")}</Badge>}</h3>
								<p className="text-sm text-muted">{Kinds[Row.Target.Kind]} · {Show === "running" ? T("Pilot, free until {date}", { date: When(Row.EndsAt) }) : Row.IsReplaced ? T("Replaced by a new pilot") : Row.RevokedAt ? T("Ended early on {date}", { date: When(Row.RevokedAt) }) : T("Ended on {date}", { date: When(Row.EndsAt) })}{Row.By && ` · ${Row.By}`}</p>
								<p className="mt-1 max-w-prose text-sm wrap-anywhere">{Row.Reason}</p>
								{Row.RevokedReason && <p className="mt-1 max-w-prose text-sm wrap-anywhere text-muted">{T("Reason")}: {Row.RevokedReason}</p>}
							</div>
							{Show === "running" && <div className="flex flex-wrap items-start gap-2"><GrantPilotButton Target={Row.Target} Name={Row.Name} Current={{ Plan: Row.PlanKey, Until: Row.EndsAt.toISOString().slice(0, 10), Reason: Row.Reason }} /><RevokePilotButton Id={Row.Id} Name={Row.Name} /></div>}
						</li>
					))}
				</ul>
			)}
			<Pager T={T} Path="/platform/pilots" Search={Search} HasMore={HasMore} />
		</div>
	);
}
