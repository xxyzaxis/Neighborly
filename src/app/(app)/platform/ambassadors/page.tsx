import Link from "next/link";

import { ApplicationButtons } from "@/features/platform/forms";
import { OpenPlatform, type Search } from "@/features/platform/guard";
import { Nothing } from "@/features/platform/parts";
import { ListApplications } from "@/server/services/ambassadors";
import { Avatar, PageHeader, Tabs } from "@/ui/display";
import { FormatDate } from "@/ui/time";

export default async function AmbassadorApplicationsPage(Props: { searchParams: Search }) {
	const { Viewer, T } = await OpenPlatform("moderator");
	const { show } = await Props.searchParams;
	const Status = show === "approved" || show === "rejected" ? show : "pending";
	const Rows = await ListApplications(Viewer, Status);
	const Views = [{ Key: "pending", Label: T("Waiting") }, { Key: "approved", Label: T("Approved") }, { Key: "rejected", Label: T("Declined") }];
	return (
		<div>
			<PageHeader Title={T("Ambassadors")} Description={T("People who help neighbors get started in their area.")} />
			<Tabs Label={T("Filter")} Items={Views.map((View) => ({ Label: View.Label, Href: `/platform/ambassadors?show=${View.Key}`, IsActive: Status === View.Key }))} />
			{Rows.length === 0 ? <Nothing>{Status === "pending" ? T("No applications are waiting.") : T("Nothing here yet.")}</Nothing> : (
				<ul className="divide-y divide-line">
					{Rows.map((Row) => (
						<li key={Row.UserId} className="flex flex-wrap items-start gap-x-4 gap-y-3 py-5">
							<Avatar Name={Row.Name} Image={Row.Image} />
							<div className="min-w-56 flex-1">
								<h2 className="font-semibold"><Link href={`/platform/users/${encodeURIComponent(Row.UserId)}`} className="hover:underline">{Row.Name}</Link></h2>
								<p className="text-sm text-muted">{Row.Area} · {FormatDate(Row.CreatedAt, T.Language)} · {T.Count(Row.Attribution.Invited, "{n} person invited", "{n} people invited")}</p>
								<p className="mt-2 break-words whitespace-pre-line">{Row.Motivation}</p>
							</div>
							{Status === "pending" && Row.UserId !== Viewer.Id && <ApplicationButtons UserId={Row.UserId} />}
						</li>
					))}
				</ul>
			)}
		</div>
	);
}
