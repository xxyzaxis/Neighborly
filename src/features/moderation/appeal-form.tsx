"use client";

import { useState } from "react";

import { useT } from "@/i18n/client";
import { Button } from "@/ui/button";
import { Field, Textarea } from "@/ui/form";
import { useAction } from "@/ui/toast";

import { SendAppeal } from "./actions";

export function AppealForm(Props: { ActionId: string }) {
	const T = useT();
	const { Run, IsWorking, Failure } = useAction();
	const [IsOpen, SetIsOpen] = useState(false);
	const [Text, SetText] = useState("");
	if (!IsOpen) return <Button Size="sm" onClick={() => SetIsOpen(true)}>{T("Appeal")}</Button>;
	return (
		<form className="space-y-3" onSubmit={(Event) => { Event.preventDefault(); void Run(() => SendAppeal(Props.ActionId, Text), { IsInline: true, Success: T("Appeal sent. We will tell you the answer.") }); }}>
			<Field Label={T("Why is this decision wrong?")} Hint={T("A different person reads this, not the one who decided.")} Error={Failure?.Error}><Textarea autoFocus value={Text} maxLength={3000} onChange={(Event) => SetText(Event.target.value)} /></Field>
			<div className="flex gap-2"><Button type="submit" Kind="primary" IsLoading={IsWorking}>{T("Send appeal")}</Button><Button onClick={() => SetIsOpen(false)}>{T("Cancel")}</Button></div>
		</form>
	);
}
