"use client";

import { Check, CircleHelp, Hourglass, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { RespondToEvent } from "@/app/(app)/events/actions";
import { useT } from "@/i18n/client";
import { Cx } from "@/ui/cx";
import { useAction, useToast } from "@/ui/toast";

type Answer = "going" | "maybe" | "declined";
type Status = Answer | "waitlist" | null;

export function RsvpPanel(Props: { EventId: string; Status: Status; Position: number | null; AllowMaybe: boolean; IsFull: boolean; IsMember: boolean }) {
	const T = useT();
	const Router = useRouter();
	const ShowToast = useToast();
	const { Run, IsWorking } = useAction();
	const [Seen, SetSeen] = useState(Props.Status);
	const [Status, SetStatus] = useState(Props.Status);
	if (Seen !== Props.Status) {
		SetSeen(Props.Status);
		SetStatus(Props.Status);
	}
	const Say = (Value: Status) => (Value === "going" ? T("You are going") : Value === "maybe" ? T("You might go") : Value === "waitlist" ? T("You are on the waitlist") : Value === "declined" ? T("You are not going") : Props.IsFull ? T("This event is full") : T("Are you coming?"));
	const JoinsQueue = Props.IsFull && Status !== "going";
	const Choose = async (Wanted: Answer) => {
		const Before = Status;
		if (IsWorking || Before === Wanted || (Before === "waitlist" && Wanted === "going")) return;
		SetStatus(Wanted === "going" && JoinsQueue ? "waitlist" : Wanted);
		const Outcome = await Run(() => RespondToEvent(Props.EventId, Wanted));
		if (!Outcome.Ok) return SetStatus(Before);
		SetStatus(Outcome.Data.Status);
		ShowToast(Say(Outcome.Data.Status));
		Router.refresh();
	};
	const Options = [
		...(!Props.IsMember ? [] : JoinsQueue || Status === "waitlist" ? [{ Value: "going" as const, IsOn: Status === "waitlist", Label: Status === "waitlist" ? T("On the waitlist") : T("Join the waitlist"), Icon: Hourglass }] : [{ Value: "going" as const, IsOn: Status === "going", Label: T("Going"), Icon: Check }]),
		...(Props.IsMember && Props.AllowMaybe ? [{ Value: "maybe" as const, IsOn: Status === "maybe", Label: T("Maybe"), Icon: CircleHelp }] : []),
		{ Value: "declined" as const, IsOn: Status === "declined", Label: T("Can't go"), Icon: X },
	];
	return (
		<>
			<h2 className="mb-3 text-lg">{Status === "waitlist" && Props.Status === "waitlist" && Props.Position ? T("You are number {n} on the waitlist", { n: Props.Position }) : Say(Status)}</h2>
			<div role="group" data-accent="green" aria-label={T("Your answer")} aria-busy={IsWorking} className="flex flex-wrap gap-1.5">
				{Options.map((Option) => (
					<button key={Option.Value} type="button" aria-pressed={Option.IsOn} aria-disabled={IsWorking || undefined} onClick={() => Choose(Option.Value)} className={Cx("flex h-11 min-w-0 flex-auto items-center justify-center gap-1.5 rounded-md border px-2 text-sm font-medium transition-colors", !Option.IsOn ? "border-line-strong/55 bg-surface hover:bg-hover" : Option.Value === "declined" ? "border-line-strong bg-sunken" : Status === "going" ? "border-brand bg-brand text-on-brand" : "border-brand bg-brand-soft text-brand-ink")}>
						{Option.IsOn && <Option.Icon className="size-4 shrink-0" aria-hidden />}
						<span className="truncate">{Option.Label}</span>
					</button>
				))}
			</div>
		</>
	);
}
