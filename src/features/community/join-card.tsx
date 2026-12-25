"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { useT } from "@/i18n/client";
import { Button } from "@/ui/button";
import { Field, Input, Textarea } from "@/ui/form";
import { useAction } from "@/ui/toast";

import { AcceptCode } from "./actions";

export function AcceptButton(Props: { Code: string; Name: string; NeedsApproval: boolean }) {
	const T = useT();
	const Router = useRouter();
	const { Run, IsWorking, Failure } = useAction();
	const [Note, SetNote] = useState("");
	return (
		<form className="space-y-4" onSubmit={async (Event) => {
			Event.preventDefault();
			const Outcome = await Run(() => AcceptCode(Props.Code, Note), { IsInline: true });
			if (!Outcome.Ok) return;
			if (Outcome.Data.Status === "active") Router.push(`/c/${Outcome.Data.Slug}`);
			else Router.refresh();
		}}>
			{Props.NeedsApproval && <Field Label={T("Note for the administrator")} IsOptional={T("optional")} Hint={T("Only administrators see it, and it is deleted once they decide.")}><Textarea value={Note} maxLength={300} onChange={(Event) => SetNote(Event.target.value)} /></Field>}
			{Failure && <p role="alert" className="text-danger">{Failure.Error}</p>}
			<Button type="submit" Kind="primary" Size="lg" className="w-full" IsLoading={IsWorking}>{Props.NeedsApproval ? T("Ask to join {name}", { name: Props.Name }) : T("Join {name}", { name: Props.Name })}</Button>
		</form>
	);
}

export function CodeForm() {
	const T = useT();
	const Router = useRouter();
	const [Code, SetCode] = useState("");
	const [Problem, SetProblem] = useState<string | null>(null);
	return (
		<form action="/join" noValidate className="space-y-4" onSubmit={(Event) => {
			Event.preventDefault();
			const Clean = Code.toUpperCase().replace(/^.*\/JOIN\//, "").replace(/[^A-Z0-9]/g, "");
			if (Clean.length < 4) return SetProblem(T("Enter the whole code from your invitation."));
			Router.push(`/join/${Clean}`);
		}}>
			<Field Label={T("Invitation code")} Hint={T("You will find it on the poster or in the message you got.")} Error={Problem}><Input name="code" value={Code} autoCapitalize="characters" autoComplete="off" spellCheck={false} className="h-12 font-mono text-lg tracking-widest uppercase" onChange={(Event) => { SetCode(Event.target.value); SetProblem(null); }} /></Field>
			<Button type="submit" Kind="primary" Size="lg" className="w-full">{T("Continue")}</Button>
		</form>
	);
}
