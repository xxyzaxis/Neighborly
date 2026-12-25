import { Users } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { LoadCommunity, ReadPage } from "@/features/community/load";
import { Pager } from "@/features/community/pager";
import { QueryField } from "@/features/community/query-field";
import { Roles } from "@/lib/catalog";
import { GetT } from "@/server/i18n";
import { ListCommunityMembers } from "@/server/services/members";
import { Avatar, Empty, VerifiedMark } from "@/ui/display";

type PageProps = { params: Promise<{ Slug: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

export async function generateMetadata(Props: PageProps): Promise<Metadata> {
	return { title: `${(await GetT())("Members")}, ${(await LoadCommunity((await Props.params).Slug)).Card.Name}` };
}

export default async function CommunityMembersPage(Props: PageProps) {
	const [{ Slug }, Search, T] = await Promise.all([Props.params, Props.searchParams, GetT()]);
	const { Viewer, Card, Member } = await LoadCommunity(Slug);
	if (!Member) return null;
	const Query = typeof Search.q === "string" ? Search.q : "";
	const Page = ReadPage(Search.page);
	const { Rows, HasMore } = await ListCommunityMembers(Viewer, Card.Id, { Query, Page });
	return (
		<div>
			<QueryField Label={T("Search by name")} className="mb-4 max-w-sm" />
			{Rows.length > 0 ? (
				<ul className="grid grid-cols-[minmax(0,1fr)] gap-x-8 sm:grid-cols-2 lg:grid-cols-3">
					{Rows.map((Row) => (
						<li key={Row.Id} className="border-b border-line">
							<Link href={`/u/${Row.Id}`} className="-mx-2 flex min-h-16 items-center gap-3 rounded-md px-2 py-2 hover:bg-hover">
								<Avatar Name={Row.Name} Image={Row.Image} />
								<span className="min-w-0"><span className="flex items-center gap-1 font-medium"><span className="truncate">{Row.Name}</span>{Row.IsVerified && <VerifiedMark Label={T("Verified resident")} />}</span>{Row.Role !== "member" && <span className="block text-sm text-muted">{T(Roles[Row.Role])}</span>}</span>
							</Link>
						</li>
					))}
				</ul>
			) : <Empty Icon={<Users />} Title={T("Nobody by that name")} Text={T("Check the spelling, or try only the first name.")} />}
			<Pager Path={`/c/${Slug}/members`} Search={Search} Page={Page} HasMore={HasMore} />
		</div>
	);
}
