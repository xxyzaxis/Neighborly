import Link from "next/link";

import { OpenPlatform } from "@/features/platform/guard";
import { Nothing, Table } from "@/features/platform/parts";
import { ListAbuseSignals } from "@/server/services/platform";
import { Avatar, Badge, PageHeader } from "@/ui/display";
import { FormatDate } from "@/ui/time";

export default async function SignalsPage() {
	const { Viewer, T } = await OpenPlatform("moderator");
	const Signals = await ListAbuseSignals(Viewer);
	const Groups = [
		{ Kind: "reports", Title: T("Reported by several people"), Rule: T("Three or more people in 14 days. Dismissed reports do not count.") },
		{ Kind: "posting", Title: T("Posting very fast"), Rule: T("Twenty or more posts and comments in the last hour.") },
		{ Kind: "contacts", Title: T("Writing to many new people"), Rule: T("Ten or more first messages in 24 hours. Message text is never read for this.") },
		{ Kind: "blocks", Title: T("Blocked by several people"), Rule: T("Three or more blocks in 14 days.") },
	];
	return (
		<div>
			<PageHeader Title={T("Abuse signals")} Description={T("Patterns worth a look. Nothing here restricts anyone by itself. A person decides.")} />
			<div className="space-y-9">
				{Groups.map((Group) => {
					const Rows = Signals.filter((Row) => Row.Kind === Group.Kind);
					return (
						<section key={Group.Kind} aria-labelledby={Group.Kind}>
							<h2 id={Group.Kind} className="text-lg">{Group.Title}</h2>
							<p className="mb-2 text-sm text-muted">{Group.Rule}</p>
							{Rows.length === 0 ? <Nothing>{T("Nobody right now.")}</Nothing> : (
								<Table Label={Group.Title} Head={[{ Label: T("Person") }, { Label: T("Count"), className: "text-right" }, { Label: T("Joined"), className: "hidden sm:table-cell" }]}>
									{Rows.map((Row) => (
										<tr key={Row.UserId}>
											<td className="w-full max-w-0"><Link href={`/platform/users/${encodeURIComponent(Row.UserId)}`} className="flex items-center gap-3 hover:underline"><Avatar Name={Row.Name} Image={Row.Image} Size="sm" /><span className="truncate font-medium">{Row.Name}</span>{Row.IsSuspended && <Badge Tone="danger">{T("Suspended")}</Badge>}</Link></td>
											<td className="text-right tabular-nums">{Row.Amount}</td>
											<td className="hidden whitespace-nowrap text-muted sm:table-cell">{FormatDate(Row.MemberSince, T.Language)}</td>
										</tr>
									))}
								</Table>
							)}
						</section>
					);
				})}
			</div>
		</div>
	);
}
