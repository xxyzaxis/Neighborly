import { Megaphone, Send } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { AnnouncementMenu } from "@/features/community/announcement-row";
import { LoadManaged, ReadPage } from "@/features/community/load";
import { Pager } from "@/features/community/pager";
import { UpgradeNote } from "@/features/community/upgrade-note";
import { GetT } from "@/server/i18n";
import { ListAnnouncements } from "@/server/services/communities";
import { LinkButton } from "@/ui/button";
import { Badge, Empty, PageHeader, Tabs } from "@/ui/display";
import { FormatDate } from "@/ui/time";

type PageProps = { params: Promise<{ Slug: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

export async function generateMetadata(Props: PageProps): Promise<Metadata> {
	return { title: `${(await GetT())("Announcements")}, ${(await LoadManaged((await Props.params).Slug)).Community.Name}` };
}

export default async function AnnouncementsPage(Props: PageProps) {
	const [{ Slug }, Search, T] = await Promise.all([Props.params, Props.searchParams, GetT()]);
	const { Viewer, Community } = await LoadManaged(Slug);
	const View = Search.view === "scheduled" || Search.view === "expired" || Search.view === "deleted" ? Search.view : "live";
	const Page = ReadPage(Search.page);
	const Path = `/c/${Slug}/manage/announcements`;
	const Data = await ListAnnouncements(Viewer, Community.Id, View, Page);
	const When = (Value: Date) => FormatDate(Value, T.Language, { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
	return (
		<>
			<PageHeader Title={T("Announcements")} Actions={<>{Community.IsAdmin && Community.Entitlements.LinkedCommunities && <LinkButton href={`${Path}/new`} Icon={<Send />}>{T("Several communities")}</LinkButton>}<LinkButton Kind="primary" href={`/create?kind=announcement&community=${Community.Id}`} Icon={<Megaphone />}>{T("New announcement")}</LinkButton></>} />
			<Tabs Label={T("Announcements")} Items={[{ Label: T("Published"), Href: Path, IsActive: View === "live", Count: Data.Counts.Live }, { Label: T("Scheduled"), Href: `${Path}?view=scheduled`, IsActive: View === "scheduled", Count: Data.Counts.Scheduled }, { Label: T("Ended"), Href: `${Path}?view=expired`, IsActive: View === "expired", Count: Data.Counts.Expired }, ...(Data.Counts.Deleted > 0 || View === "deleted" ? [{ Label: T("Deleted"), Href: `${Path}?view=deleted`, IsActive: View === "deleted", Count: Data.Counts.Deleted }] : [])]} />
			{View === "deleted" && <p className="mt-3 text-sm text-muted">{T("Deleted announcements can be restored for 30 days. Nobody is notified again.")}</p>}
			{View === "scheduled" && !Community.Entitlements.ScheduledAnnouncements && <UpgradeNote Slug={Slug} Title={T("Write now, publish later")} Text={T("With Community Pro you can schedule announcements, for example a reminder the evening before a water shutdown.")} />}
			{Data.Rows.length > 0 && View !== "scheduled" && View !== "deleted" && <p className="mt-3 text-sm text-muted">{T("Read means that the whole text was on screen. Confirmed means that the person pressed the button. You see numbers, never names.")}</p>}
			{Data.Rows.length > 0 ? (
				<ul className="divide-y divide-line border-b border-line">
					{Data.Rows.map((Row) => {
						const Share = Row.Audience > 0 ? Math.min(100, Math.round((Row.Reads / Row.Audience) * 100)) : 0;
						return (
							<li key={Row.Id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-5 gap-y-1 py-3 sm:grid-cols-[minmax(0,1fr)_9rem_auto]">
								<div className="min-w-0">
									<p className="flex flex-wrap items-center gap-x-2 gap-y-1">{View === "deleted" ? <span className="font-medium wrap-anywhere">{Row.Title || Row.Body}</span> : <Link href={`/p/${Row.Id}`} className="font-medium wrap-anywhere hover:underline">{Row.Title || Row.Body}</Link>}{Row.Priority === "urgent" ? <Badge Tone="danger">{T("Urgent")}</Badge> : Row.Priority === "important" && <Badge Tone="amber">{T("Important")}</Badge>}{Row.IsPinned && <Badge>{T("Pinned")}</Badge>}{Row.Entrance && <Badge>{T("Entrance {name}", { name: Row.Entrance })}</Badge>}</p>
									<p className="text-sm text-muted">{View === "deleted" ? T("deleted {date}", { date: When(Row.DeletedAt!) }) : View === "scheduled" ? T("Goes out {date}", { date: When(Row.PublishAt) }) : When(Row.PublishAt)}{Row.Author && ` · ${Row.Author}`}{Row.ExpiresAt && View !== "deleted" && ` · ${View === "expired" ? T("ended {date}", { date: When(Row.ExpiresAt) }) : T("until {date}", { date: When(Row.ExpiresAt) })}`}</p>
								</div>
								{View !== "scheduled" && (
									<div className="order-last col-span-2 text-sm sm:order-none sm:col-span-1">
										<p>{T("Read by {n}%", { n: Share })} <span className="text-muted">({T("{n} of {total}", { n: Row.Reads, total: Row.Audience })})</span></p>
										{Row.Priority !== "normal" && <p>{T("Confirmed by {n} of {total}", { n: Row.Confirmed, total: Row.Audience })}</p>}
										<span aria-hidden className="mt-1 block h-1.5 overflow-hidden rounded-sm bg-brand-soft"><span className="block h-full rounded-r-sm bg-brand" style={{ width: `${Share}%` }} /></span>
									</div>
								)}
								<AnnouncementMenu Id={Row.Id} Title={Row.Title} View={View} IsPinned={Row.IsPinned} IsUrgent={Row.Priority === "urgent"} Audience={Row.Audience} IsConfirming={Row.Priority !== "normal"} Missing={Row.Audience - (Row.Priority === "normal" ? Row.Reads : Row.Confirmed)} WasReminded={Row.RemindedAt !== null && Row.RemindedAt.getTime() > Date.now() - 86_400_000} />
							</li>
						);
					})}
				</ul>
			) : <Empty Icon={<Megaphone />} Title={View === "deleted" ? T("Nothing deleted in the last 30 days") : View === "scheduled" ? T("Nothing is scheduled") : View === "expired" ? T("Nothing has ended yet") : T("No announcements yet")} Text={T("Announcements notify every member and stay searchable on the notice board.")} />}
			<Pager Path={Path} Search={Search} Page={Page} HasMore={Data.HasMore} />
		</>
	);
}
