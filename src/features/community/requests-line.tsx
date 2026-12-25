import { ChevronRight, UserPlus } from "lucide-react";
import Link from "next/link";

import { GetT } from "@/server/i18n";
import { ListWaitingRequests } from "@/server/services/communities";
import type { Viewer } from "@/server/session";

export async function RequestsLine(Props: { Viewer: Viewer; CommunityIds: string[] }) {
	const [T, Rows] = await Promise.all([GetT(), ListWaitingRequests(Props.Viewer, Props.CommunityIds)]);
	if (Rows.length === 0) return null;
	return (
		<ul className="divide-y divide-line rounded-lg border border-line bg-surface">
			{Rows.map((Row) => (
				<li key={Row.Id}>
					<Link href={`/c/${Row.Slug}/manage/members?view=requests`} className="flex min-h-11 items-center gap-3 rounded-lg px-4 py-2 hover:bg-hover">
						<UserPlus className="size-[18px] shrink-0 text-amber" aria-hidden />
						<span className="min-w-0 flex-1"><span className="font-medium">{T.Count(Row.Total, "{n} person wants to join", "{n} people want to join")}</span> <span className="text-sm text-muted">{Row.Name}</span></span>
						<ChevronRight className="size-4 shrink-0 text-muted" aria-hidden />
					</Link>
				</li>
			))}
		</ul>
	);
}
