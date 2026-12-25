import { FileText } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { LoadCommunity, ReadPage } from "@/features/community/load";
import { Pager } from "@/features/community/pager";
import { Documents } from "@/features/feed/documents";
import { GetT } from "@/server/i18n";
import { ListDocuments } from "@/server/services/communities";
import { Empty } from "@/ui/display";
import { FormatDate } from "@/ui/time";

type PageProps = { params: Promise<{ Slug: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

export async function generateMetadata(Props: PageProps): Promise<Metadata> {
	return { title: `${(await GetT())("Documents")}, ${(await LoadCommunity((await Props.params).Slug)).Card.Name}` };
}

export default async function DocumentsPage(Props: PageProps) {
	const [{ Slug }, Search, T] = await Promise.all([Props.params, Props.searchParams, GetT()]);
	const { Viewer, Card, Member } = await LoadCommunity(Slug);
	if (!Member) return null;
	const Page = ReadPage(Search.page);
	const { Rows, HasMore } = await ListDocuments(Viewer, Card.Id, Page);
	const Groups = [...Map.groupBy(Rows, (Row) => Row.PostId).values()];
	return (
		<div className="max-w-[760px]">
			{Groups.length > 0 ? (
				<ul className="divide-y divide-line">
					{Groups.map((Items) => (
						<li key={Items[0]!.PostId} className="py-4">
							<p className="mb-2"><Link href={`/p/${Items[0]!.PostId}`} className="font-medium wrap-anywhere hover:underline">{Items[0]!.Title || T("Announcement")}</Link> <span className="text-sm text-muted">{FormatDate(Items[0]!.PublishAt, T.Language, { day: "numeric", month: "short", year: "numeric" })}</span></p>
							<Documents Items={Items.map(({ Id, Name, Bytes }) => ({ Id, Name, Bytes }))} />
						</li>
					))}
				</ul>
			) : <Empty Icon={<FileText />} Title={T("No documents yet")} Text={T("Minutes, statements, and other PDF files that administrators attach to their posts are collected here.")} />}
			<Pager Path={`/c/${Slug}/documents`} Search={Search} Page={Page} HasMore={HasMore} />
		</div>
	);
}
