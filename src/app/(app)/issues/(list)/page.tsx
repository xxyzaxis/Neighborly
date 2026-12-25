import { CircleCheckBig, Landmark, Plus, TriangleAlert } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { MapView } from "@/features/discover/map-view";
import { IssueIcons } from "@/features/market/icons";
import { IssueTrack } from "@/features/market/issue-track";
import { MakeHref } from "@/features/market/labels";
import { First } from "@/features/market/load";
import { IssueCategories } from "@/lib/catalog";
import { GetT } from "@/server/i18n";
import { GetScope } from "@/server/permissions";
import { ListIssues } from "@/server/services/issues";
import { RequirePageViewer } from "@/server/session";
import { LinkButton } from "@/ui/button";
import { Cx } from "@/ui/cx";
import { Empty, PageHeader, Picture, Tabs } from "@/ui/display";
import { Ago } from "@/ui/time";

export async function generateMetadata(): Promise<Metadata> {
	return { title: (await GetT())("Reported issues") };
}

export default async function IssuesPage(Props: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
	const [Viewer, T, Raw] = await Promise.all([RequirePageViewer(), GetT(), Props.searchParams]);
	const Query = Object.fromEntries(Object.entries(Raw).map(([Name, Value]) => [Name, First(Value)]));
	const Scope = await GetScope(Viewer.Id);
	const State = Query.state === "closed" ? "closed" : "open";
	const Page = Math.max(1, Number.parseInt(Query.page ?? "1", 10) || 1);
	const Found = await ListIssues(Viewer, { CommunityIds: Scope.Ids, State, Category: Query.category as "other", Page });
	const At = (Values: Record<string, string | undefined>) => MakeHref("/issues", { ...Query, page: undefined, ...Values });
	const Points = Found.Items.flatMap((Issue) => (Issue.Lat === null || Issue.Lng === null ? [] : [{ Id: Issue.Id, Kind: "issue" as const, Lat: Issue.Lat, Lng: Issue.Lng, Title: Issue.Title, Subtitle: Issue.Location, Href: `/issues/${Issue.Id}`, MediaId: Issue.CoverId }]));
	return (
		<>
			<PageHeader Title={T("Reported issues")} Description={T("What is broken nearby, and how far it has got.")} Actions={<LinkButton href="/issues/new" Kind="primary" Icon={<Plus />}>{T("Report an issue")}</LinkButton>} className="mb-3" />
			<p className="mb-5 flex max-w-prose items-start gap-2 text-sm text-muted"><Landmark className="mt-0.5 size-4 shrink-0" aria-hidden />{T("Neighborly has no official link to the city or to utility companies. Reports go to your community's administrators, who can pass them on.")}</p>
			<div className={Cx("grid gap-x-8 gap-y-6", Points.length > 0 && "lg:grid-cols-[minmax(0,1fr)_minmax(0,420px)]")}>
				<div className="min-w-0">
					<Tabs Label={T("Status")} Items={[{ Label: T("Open"), Href: At({ state: undefined }), IsActive: State === "open", Count: Found.OpenCount }, { Label: T("Closed"), Href: At({ state: "closed" }), IsActive: State === "closed", Count: Found.ClosedCount }]} />
					<nav aria-label={T("Category")} className="-mx-4 flex gap-1 overflow-x-auto px-4 pt-3 pb-1 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:px-0">
						{Object.entries(IssueCategories).map(([Key, Label]) => <Link key={Key} href={At({ category: Query.category === Key ? undefined : Key })} scroll={false} aria-current={Query.category === Key ? "true" : undefined} className={Cx("flex h-8 shrink-0 items-center rounded-sm px-2 text-sm whitespace-nowrap pointer-coarse:h-11", Query.category === Key ? "bg-brand-soft font-medium text-brand-ink" : "text-muted hover:bg-hover hover:text-ink")}>{T(Label)}</Link>)}
					</nav>
					{Found.Items.length === 0 ? (
						<Empty Icon={State === "open" ? <CircleCheckBig /> : <TriangleAlert />} Title={State === "open" ? T("Nothing broken, as far as we know") : T("Nothing closed yet")} Text={State === "open" ? T("Seen a dark lamp or an overflowing bin? A report with a photo takes a minute.") : T("Resolved reports will stay here, so everyone can see what got fixed.")} Action={State === "open" ? <LinkButton href="/issues/new">{T("Report an issue")}</LinkButton> : undefined} />
					) : (
						<ul className="divide-y divide-line">
							{Found.Items.map((Issue) => {
								const Icon = IssueIcons[Issue.Category as keyof typeof IssueIcons] ?? IssueIcons.other;
								return (
									<li key={Issue.Id} className="group relative flex gap-4 py-4">
										<div className="min-w-0 flex-1">
											<p className="flex items-center gap-1.5 text-sm text-muted"><Icon className="size-3.5 shrink-0" aria-hidden /><span className="truncate">{T(IssueCategories[Issue.Category as keyof typeof IssueCategories] ?? "Other")} · {Issue.Location}</span></p>
											<h2 className="mt-0.5 text-base"><Link href={`/issues/${Issue.Id}`} className="after:absolute after:inset-0 group-hover:underline group-hover:underline-offset-2">{Issue.Title}</Link></h2>
											<IssueTrack T={T} Status={Issue.Status} ForwardedTo={Issue.ForwardedTo} className="mt-2.5" />
											<p className="mt-1.5 text-sm text-muted">{T("Last change")} <Ago Value={Issue.ChangedAt} Language={T.Language} />{Scope.Ids.length > 1 && <> · {Issue.CommunityName}</>}</p>
										</div>
										{Issue.CoverId && <Picture MediaId={Issue.CoverId} Alt="" Width={480} className="size-20 shrink-0 rounded-md bg-sunken object-cover sm:size-24" />}
									</li>
								);
							})}
						</ul>
					)}
					{(Page > 1 || Found.HasMore) && <nav aria-label={T("Pages")} className="mt-4 flex justify-between">{Page > 1 ? <LinkButton href={At({ page: Page > 2 ? String(Page - 1) : undefined })}>{T("Newer")}</LinkButton> : <span />}{Found.HasMore && <LinkButton href={At({ page: String(Page + 1) })}>{T("Older")}</LinkButton>}</nav>}
				</div>
				{Points.length > 0 && <div className="order-first lg:order-last"><div className="lg:sticky lg:top-6"><MapView Points={Points} className="h-52 sm:h-72 lg:h-[560px]" /></div></div>}
			</div>
		</>
	);
}
