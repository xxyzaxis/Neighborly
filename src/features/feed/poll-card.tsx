"use client";

import { Check } from "lucide-react";
import { useEffect, useId, useState } from "react";

import { useT } from "@/i18n/client";
import { Button } from "@/ui/button";
import { Cx } from "@/ui/cx";
import { ConfirmDialog } from "@/ui/dialog";
import { FormatDate } from "@/ui/time";
import { useAction } from "@/ui/toast";

import { EndPoll, Vote } from "./actions";
import type { PollView } from "./types";

export function PollCard(Props: { Poll: PollView; CanClose?: boolean; IsPreview?: boolean }) {
	const T = useT();
	const Group = useId();
	const { Run, IsWorking } = useAction();
	const [Poll, SetPoll] = useState(Props.Poll);
	const [Chosen, SetChosen] = useState<string[]>(Props.Poll.MyOptionIds);
	const [IsChanging, SetIsChanging] = useState(false);
	const [IsClosing, SetIsClosing] = useState(false);
	useEffect(() => {
		SetPoll(Props.Poll);
		SetChosen(Props.Poll.MyOptionIds);
	}, [Props.Poll]);
	const HasVoted = Poll.MyOptionIds.length > 0;
	const IsVoting = !Poll.IsClosed && (!HasVoted || IsChanging);
	const Most = Math.max(...Poll.Options.map((Option) => Option.Votes ?? 0));
	const Submit = async () => {
		const Outcome = await Run(() => Vote(Poll.Id, Chosen), { Success: T("Your vote is in") });
		if (!Outcome.Ok) return;
		SetPoll(Outcome.Data);
		SetIsChanging(false);
	};
	return (
		<div className="rounded-lg border border-line bg-surface p-4">
			{IsVoting ? (
				<fieldset disabled={Props.IsPreview} className="space-y-2">
					<legend className="mb-2 text-sm text-muted">{Poll.IsMultiple ? T("Choose any that apply") : T("Choose one")}</legend>
					{Poll.Options.map((Option) => {
						const IsOn = Chosen.includes(Option.Id);
						return (
							<label key={Option.Id} className={Cx("flex min-h-11 cursor-pointer items-center gap-3 rounded-md border px-3 py-2 transition-colors", IsOn ? "border-brand bg-brand-soft" : "border-line hover:bg-hover")}>
								<input type={Poll.IsMultiple ? "checkbox" : "radio"} name={Group} checked={IsOn} onChange={() => SetChosen(Poll.IsMultiple ? (IsOn ? Chosen.filter((Id) => Id !== Option.Id) : [...Chosen, Option.Id]) : [Option.Id])} className="size-[18px] shrink-0 accent-brand" />
								<span className="wrap-anywhere">{Option.Label}</span>
							</label>
						);
					})}
					<div className="flex gap-2 pt-1">
						<Button Size="sm" disabled={Chosen.length === 0} IsLoading={IsWorking} onClick={Submit}>{HasVoted ? T("Change my vote") : T("Vote")}</Button>
						{IsChanging && <Button Size="sm" Kind="ghost" onClick={() => { SetIsChanging(false); SetChosen(Poll.MyOptionIds); }}>{T("Cancel")}</Button>}
					</div>
				</fieldset>
			) : (
				<ul className="space-y-2.5">
					{Poll.Options.map((Option) => {
						const Share = Poll.Voters > 0 ? Math.round(((Option.Votes ?? 0) / Poll.Voters) * 100) : 0;
						const IsLeading = Most > 0 && Option.Votes === Most;
						return (
							<li key={Option.Id}>
								<div className="mb-1 flex items-baseline gap-2 text-sm">
									<span className={Cx("wrap-anywhere", IsLeading && "font-semibold")}>{Option.Label}</span>
									{Poll.MyOptionIds.includes(Option.Id) && <span className="inline-flex shrink-0 items-center gap-0.5 text-xs text-brand-ink"><Check className="size-3.5" aria-hidden />{T("Your vote")}</span>}
									<span className="ml-auto shrink-0 text-muted tabular-nums">{Share}% ({Option.Votes ?? 0})</span>
								</div>
								<div className="h-2 overflow-hidden rounded-sm bg-sunken"><div className={Cx("h-full rounded-sm", IsLeading ? "bg-brand" : "bg-line-strong/60")} style={{ width: `${Share}%` }} /></div>
							</li>
						);
					})}
				</ul>
			)}
			<div className="mt-3.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted">
				<span>{T.Count(Poll.Voters, "{n} person voted", "{n} people voted")}</span>
				<span>{Poll.IsClosed ? T("Closed {date}", { date: FormatDate(Poll.ClosesAt, T.Language, { day: "numeric", month: "short" }) }) : T("Closes {date}", { date: FormatDate(Poll.ClosesAt, T.Language, { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }) })}</span>
				{Poll.IsVerifiedOnly && <span>{T("Verified residents only")}</span>}
				{!IsVoting && !Poll.IsClosed && <button type="button" onClick={() => SetIsChanging(true)} className="min-h-8 font-medium text-brand-ink hover:underline pointer-coarse:min-h-11">{T("Change my vote")}</button>}
				{Props.CanClose && !Poll.IsClosed && <button type="button" onClick={() => SetIsClosing(true)} className="min-h-8 font-medium hover:text-ink hover:underline pointer-coarse:min-h-11">{T("Close poll now")}</button>}
			</div>
			<p className="mt-1 text-xs text-muted">{T("Informal poll, not a legal vote of owners")}</p>
			<ConfirmDialog IsOpen={IsClosing} OnClose={() => SetIsClosing(false)} Title={T("Close this poll?")} Description={T("Nobody can vote after that, and everyone sees the results.")} ConfirmLabel={T("Close poll")} OnConfirm={async () => {
				const Outcome = await Run(() => EndPoll(Poll.Id), { Success: T("Poll closed") });
				if (Outcome.Ok) SetPoll(Outcome.Data);
			}} />
		</div>
	);
}
