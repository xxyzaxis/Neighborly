"use client";

import { ArrowUpRight, Flag, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { useId, useState } from "react";

import { LangOf } from "@/features/feed/text";
import { useT } from "@/i18n/client";
import { ReportReasons, Roles } from "@/lib/catalog";
import type { Result } from "@/server/errors";
import type { ModerationCase } from "@/server/services/moderation";
import { Button } from "@/ui/button";
import { Avatar, Badge, MediaUrl } from "@/ui/display";
import { Checkbox } from "@/ui/form";
import { Ago, FormatDate } from "@/ui/time";

import { DecisionDialog, type DecisionKind } from "./decision-dialog";
import { ActionLabel } from "./labels";

type CaseAction = Exclude<DecisionKind, "remove_member">;
type Decide = (ReportId: string, Input: { Action: CaseAction; Reason: string; Days?: number; AlsoRemove?: boolean }) => Promise<Result<unknown>>;

export function CaseList(Props: { Cases: ModerationCase[]; Rules: string[]; Decide: Decide; IsDecided?: boolean; BulkDismiss?: (Ids: string[], Reason: string) => Promise<Result<unknown>> }) {
	const T = useT();
	const [Chosen, SetChosen] = useState<string[]>([]);
	const [IsBulkOpen, SetIsBulkOpen] = useState(false);
	const Free = Props.Cases.filter((Item) => !Item.IsOwnReport);
	return (
		<>
			{Props.BulkDismiss && Free.length > 1 && (
				<div className="flex min-h-12 items-center gap-4 border-b border-line">
					<Checkbox Label={T("Select all")} checked={Chosen.length === Free.length} onChange={(Event) => SetChosen(Event.target.checked ? Free.map((Item) => Item.Id) : [])} />
					{Chosen.length > 0 && <Button Size="sm" onClick={() => SetIsBulkOpen(true)}>{T.Count(Chosen.length, "Close {n} report", "Close {n} reports")}</Button>}
					<DecisionDialog IsOpen={IsBulkOpen} OnClose={() => SetIsBulkOpen(false)} Title={T("Close without action")} Kinds={["dismiss"]} Rules={[]} OnDecide={async (Value) => {
						const Outcome = await Props.BulkDismiss!(Chosen, Value.Reason);
						if (Outcome.Ok) SetChosen([]);
						return Outcome;
					}} />
				</div>
			)}
			<ul className="divide-y divide-line">{Props.Cases.map((Item) => <CaseItem key={Item.Id} {...Props} Item={Item} IsChosen={Chosen.includes(Item.Id)} OnChoose={Props.BulkDismiss && Free.length > 1 && !Item.IsOwnReport ? (IsOn) => SetChosen(IsOn ? [...Chosen, Item.Id] : Chosen.filter((Id) => Id !== Item.Id)) : undefined} />)}</ul>
		</>
	);
}

function CaseItem(Props: Parameters<typeof CaseList>[0] & { Item: ModerationCase; IsChosen: boolean; OnChoose?: (IsOn: boolean) => void }) {
	const T = useT();
	const { Item } = Props;
	const [Open, SetOpen] = useState<CaseAction | null>(null);
	const Kinds = { post: T("Post"), comment: T("Comment"), message: T("Private message"), review: T("Review"), business: T("Business page"), person: T("Profile") };
	const Statuses = { open: T("Open"), escalated: T("Passed to Neighborly"), resolved: T("Action taken"), dismissed: T("Closed without action") };
	const HasContent = Item.Kind !== "person" && !Item.IsDeleted;
	const Allowed: CaseAction[] = [...(Item.IsAccountDeleted ? (["confirm"] as const) : []), "dismiss", ...(HasContent && !Item.IsRemoved ? (["remove"] as const) : []), ...(Item.Person ? (["warn", "restrict", "ban"] as const) : []), "escalate"];
	const Standing = Item.Prior.filter((Row) => !Row.IsReversed).length;
	const Id = useId();
	const Reasons = [...new Set(Item.Reports.map((Report) => Report.Reason))];
	return (
		<li className="flex gap-3 py-5">
			{Props.OnChoose && <Checkbox Label={<span className="sr-only">{T("Select this report")}</span>} checked={Props.IsChosen} onChange={(Event) => Props.OnChoose!(Event.target.checked)} className="self-start" />}
			<article className="min-w-0 flex-1" aria-labelledby={Id}>
				<header id={Id} className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5 text-sm">
					{!Props.IsDecided && Item.Level === "high" && <Badge Tone="danger"><TriangleAlert aria-hidden />{T("Look at this first")}</Badge>}
					{Reasons.map((Reason) => <Badge key={Reason} Tone="amber">{T(ReportReasons[Reason as keyof typeof ReportReasons] ?? "Something else")}</Badge>)}{Item.Reports.some((Report) => Report.IsAutomatic) && <Badge>{T("Automatic check")}</Badge>}
					<span className="text-muted">{Kinds[Item.Kind]} · {T.Count(Item.Reports.length, "{n} report", "{n} reports")} · <Ago Value={Item.OpenedAt} Language={T.Language} /></span>
					{Props.IsDecided && <Badge Tone={Item.Status === "resolved" ? "brand" : "neutral"}>{Statuses[Item.Status]}</Badge>}
				</header>
				<blockquote className="mt-3 max-w-prose border-l-2 border-line-strong/50 pl-4">
					{Item.Business && <p className="text-sm text-muted">{T("Review of")} <Link href={Item.Business.Href} className="font-medium text-ink underline underline-offset-2">{Item.Business.Name}</Link></p>}
					{Item.Snapshot.Title && <p lang={LangOf(Item.Snapshot.Title, T.Language)} className="font-medium wrap-anywhere">{Item.Snapshot.Title}</p>}
					{Item.Snapshot.Body && <p lang={LangOf(Item.Snapshot.Body, T.Language)} className="line-clamp-8 whitespace-pre-line wrap-anywhere">{Item.Snapshot.Body}</p>}
					{Item.Snapshot.MediaIds.length > 0 && <p className="mt-2 flex flex-wrap gap-2">{Item.Snapshot.MediaIds.slice(0, 6).map((Id, Position) => <img key={Id} src={MediaUrl(Id, 160)} alt={T("Photo {n}", { n: Position + 1 })} className="size-20 rounded-md bg-sunken object-cover" />)}</p>}
				</blockquote>
				<p className="mt-2 flex flex-wrap items-center gap-x-3 text-sm text-muted">
					{Item.IsChanged && <span>{T("Edited since. This is the text that was reported.")}</span>}
					{Item.IsAccountDeleted ? <span>{T("Deleted account. The reported text is kept until 12 months after the case is closed.")}</span> : Item.IsDeleted ? <span>{T("Deleted by the author.")}</span> : Item.IsRemoved ? <span>{T("Already removed.")}</span> : Item.Href && <Link href={Item.Href} className="inline-flex min-h-9 items-center gap-1 font-medium text-brand-ink hover:underline">{T("See it in place")}<ArrowUpRight className="size-3.5" aria-hidden /></Link>}
				</p>
				{Item.Person && (
					<div className="mt-3 flex items-start gap-3">
						<Avatar Name={Item.Person.Name} Image={Item.Person.Image} Size="sm" />
						<div className="min-w-0 text-sm">
							<p><Link href={`/u/${Item.Person.Id}`} className="font-medium hover:underline">{Item.Person.Name}</Link> <span className="text-muted">{Item.Person.Role && Item.Person.Role !== "member" ? T(Roles[Item.Person.Role]) : Item.Person.MemberSince ? T("Member since {date}", { date: FormatDate(Item.Person.MemberSince, T.Language, { month: "short", year: "numeric" }) }) : T("No longer a member")}</span></p>
							{Item.Prior.length === 0 ? <p className="text-muted">{T("No earlier decisions")}</p> : (
								<details><summary className="min-h-7 font-medium text-clay">{Standing > 0 ? T.Count(Standing, "{n} earlier decision", "{n} earlier decisions") : T("Earlier decisions, all reversed")}</summary><ul className="mt-1 space-y-1">{Item.Prior.map((Row) => <li key={Row.Id}><span className="font-medium">{ActionLabel(T, Row.Kind)}</span>{Row.IsReversed && ` (${T("reversed")})`}, {FormatDate(Row.CreatedAt, T.Language)}. <span lang={LangOf(Row.Reason, T.Language)} className="text-muted">{Row.Reason}</span></li>)}</ul></details>
							)}
						</div>
					</div>
				)}
				{!Item.Person && Item.Prior.length > 0 && <ul className="mt-2 text-sm text-muted">{Item.Prior.map((Row) => <li key={Row.Id}><span className="font-medium">{ActionLabel(T, Row.Kind)}</span>{Row.IsReversed && ` (${T("reversed")})`}, {FormatDate(Row.CreatedAt, T.Language)}. <span lang={LangOf(Row.Reason, T.Language)}>{Row.Reason}</span></li>)}</ul>}
				{!Props.IsDecided && (
					<details className="mt-2 text-sm" open={Item.Reports.some((Report) => Report.Details || Report.IsAutomatic)}>
						<summary className="min-h-8 text-muted hover:text-ink">{T("What the reports say")}</summary>
						<ul className="mt-1 max-w-prose space-y-2.5">
							{Item.Reports.map((Report) => (
								<li key={Report.Id} className="flex gap-2.5">
									<Flag className="mt-0.5 size-3.5 shrink-0 text-muted" aria-hidden />
									<div><p>{T(ReportReasons[Report.Reason as keyof typeof ReportReasons] ?? "Something else")}{Report.Details && `: ${Report.Details}`} {Report.IsOwner && <Badge Tone="amber">{T("Sent by the owner of the business")}</Badge>}</p><p className="text-muted">{Report.IsAutomatic ? T("Found by the automatic check: the text presents itself as an official notice. Neighbors see a label with it.") : Report.Earlier > 0 ? T("{total} earlier reports, {upheld} led to action, {dismissed} did not", { total: Report.Earlier, upheld: Report.Upheld, dismissed: Report.Dismissed }) : T("First report from this person")}</p></div>
								</li>
							))}
						</ul>
						<p className="mt-2 max-w-prose text-muted">{T("We do not show who sent a report, so nobody has to fear reporting a neighbor.")}</p>
					</details>
				)}
				{Item.Note && <p className="mt-2 max-w-prose text-sm"><span className="text-muted">{Props.IsDecided ? T("Reason") : T("Note")}: </span>{Item.Note}</p>}
				{Item.IsOwnReport && !Props.IsDecided ? <p className="mt-3 text-sm text-muted">{T("You reported this yourself, so someone else has to decide.")}</p> : (
					<div className="mt-3 flex flex-wrap gap-2">
						{Props.IsDecided ? Item.IsRemoved && Item.Status === "resolved" && <Button Size="sm" onClick={() => SetOpen("restore")}>{T("Restore the content")}</Button> : (
							<>
								{Allowed.includes("remove") && <Button Size="sm" aria-describedby={Id} onClick={() => SetOpen("remove")}>{T("Remove")}</Button>}
								{Allowed.includes("confirm") && <Button Size="sm" aria-describedby={Id} onClick={() => SetOpen("confirm")}>{T("The report was right")}</Button>}
								<Button Size="sm" aria-describedby={Id} onClick={() => SetOpen("dismiss")}>{T("Close without action")}</Button>
								<Button Size="sm" Kind="ghost" aria-describedby={Id} onClick={() => SetOpen(Allowed.includes("warn") ? "warn" : Allowed.at(-1)!)}>{T("More options")}</Button>
							</>
						)}
					</div>
				)}
				<DecisionDialog IsOpen={Open !== null} OnClose={() => SetOpen(null)} Title={T("Decide this report")} Initial={Open ?? undefined} Kinds={Open === "restore" ? ["restore"] : Allowed} HasContent={HasContent && !Item.IsRemoved} Rules={Props.Rules} OnDecide={({ Kind, ...Value }) => Props.Decide(Item.Id, { Action: Kind, ...Value })} />
			</article>
		</li>
	);
}
