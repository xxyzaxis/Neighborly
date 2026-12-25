"use client";

import Link from "next/link";
import { useState } from "react";

import { ListAttendees } from "@/app/(app)/events/actions";
import { useT } from "@/i18n/client";
import { Button } from "@/ui/button";
import { Cx } from "@/ui/cx";
import { Dialog } from "@/ui/dialog";
import { Avatar, SkeletonRows } from "@/ui/display";
import { useAction } from "@/ui/toast";

type Person = { Id: string; Name: string; Image: string | null };

export function AttendeeList(Props: { EventId: string; People: Person[]; Going: number; Maybe: number }) {
	const T = useT();
	const { Run, IsWorking, Failure } = useAction();
	const [IsOpen, SetIsOpen] = useState(false);
	const [Tab, SetTab] = useState<"going" | "maybe">("going");
	const [Loaded, SetLoaded] = useState<{ People: Person[]; HasMore: boolean } | null>(null);
	const Load = async (Status: "going" | "maybe", Before: Person[] = []) => {
		SetTab(Status);
		if (Before.length === 0) SetLoaded(null);
		const Outcome = await Run(() => ListAttendees(Props.EventId, Status, Before.length), { IsInline: true });
		if (Outcome.Ok) SetLoaded({ People: [...Before, ...Outcome.Data.People], HasMore: Outcome.Data.HasMore });
	};
	if (Props.Going + Props.Maybe === 0) return null;
	return (
		<>
			<button type="button" onClick={() => { SetIsOpen(true); void Load("going"); }} className="flex min-h-11 w-full items-center gap-3 rounded-md text-left hover:underline">
				<span className="flex -space-x-1">{Props.People.slice(0, 5).map((Person) => <Avatar key={Person.Id} Name={Person.Name} Image={Person.Image} Size="sm" className="ring-2 ring-surface" />)}</span>
				<span className="min-w-0 text-sm text-muted">{T("See who is coming")}</span>
			</button>
			<Dialog IsOpen={IsOpen} OnClose={() => SetIsOpen(false)} Title={T("Who is coming")}>
				{Props.Maybe > 0 && (
					<div role="group" aria-label={T("Answers")} className="mb-3 flex gap-5 border-b border-line">
						{([["going", T("Going"), Props.Going], ["maybe", T("Maybe"), Props.Maybe]] as const).map(([Value, Label, Total]) => <button key={Value} type="button" aria-pressed={Tab === Value} onClick={() => Load(Value)} className={Cx("-mb-px h-11 border-b-2 text-sm font-medium", Tab === Value ? "border-brand" : "border-transparent text-muted hover:text-ink")}>{Label} <span className="text-muted tabular-nums">{Total}</span></button>)}
					</div>
				)}
				{Failure ? <p role="alert" className="py-4 text-danger">{Failure.Error}</p> : !Loaded ? <SkeletonRows Count={3} /> : (
					<ul>
						{Loaded.People.map((Person) => <li key={Person.Id}><Link href={`/u/${Person.Id}`} className="-mx-2 flex min-h-13 items-center gap-3 rounded-md px-2 hover:bg-hover"><Avatar Name={Person.Name} Image={Person.Image} Size="sm" /><span className="truncate">{Person.Name}</span></Link></li>)}
						{Loaded.People.length === 0 && <li className="py-4 text-muted">{T("Nobody here yet.")}</li>}
						{Loaded.HasMore && <li className="pt-3"><Button IsLoading={IsWorking} onClick={() => Load(Tab, Loaded.People)}>{T("Show more")}</Button></li>}
					</ul>
				)}
			</Dialog>
		</>
	);
}
