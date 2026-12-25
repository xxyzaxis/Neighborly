import { Flag, ShieldCheck } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { LangOf } from "@/features/feed/text";
import { AppealForm } from "@/features/moderation/appeal-form";
import { ReportReasons } from "@/lib/catalog";
import { GetT } from "@/server/i18n";
import { ListMyDecisions } from "@/server/services/appeals";
import { ListMyReports } from "@/server/services/moderation";
import { RequirePageViewer } from "@/server/session";
import { Badge, Empty, PageHeader, Tabs } from "@/ui/display";
import { FormatDate } from "@/ui/time";

export async function generateMetadata(): Promise<Metadata> {
	return { title: (await GetT())("Decisions and appeals") };
}

export default async function AppealsPage(Props: { searchParams: Promise<{ view?: string }> }) {
	const [Viewer, T, Search] = await Promise.all([RequirePageViewer(), GetT(), Props.searchParams]);
	const IsReports = Search.view === "reports";
	const [Decisions, Reports] = await Promise.all([IsReports ? [] : ListMyDecisions(Viewer), IsReports ? ListMyReports(Viewer) : []]);
	const Kinds = { remove_content: T("Something you posted was removed"), warn: T("You received a warning"), restrict: T("You cannot post for a time"), ban: T("You were banned"), remove_member: T("You were removed from the community"), suspend: T("Your account is suspended") };
	const Effects = { remove_content: T("Other members cannot see it."), warn: T("Nothing is blocked. It is a reminder of the rules."), restrict: T("You can still read everything and write elsewhere."), ban: T("You cannot see or join this community."), remove_member: T("You can ask to join again."), suspend: T("You can read, but not write anywhere on Neighborly.") };
	const States = { open: T("Waiting for review"), escalated: T("Neighborly is reviewing it"), resolved: T("Reviewed, action taken"), dismissed: T("Reviewed, no rule broken") };
	return (
		<div className="max-w-[760px]">
			<PageHeader Back={{ Href: "/settings", Label: T("Settings") }} Title={T("Decisions and appeals")} />
			<Tabs Label={T("Decisions and appeals")} Items={[{ Label: T("Decisions about you"), Href: "/settings/appeals", IsActive: !IsReports }, { Label: T("Your reports"), Href: "/settings/appeals?view=reports", IsActive: IsReports }]} />
			{IsReports ? (
				Reports.length > 0 ? (
					<ul className="divide-y divide-line">{Reports.map((Item) => <li key={Item.Id} className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1 py-4"><div className="min-w-0 flex-1 basis-60"><p className="font-medium">{T(ReportReasons[Item.Reason as keyof typeof ReportReasons] ?? "Something else")}</p>{Item.Excerpt && <p className="truncate text-sm text-muted">{Item.Excerpt}</p>}<p className="text-sm text-muted">{[Item.Community, FormatDate(Item.CreatedAt, T.Language)].filter(Boolean).join(" · ")}</p>{Item.IsAccountDeleted && <p className="mt-1 text-sm text-muted">{Item.Status === "open" || Item.Status === "escalated" ? T("The person deleted their account. Your report stays, and we will tell you the outcome.") : T("The person deleted their account. The record is kept for 12 months after the decision.")}</p>}</div><Badge Tone={Item.Status === "resolved" ? "brand" : "neutral"}>{Item.IsAccountDeleted && Item.Status === "resolved" ? T("Reviewed, the report was right") : States[Item.Status]}</Badge></li>)}</ul>
				) : <Empty Icon={<Flag />} Title={T("You have not reported anything")} Text={T("Use Report on any post, comment, message, or profile. The person never finds out who sent it.")} />
			) : Decisions.length > 0 ? (
				<ul className="divide-y divide-line">
					{Decisions.map((Item) => (
						<li key={Item.Id} className="py-6">
							<div className="flex flex-wrap items-center gap-x-2.5 gap-y-1"><h2 className="text-base">{Kinds[Item.Kind]}</h2>{Item.IsReversed ? <Badge Tone="brand">{T("Reversed")}</Badge> : Item.ExpiresAt && Item.ExpiresAt < new Date() && <Badge>{T("Over")}</Badge>}</div>
							<p className="text-sm text-muted">{[Item.IsPlatform ? "Neighborly" : Item.Community, FormatDate(Item.CreatedAt, T.Language), Item.ExpiresAt && T("until {date}", { date: FormatDate(Item.ExpiresAt, T.Language) })].filter(Boolean).join(" · ")}</p>
							{Item.Excerpt && <blockquote className="mt-3 border-l-2 border-line-strong/50 pl-4 wrap-anywhere text-muted">{Item.Excerpt}</blockquote>}
							<dl className="mt-3 space-y-2">
								<div><dt className="text-sm text-muted">{T("Reason")}</dt><dd lang={LangOf(Item.Reason, T.Language)} className="whitespace-pre-line wrap-anywhere">{Item.Reason}</dd></div>
								{!Item.IsReversed && <div><dt className="text-sm text-muted">{T("What it means")}</dt><dd>{Effects[Item.Kind]}</dd></div>}
								<div><dt className="text-sm text-muted">{T("How it was decided")}</dt><dd>{Item.CameFromReport ? T("A person decided after a report from another member. Nothing was decided automatically.") : T("A person decided on their own initiative. Nothing was decided automatically.")}</dd></div>
							</dl>
							{Item.Appeal && <div className="mt-4 rounded-lg bg-sunken px-4 py-3.5"><p className="font-medium">{Item.Appeal.Status === "open" ? T("Your appeal is being reviewed") : Item.Appeal.Status === "overturned" ? T("Your appeal was accepted") : T("Your appeal was turned down")}</p><p className="mt-1 text-sm whitespace-pre-line wrap-anywhere text-muted">{Item.Appeal.Status === "open" ? Item.Appeal.Body : T(Item.Appeal.Decision)}</p></div>}
							{Item.CanAppeal && <div className="mt-4"><AppealForm ActionId={Item.Id} /><p className="mt-2 text-sm text-muted">{T("You can appeal until {date}. It is free.", { date: FormatDate(Item.Deadline, T.Language) })}</p></div>}
						</li>
					))}
				</ul>
			) : <Empty Icon={<ShieldCheck />} Title={T("Nothing here")} Text={T("If a moderator ever removes something of yours or limits your account, you will find the reason here and can appeal.")} />}
			{!IsReports && <p className="mt-6 border-t border-line pt-4 text-sm text-muted">{T("If you disagree with the answer to an appeal, you can also turn to a certified out-of-court dispute body or to a court. European rules give you this right.")} <Link href="/guidelines" className="underline underline-offset-2">{T("Community guidelines")}</Link></p>}
		</div>
	);
}
