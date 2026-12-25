"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";

import { UpdateIssueStatusAction } from "@/app/(app)/issues/actions";
import { useT } from "@/i18n/client";
import { IssueStatuses } from "@/lib/catalog";
import { Button } from "@/ui/button";
import { ConfirmDialog } from "@/ui/dialog";
import { Field, Input, Select, Textarea } from "@/ui/form";
import { useAction } from "@/ui/toast";

type Next = "reviewed" | "forwarded" | "resolved" | "declined";

export function StaffUpdate(Props: { Id: string; Status: keyof typeof IssueStatuses; ForwardedTo: string }) {
	const T = useT();
	const Router = useRouter();
	const { Run, IsWorking, Failure, ErrorFor } = useAction();
	const [Status, SetStatus] = useState<Next>(Props.Status === "submitted" ? "reviewed" : Props.Status === "reviewed" ? "forwarded" : Props.Status === "forwarded" ? "resolved" : "reviewed");
	const [Note, SetNote] = useState("");
	const [ForwardedTo, SetForwardedTo] = useState(Props.ForwardedTo);
	const Submit = async (Event: FormEvent) => {
		Event.preventDefault();
		if (IsWorking) return;
		const Outcome = await Run(() => UpdateIssueStatusAction(Props.Id, { Status, Note, ForwardedTo: Status === "forwarded" ? ForwardedTo : "" }), { Success: T("Status updated. The reporter was told."), IsInline: true });
		if (!Outcome.Ok) return;
		SetNote("");
		Router.refresh();
	};
	return (
		<form onSubmit={Submit} className="space-y-4 rounded-lg border border-line bg-surface p-4">
			<h2 className="text-base">{T("Update the status")}</h2>
			<Field Label={T("New status")} Error={ErrorFor("Status")}><Select value={Status} onChange={(Event) => SetStatus(Event.target.value as Next)}>{(["reviewed", "forwarded", "resolved", "declined"] as const).map((Key) => <option key={Key} value={Key}>{T(IssueStatuses[Key])}</option>)}</Select></Field>
			{Status === "forwarded" && <Field Label={T("Forwarded to")} Hint={T("Only write this once you have really passed it on.")} Error={ErrorFor("ForwardedTo")}><Input maxLength={100} value={ForwardedTo} onChange={(Event) => SetForwardedTo(Event.target.value)} placeholder={T("Lighting department, by email")} /></Field>}
			<Field Label={T("Note for residents")} IsOptional={Status === "declined" ? undefined : T("optional")} Error={ErrorFor("Note")}><Textarea maxLength={1000} value={Note} onChange={(Event) => SetNote(Event.target.value)} placeholder={T("What happens next, or a reference number")} /></Field>
			{Failure && !Failure.Field && <p role="alert" className="text-sm text-danger">{Failure.Error}</p>}
			<Button type="submit" Kind="primary" IsLoading={IsWorking}>{T("Update status")}</Button>
		</form>
	);
}

export function ConfirmFixed(Props: { Id: string }) {
	const T = useT();
	const Router = useRouter();
	const { Run } = useAction();
	const [IsOpen, SetIsOpen] = useState(false);
	return (
		<>
			<Button onClick={() => SetIsOpen(true)}>{T("It has been fixed")}</Button>
			<ConfirmDialog IsOpen={IsOpen} OnClose={() => SetIsOpen(false)} Title={T("Mark as resolved?")} Description={T("The timeline will show that you, the reporter, confirmed it.")} ConfirmLabel={T("Yes, it is fixed")} OnConfirm={async () => {
				const Outcome = await Run(() => UpdateIssueStatusAction(Props.Id, { Status: "resolved" }), { Success: T("Thank you for closing the loop.") });
				if (Outcome.Ok) Router.refresh();
			}} />
		</>
	);
}
