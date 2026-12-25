import Link from "next/link";

import { AppealList } from "@/features/moderation/appeal-list";
import { ActionLabel } from "@/features/moderation/labels";
import { EscalationButton } from "@/features/platform/forms";
import { OpenPlatform, type Search } from "@/features/platform/guard";
import { Nothing, Pager } from "@/features/platform/parts";
import { ReportReasons } from "@/lib/catalog";
import { ListAppeals } from "@/server/services/appeals";
import { ListEscalations } from "@/server/services/moderation";
import { Avatar, Badge, PageHeader, Tabs } from "@/ui/display";
import { Ago, FormatDate } from "@/ui/time";

export default async function EscalationsPage(Props: { searchParams: Search }) {
	const { Viewer, T } = await OpenPlatform("moderator");
	const Search = await Props.searchParams;
	const IsAppeals = Search.view === "appeals";
	const Filter = Search.show === "decided" ? "decided" : "open";
	const Page = Math.max(0, (Number(Search.page) || 1) - 1);
	const Escalations = IsAppeals ? null : await ListEscalations(Viewer, { Filter, Page });
	const Appeals = IsAppeals ? await ListAppeals(Viewer, { Filter, Page }) : null;
	const Kinds = { post: T("Post"), comment: T("Comment"), message: T("Private message"), review: T("Review"), business: T("Business"), person: T("Person") };
	const Levels = { high: { Label: T("High"), Tone: "danger" as const }, medium: { Label: T("Medium"), Tone: "amber" as const }, low: { Label: T("Low"), Tone: "neutral" as const } };
	const Views = [{ Href: "", Label: T("Reports"), IsActive: !IsAppeals && Filter === "open" }, { Href: "?show=decided", Label: T("Decided reports"), IsActive: !IsAppeals && Filter === "decided" }, { Href: "?view=appeals", Label: T("Appeals"), IsActive: IsAppeals && Filter === "open" }, { Href: "?view=appeals&show=decided", Label: T("Decided appeals"), IsActive: IsAppeals && Filter === "decided" }];
	return (
		<div>
			<PageHeader Title={T("Escalations")} Description={T("Reports that communities passed on, reports outside any community, and appeals. Most urgent first.")} />
			<Tabs Label={T("Filter")} Items={Views.map((View) => ({ ...View, Href: `/platform/escalations${View.Href}` }))} />
			{Escalations && (Escalations.Cases.length === 0 ? <Nothing>{Filter === "open" ? T("No reports are waiting.") : T("Nothing here yet.")}</Nothing> : (
				<ul className="divide-y divide-line">
					{Escalations.Cases.map((Case) => (
						<li key={Case.Id} className="py-6">
							<div className="mb-2 flex flex-wrap items-center gap-2 text-sm">
								{Filter === "open" ? <Badge Tone={Levels[Case.Level].Tone}>{Levels[Case.Level].Label}</Badge> : <Badge>{Case.Status === "dismissed" ? T("Dismissed") : T("Action taken")}</Badge>}
								<span className="font-medium">{Kinds[Case.Kind]}</span>
								<span className="text-muted">{Case.Community?.Name ?? T("Outside communities")} · <Ago Value={Case.OpenedAt} Language={T.Language} /></span>
								{Case.IsRemoved && <Badge>{T("Already removed")}</Badge>}
							</div>
							<div className="grid gap-x-8 gap-y-4 lg:grid-cols-[minmax(0,1fr)_15rem]">
								<div className="min-w-0">
									<blockquote className="border-l-2 border-line-strong/50 pl-4">
										{Case.Snapshot.Title && <p className="font-medium">{Case.Snapshot.Title}</p>}
										<p className="max-h-72 overflow-y-auto break-words whitespace-pre-line">{Case.Snapshot.Body || (!Case.Snapshot.Title && T("No text"))}</p>
									</blockquote>
									{Case.IsChanged && <p className="mt-2 text-sm text-clay">{T("The text was changed after it was reported. This is the reported version.")}</p>}
									<ul className="mt-3 space-y-1.5 text-sm">
										{Case.Reports.slice(0, 5).map((Report) => (
											<li key={Report.Id}><span className="font-medium">{T(ReportReasons[Report.Reason as keyof typeof ReportReasons] ?? "Something else")}</span> <span className="text-muted">{Report.ReporterName ?? T("Deleted account")}{Report.Earlier > 0 && ` · ${T("{upheld} of {n} earlier reports confirmed", { upheld: Report.Upheld, n: Report.Earlier })}`}</span>{Report.Details && <span className="block break-words">{Report.Details}</span>}</li>
										))}
										{Case.Reports.length > 5 && <li className="text-muted">{T.Count(Case.Reports.length - 5, "and {n} more report", "and {n} more reports")}</li>}
									</ul>
									{Case.Note && <p className="mt-3 text-sm"><span className="text-muted">{T("Note")}:</span> {Case.Note}</p>}
								</div>
								<div className="space-y-3">
									{Case.Person && <Link href={`/platform/users/${encodeURIComponent(Case.Person.Id)}`} className="flex items-center gap-2.5 hover:underline"><Avatar Name={Case.Person.Name} Image={Case.Person.Image} Size="sm" /><span className="min-w-0"><span className="block truncate font-medium">{Case.Person.Name}</span><span className="block text-sm text-muted">{Case.Prior.length > 0 ? T.Count(Case.Prior.length, "{n} earlier decision", "{n} earlier decisions") : T("No earlier decisions")}</span></span></Link>}
									{Case.Prior.length > 0 && <ul className="text-sm text-muted">{Case.Prior.slice(0, 3).map((Item) => <li key={Item.Id}>{ActionLabel(T, Item.Kind)} · {FormatDate(Item.CreatedAt, T.Language)}{Item.IsReversed && ` · ${T("reversed")}`}</li>)}</ul>}
									{Filter === "open" && (Case.IsOwnReport ? <p className="text-sm text-muted">{T("You reported this yourself, so someone else has to decide.")}</p> : <EscalationButton ReportId={Case.Id} HasContent={Case.Kind !== "person" && !Case.IsDeleted} IsRemoved={Case.IsRemoved} HasPerson={Case.Person !== null} HasCommunity={Case.Community !== null} />)}
								</div>
							</div>
						</li>
					))}
				</ul>
			))}
			{Appeals && (Appeals.Appeals.length === 0 ? <Nothing>{Filter === "open" ? T("No appeals are waiting.") : T("Nothing here yet.")}</Nothing> : <AppealList Appeals={Appeals.Appeals} HasCommunity />)}
			<Pager T={T} Path="/platform/escalations" Search={Search} HasMore={Escalations?.HasMore ?? Appeals?.HasMore ?? false} />
		</div>
	);
}
