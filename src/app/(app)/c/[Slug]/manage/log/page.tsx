import { Download, History } from "lucide-react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { DescribeEntry } from "@/features/community/labels";
import { LoadManaged, ReadPage } from "@/features/community/load";
import { Pager } from "@/features/community/pager";
import { GetT } from "@/server/i18n";
import { ListAudit } from "@/server/services/community-analytics";
import { ButtonClass } from "@/ui/button";
import { Empty, PageHeader, Tabs } from "@/ui/display";
import { FormatDate } from "@/ui/time";

type PageProps = { params: Promise<{ Slug: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

export async function generateMetadata(Props: PageProps): Promise<Metadata> {
	return { title: `${(await GetT())("Activity log")}, ${(await LoadManaged((await Props.params).Slug)).Community.Name}` };
}

export default async function LogPage(Props: PageProps) {
	const [{ Slug }, Search, T] = await Promise.all([Props.params, Props.searchParams, GetT()]);
	const { Viewer, Community } = await LoadManaged(Slug);
	if (!Community.IsAdmin) notFound();
	const Area = ["members", "moderation", "content", "settings"].includes(String(Search.area)) ? String(Search.area) : "";
	const Page = ReadPage(Search.page);
	const Path = `/c/${Slug}/manage/log`;
	const { Rows, HasMore } = await ListAudit(Viewer, Community.Id, { Area, Page });
	const Days = Map.groupBy(Rows, (Row) => FormatDate(Row.CreatedAt, T.Language, { weekday: "long", day: "numeric", month: "long", year: "numeric" }));
	return (
		<>
			<PageHeader Title={T("Activity log")} Description={T("Everything the team does here is written down and cannot be edited.")} Actions={Community.Entitlements.Exports ? <a href={`/c/${Slug}/manage/export/audit`} download className={ButtonClass({})}><Download aria-hidden />{T("Download CSV")}</a> : undefined} />
			<Tabs Label={T("Activity log")} Items={[{ Key: "", Label: T("Everything") }, { Key: "members", Label: T("Members") }, { Key: "moderation", Label: T("Moderation") }, { Key: "content", Label: T("Posts and announcements") }, { Key: "settings", Label: T("Settings") }].map((Item) => ({ Label: Item.Label, Href: Item.Key ? `${Path}?area=${Item.Key}` : Path, IsActive: Area === Item.Key }))} />
			{Rows.length === 0 && <Empty Icon={<History />} Title={T("Nothing recorded yet")} Text={T("Approvals, role changes, decisions, and settings will show up here.")} />}
			{[...Days].map(([Day, Entries]) => (
				<section key={Day} className="mt-5">
					<h2 className="border-b border-line pb-1.5 text-sm text-muted first-letter:uppercase">{Day}</h2>
					<ul className="divide-y divide-line">
						{Entries.map((Row) => (
							<li key={Row.Id} className="grid grid-cols-[3.25rem_minmax(0,1fr)] gap-x-3 py-2.5">
								<time dateTime={Row.CreatedAt.toISOString()} className="text-sm leading-6 text-muted tabular-nums">{FormatDate(Row.CreatedAt, T.Language, { hour: "2-digit", minute: "2-digit", hour12: false })}</time>
								<div className="min-w-0"><p className="wrap-anywhere">{DescribeEntry(T, Row)} <span className="text-sm text-muted">· {Row.Actor ?? T("Former member")}</span></p>{Row.Reason && <p className="mt-0.5 max-w-prose text-sm wrap-anywhere text-muted">{Row.Reason}</p>}</div>
							</li>
						))}
					</ul>
				</section>
			))}
			<Pager Path={Path} Search={Search} Page={Page} HasMore={HasMore} />
		</>
	);
}
