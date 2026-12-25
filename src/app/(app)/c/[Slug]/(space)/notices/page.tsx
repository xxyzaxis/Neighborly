import { Megaphone, Pin } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { LoadCommunity, ReadPage } from "@/features/community/load";
import { Pager } from "@/features/community/pager";
import { QueryField } from "@/features/community/query-field";
import { LangOf } from "@/features/feed/text";
import { GetT } from "@/server/i18n";
import { ListNotices } from "@/server/services/communities";
import { Badge, Empty } from "@/ui/display";
import { FormatDate } from "@/ui/time";

type PageProps = { params: Promise<{ Slug: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

export async function generateMetadata(Props: PageProps): Promise<Metadata> {
	return { title: `${(await GetT())("Notice board")}, ${(await LoadCommunity((await Props.params).Slug)).Card.Name}` };
}

export default async function NoticesPage(Props: PageProps) {
	const [{ Slug }, Search, T] = await Promise.all([Props.params, Props.searchParams, GetT()]);
	const { Viewer, Card, Member } = await LoadCommunity(Slug);
	if (!Member) return null;
	const Query = typeof Search.q === "string" ? Search.q : "";
	const IsArchive = Search.show === "past";
	const Page = ReadPage(Search.page);
	const { Rows, HasMore } = await ListNotices(Viewer, Card.Id, { Query, Page, IsArchive });
	return (
		<div className="max-w-[760px]">
			<div className="flex flex-wrap items-center gap-3">
				<QueryField Label={T("Search official notices")} className="min-w-[min(15rem,100%)] flex-1" />
				{!Query && <Link href={IsArchive ? `/c/${Slug}/notices` : `/c/${Slug}/notices?show=past`} className="inline-flex min-h-10 items-center text-sm font-medium text-brand-ink hover:underline">{IsArchive ? T("Current notices") : T("Past notices")}</Link>}
			</div>
			{Rows.length > 0 ? (
				<ul className="mt-3 divide-y divide-line">
					{Rows.map((Row) => (
						<li key={Row.Id} className="grid gap-x-6 gap-y-1 py-4 sm:grid-cols-[7.5rem_minmax(0,1fr)]">
							<p className="text-sm text-muted sm:pt-0.5"><time dateTime={Row.PublishAt.toISOString()}>{FormatDate(Row.PublishAt, T.Language, { day: "numeric", month: "short", year: "numeric" })}</time></p>
							<div className="min-w-0">
								<h2 className="flex flex-wrap items-center gap-x-2 gap-y-1 text-base">
									<Link lang={LangOf(Row.Title, T.Language)} href={`/p/${Row.Id}`} className="wrap-anywhere hover:underline">{Row.Title || T("Announcement")}</Link>
									{Row.Priority === "urgent" ? <Badge Tone="danger">{T("Urgent")}</Badge> : Row.Priority === "important" && <Badge Tone="amber">{T("Important")}</Badge>}
									{Row.IsPinned && <Badge><Pin aria-hidden />{T("Pinned")}</Badge>}
									{Row.IsExpired && <Badge>{T("Ended")}</Badge>}
									{Row.IsNew && !Row.IsExpired && <Badge Tone="brand">{T("New")}</Badge>}
								</h2>
								<p lang={LangOf(Row.Body, T.Language)} className="mt-0.5 line-clamp-2 text-muted">{Row.Body}</p>
								{Row.ExpiresAt && !Row.IsExpired && <p className="mt-1 text-sm text-muted">{T("Valid until {date}", { date: FormatDate(Row.ExpiresAt, T.Language) })}</p>}
							</div>
						</li>
					))}
				</ul>
			) : (
				<Empty Icon={<Megaphone />} Title={Query ? T("Nothing matches {query}", { query: Query }) : IsArchive ? T("No past notices") : T("The board is clear")} Text={Query ? T("Try another word. The search covers titles and text of all official notices.") : T("Official notices from administrators appear here, and you can always look them up later.")} />
			)}
			<Pager Path={`/c/${Slug}/notices`} Search={Search} Page={Page} HasMore={HasMore} />
		</div>
	);
}
