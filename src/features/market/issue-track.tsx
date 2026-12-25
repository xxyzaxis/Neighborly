import type { Translate } from "@/i18n";
import { IssueStatuses } from "@/lib/catalog";
import { Cx } from "@/ui/cx";

export function IssueTrack(Props: { T: Translate; Status: keyof typeof IssueStatuses; ForwardedTo: string; className?: string }) {
	const { T, Status } = Props;
	const Reached = { submitted: 1, reviewed: 2, forwarded: 3, resolved: 4, declined: 4 }[Status];
	const Label = Status === "forwarded" && Props.ForwardedTo ? T("Forwarded to {recipient}", { recipient: Props.ForwardedTo }) : T(IssueStatuses[Status]);
	return (
		<div className={Props.className}>
			<div aria-hidden className="flex max-w-64 gap-1">{[1, 2, 3, 4].map((Step) => <span key={Step} className={Cx("h-1 flex-1 rounded-full", Step > Reached ? "bg-line" : Status === "declined" ? "bg-line-strong" : Status === "resolved" ? "bg-brand" : "bg-amber")} />)}</div>
			<p className={Cx("mt-1.5 text-sm font-medium break-words", Status === "resolved" ? "text-brand-ink" : Status === "declined" ? "text-muted" : "text-amber")}>{Label}</p>
		</div>
	);
}
