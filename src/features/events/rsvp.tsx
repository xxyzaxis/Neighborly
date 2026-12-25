"use client";

import { Check, CircleHelp, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { RespondToEvent } from "@/app/(app)/events/actions";
import { useT } from "@/i18n/client";
import { Cx } from "@/ui/cx";
import { useAction } from "@/ui/toast";

type Answer = "going" | "maybe" | "declined";

export function RsvpButtons(Props: { EventId: string; Status: Answer | "waitlist" | null; AllowMaybe: boolean; IsFull: boolean }) {
	const T = useT();
	const Router = useRouter();
	const { Run, IsWorking } = useAction();
	const [Sending, SetSending] = useState<Answer | null>(null);
	const Current = Props.Status === "waitlist" ? "going" : Props.Status;
	const IsWaiting = Props.Status === "waitlist" || (Props.IsFull && Props.Status !== "going");
	const Choose = async (Status: Answer) => {
		if (Current === Status) return;
		SetSending(Status);
		const Outcome = await Run(() => RespondToEvent(Props.EventId, Status));
		SetSending(null);
		if (Outcome.Ok) Router.refresh();
	};
	const Options = [
		{ Value: "going" as const, Label: IsWaiting ? T("Waitlist") : T("Going"), Icon: Check },
		...(Props.AllowMaybe ? [{ Value: "maybe" as const, Label: T("Maybe"), Icon: CircleHelp }] : []),
		{ Value: "declined" as const, Label: T("Can't go"), Icon: X },
	];
	return (
		<div role="group" aria-label={T("Your answer")} aria-busy={IsWorking} className="flex gap-1.5">
			{Options.map((Option) => {
				const IsOn = (Sending ?? Current) === Option.Value;
				return (
					<button key={Option.Value} type="button" aria-pressed={IsOn} disabled={IsWorking} onClick={() => Choose(Option.Value)} className={Cx("flex h-11 min-w-0 flex-auto items-center justify-center gap-1.5 rounded-md border px-2 text-sm font-medium transition-colors", IsOn ? (Option.Value === "going" ? "border-brand bg-brand text-on-brand" : "border-line-strong bg-hover") : Option.Value === "going" && !Current ? "border-brand bg-brand text-on-brand hover:bg-brand-hover" : "border-line bg-surface hover:bg-hover", Sending && !IsOn && "opacity-55")}>
						{(IsOn || (Option.Value === "going" && !Current)) && <Option.Icon className="size-4 shrink-0" aria-hidden />}
						<span className="truncate">{Option.Label}</span>
					</button>
				);
			})}
		</div>
	);
}
