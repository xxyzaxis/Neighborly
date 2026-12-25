"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { useT } from "@/i18n/client";
import type { BillingTarget } from "@/server/services/billing";
import { Button } from "@/ui/button";
import { Field, Textarea } from "@/ui/form";
import { useAction } from "@/ui/toast";

import { RequestPilotAction } from "./actions";

export function PilotRequest(Props: { Target: BillingTarget }) {
	const T = useT();
	const Router = useRouter();
	const { Run, IsWorking, Failure } = useAction();
	const [Note, SetNote] = useState("");
	return (
		<form noValidate className="mb-8 rounded-lg border border-line bg-surface p-5" onSubmit={async (Event) => {
			Event.preventDefault();
			const Outcome = await Run(() => RequestPilotAction(Props.Target, Note), { Success: T("Sent. A person from Neighborly will answer."), IsInline: true });
			if (Outcome.Ok) Router.refresh();
		}}>
			<h2 className="text-lg">{T("Try the paid tools as a pilot")}</h2>
			<p className="mt-1 mb-4 max-w-prose text-sm text-muted">{T("While payments are closed, we can switch the paid tools on for a limited time, free of charge. The pilot ends by itself, and it never turns into a paid plan.")}</p>
			<Field Label={T("What would you use them for?")} Error={Failure?.Error}><Textarea rows={3} maxLength={1000} value={Note} onChange={(Event) => SetNote(Event.target.value)} placeholder={T("For example: 24 flats, we want to book the laundry room and schedule notices.")} /></Field>
			<Button type="submit" className="mt-3" IsLoading={IsWorking}>{T("Ask for a pilot")}</Button>
		</form>
	);
}
