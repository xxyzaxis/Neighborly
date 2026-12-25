import { Scale, ShieldCheck } from "lucide-react";
import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { LoadCommunity, LoadManaged, ReadPage } from "@/features/community/load";
import { Pager } from "@/features/community/pager";
import { SoleAdminNote } from "@/features/community/sole-admin";
import { UpgradeNote } from "@/features/community/upgrade-note";
import { DecideCase, DismissCases } from "@/features/moderation/actions";
import { AppealList } from "@/features/moderation/appeal-list";
import { CaseList } from "@/features/moderation/case-list";
import { GetT } from "@/server/i18n";
import { CountAppeals, ListAppeals } from "@/server/services/appeals";
import { CountOpenReports, GetModeratorActivity, ListReports } from "@/server/services/moderation";
import { Avatar, Empty, PageHeader, Tabs } from "@/ui/display";

type PageProps = { params: Promise<{ Slug: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

export async function generateMetadata(Props: PageProps): Promise<Metadata> {
	return { title: `${(await GetT())("Moderation")}, ${(await LoadManaged((await Props.params).Slug)).Community.Name}` };
}

export default async function ModerationPage(Props: PageProps) {
	const [{ Slug }, Search, T] = await Promise.all([Props.params, Props.searchParams, GetT()]);
	const { Viewer, Community } = await LoadManaged(Slug);
	const View = typeof Search.view === "string" && (Community.IsAdmin ? ["decided", "appeals", "team"] : ["decided"]).includes(Search.view) ? Search.view : "open";
	const Page = ReadPage(Search.page);
	const Path = `/c/${Slug}/manage/moderation`;
	const HasAdvanced = Community.Entitlements.AdvancedModeration;
	const [{ Member }, Open, AppealCounts, Reports, Appeals, Team] = await Promise.all([
		LoadCommunity(Slug),
		CountOpenReports(Viewer, Community.Id),
		CountAppeals(Viewer, Community.Id),
		View === "open" || View === "decided" ? ListReports(Viewer, Community.Id, { Filter: View, Page }) : null,
		View === "appeals" ? Promise.all([ListAppeals(Viewer, { CommunityId: Community.Id }), ListAppeals(Viewer, { CommunityId: Community.Id, Filter: "decided" })]) : null,
		View === "team" && HasAdvanced ? GetModeratorActivity(Viewer, Community.Id) : null,
	]);
	const OpenAppeals = AppealCounts.Mine;
	if (View === "open" && Search.view === undefined && Community.IsAdmin && Open.Total === 0 && OpenAppeals > 0) redirect(`${Path}?view=appeals`);
	const Rules = (Member?.Rules ?? "").split("\n").map((Line) => Line.trim()).filter(Boolean);
	return (
		<>
			<PageHeader Title={T("Moderation")} />
			<Tabs Label={T("Moderation")} className="mb-2" Items={[
				{ Label: T("Reports"), Href: `${Path}?view=open`, IsActive: View === "open", Count: Open.Total },
				...(Community.IsAdmin ? [{ Label: T("Appeals"), Href: `${Path}?view=appeals`, IsActive: View === "appeals", Count: OpenAppeals }] : []),
				{ Label: T("Decided"), Href: `${Path}?view=decided`, IsActive: View === "decided" },
				...(Community.IsAdmin ? [{ Label: T("Team"), Href: `${Path}?view=team`, IsActive: View === "team" }] : []),
			]} />
			{Reports && (Reports.Cases.length > 0 ? <CaseList Cases={Reports.Cases} Rules={Rules} Decide={DecideCase} IsDecided={View === "decided"} BulkDismiss={View === "open" && HasAdvanced ? DismissCases.bind(null, Community.Id) : undefined} /> : View === "open" ? <Empty Icon={<ShieldCheck />} Title={T("Nothing to review")} Text={T("When a member reports a post, comment, or person, it appears here with everything you need to decide.")} /> : <Empty Icon={<ShieldCheck />} Title={T("No decisions yet")} Text={T("Decided reports stay here, so you can look back or restore something.")} />)}
			{Reports && <Pager Path={Path} Search={Search} Page={Page} HasMore={Reports.HasMore} />}
			{Appeals && (
				<>
					<p className="mt-4 max-w-prose text-sm text-muted">{T("Someone other than the original moderator decides an appeal. After seven days without an answer, Neighborly can step in.")}</p>
					{!AppealCounts.HasOthers && <SoleAdminNote className="mt-4" />}
					{Appeals[0].Appeals.length > 0 ? <AppealList Appeals={Appeals[0].Appeals} /> : <Empty Icon={<Scale />} Title={T("No open appeals")} Text={T("Everyone who is warned, restricted, or banned can appeal within six months.")} />}
					{Appeals[1].Appeals.length > 0 && <section className="mt-6"><h2 className="border-b border-line pb-2 text-base">{T("Decided appeals")}</h2><AppealList Appeals={Appeals[1].Appeals} /></section>}
				</>
			)}
			{View === "team" && !HasAdvanced && <UpgradeNote Slug={Slug} Title={T("See how the team decides")} Text={T("With Community Pro you see how many reports each moderator handles, how fast, and how often an appeal changes the outcome. You can also close several reports at once.")} />}
			{Team && (
				<div className="mt-4 overflow-x-auto">
					<table className="w-full min-w-[560px] text-sm">
						<caption className="mb-2 text-left text-muted">{T("Last 90 days")}</caption>
						<thead><tr className="border-b border-line text-left text-muted">{[T("Moderator"), T("Reports decided"), T("Closed without action"), T("Bans"), T("Reversed on appeal"), T("Typical time to decide")].map((Label, Position) => <th key={Label} scope="col" className={Position === 0 ? "py-2 pr-4 font-medium" : "py-2 pl-4 text-right font-medium"}>{Label}</th>)}</tr></thead>
						<tbody className="divide-y divide-line">
							{Team.map((Row) => (
								<tr key={Row.Id}>
									<th scope="row" className="py-2.5 pr-4 text-left font-medium"><span className="flex items-center gap-2.5"><Avatar Name={Row.Name} Image={Row.Image} Size="xs" />{Row.Name}</span></th>
									{[Row.Decided, Row.Dismissed, Row.Bans, Row.Overturned].map((Value, Position) => <td key={Position} className="py-2.5 pl-4 text-right tabular-nums">{Value}</td>)}
									<td className="py-2.5 pl-4 text-right tabular-nums">{Row.MedianHours === null ? <span className="text-muted">{T("No data")}</span> : Row.MedianHours < 48 ? T.Count(Math.max(1, Math.round(Row.MedianHours)), "{n} hour", "{n} hours") : T.Count(Math.round(Row.MedianHours / 24), "{n} day", "{n} days")}</td>
								</tr>
							))}
						</tbody>
					</table>
				</div>
			)}
		</>
	);
}
