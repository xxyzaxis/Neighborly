"use client";

import { useState } from "react";

import { ApplyAction, LeaveAction } from "@/app/(app)/ambassadors/actions";
import { useT } from "@/i18n/client";
import { Button } from "@/ui/button";
import { ConfirmDialog } from "@/ui/dialog";
import { Field, Input, Textarea } from "@/ui/form";
import { useAction } from "@/ui/toast";

export function ApplyForm() {
	const T = useT();
	const { Run, IsWorking, ErrorFor } = useAction();
	const [Values, SetValues] = useState({ Area: "", Motivation: "" });
	return (
		<form className="max-w-lg space-y-5" onSubmit={(Event) => {
			Event.preventDefault();
			Run(() => ApplyAction(Values), { Success: T("Application sent") });
		}}>
			<Field Label={T("Area you know")} Hint={T("A neighborhood or a town, never your address.")} Error={ErrorFor("Area")}><Input value={Values.Area} maxLength={80} required onChange={(Event) => SetValues({ ...Values, Area: Event.target.value })} /></Field>
			<Field Label={T("What would you like to start or improve there?")} Error={ErrorFor("Motivation")}><Textarea value={Values.Motivation} maxLength={1000} required onChange={(Event) => SetValues({ ...Values, Motivation: Event.target.value })} /></Field>
			<p className="text-sm text-muted">{T("If we accept you, your name and area are shown on this page. You can leave at any time.")}</p>
			<Button Kind="primary" type="submit" IsLoading={IsWorking}>{T("Apply")}</Button>
		</form>
	);
}

export function LeaveButton(Props: { IsPending: boolean }) {
	const T = useT();
	const { Run } = useAction();
	const [IsOpen, SetIsOpen] = useState(false);
	return (
		<>
			<Button Kind="ghost" Size="sm" className="-ml-3" onClick={() => SetIsOpen(true)}>{Props.IsPending ? T("Withdraw the application") : T("Stop being an ambassador")}</Button>
			<ConfirmDialog IsOpen={IsOpen} OnClose={() => SetIsOpen(false)} Title={Props.IsPending ? T("Withdraw the application?") : T("Stop being an ambassador?")} Description={T("Your name leaves this page. Your account and communities stay the same.")} ConfirmLabel={Props.IsPending ? T("Withdraw") : T("Stop")} OnConfirm={() => Run(() => LeaveAction(), { Success: T("Done") })} />
		</>
	);
}
