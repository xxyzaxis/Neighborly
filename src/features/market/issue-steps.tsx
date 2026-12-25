"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";

import { PlanIssueAction, UpdateIssueStatusAction } from "@/app/(app)/issues/actions";
import { ConflictNotice, useBase } from "@/features/editing/conflict";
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
	const [Status, SetStatus] = useState<Next | "">("");
	const IsClosed = Props.Status === "resolved" || Props.Status === "declined";
	const [Note, SetNote] = useState("");
	const [ForwardedTo, SetForwardedTo] = useState(Props.ForwardedTo);
	const Submit = async (Event: FormEvent) => {
		Event.preventDefault();
		if (IsWorking || !Status) return;
		const Outcome = await Run(() => UpdateIssueStatusAction(Props.Id, { From: Props.Status, Status, Note, ForwardedTo: Status === "forwarded" ? ForwardedTo : "" }), { Success: T("Status updated. The reporter was told."), IsInline: true });
		if (!Outcome.Ok && Outcome.Code === "changed") Router.refresh();
		if (!Outcome.Ok) return;
		SetStatus("");
		SetNote("");
		Router.refresh();
	};
	return (
		<form onSubmit={Submit} className="space-y-4 rounded-lg border border-line bg-surface p-4">
			<h2 className="text-base">{T("Update the status")}</h2>
			<Field Label={T("New status")} Error={ErrorFor("Status")}><Select value={Status} onChange={(Event) => SetStatus(Event.target.value as Next)}><option value="" disabled>{T("Choose the new status")}</option>{(["reviewed", "forwarded", "resolved", "declined"] as const).map((Key) => <option key={Key} value={Key}>{T(IssueStatuses[Key])}</option>)}</Select></Field>
			{IsClosed && Status !== "" && Status !== Props.Status && <p className="text-sm">{T("This opens a closed report again. The reporter is told.")}</p>}
			{Status === "forwarded" && <Field Label={T("Forwarded to")} Hint={T("Only write this once you have really passed it on.")} Error={ErrorFor("ForwardedTo")}><Input maxLength={100} value={ForwardedTo} onChange={(Event) => SetForwardedTo(Event.target.value)} placeholder={T("Lighting department, by email")} /></Field>}
			<Field Label={T("Note for residents")} IsOptional={Status === "declined" ? undefined : T("optional")} Error={ErrorFor("Note")}><Textarea maxLength={1000} value={Note} onChange={(Event) => SetNote(Event.target.value)} placeholder={T("What happens next, or a reference number")} /></Field>
			{Failure && !Failure.Field && <p role="alert" className="text-sm text-danger">{Failure.Error}</p>}
			<Button type="submit" Kind="primary" disabled={!Status} IsLoading={IsWorking}>{T("Update status")}</Button>
		</form>
	);
}

export function PlanForm(Props: { Id: string; Team: { Id: string; Name: string }[]; AssigneeId: string | null; DueOn: string | null; StaffNote: string; IsOverdue: boolean }) {
	const T = useT();
	const Router = useRouter();
	const { Run, IsWorking, Failure, ErrorFor } = useAction();
	const Start = { AssigneeId: Props.AssigneeId, DueOn: Props.DueOn, StaffNote: Props.StaffNote };
	const [Values, SetValues] = useState(Start);
	const Saved = useBase(Start);
	const NameOf = (Id: unknown) => Props.Team.find((Person) => Person.Id === Id)?.Name ?? T("Nobody yet");
	return (
		<form className="space-y-4 rounded-lg border border-line bg-surface p-4" onSubmit={async (Event) => {
			Event.preventDefault();
			const Outcome = await Run(() => PlanIssueAction(Props.Id, Values, Saved.Base), { Success: T("Saved."), IsInline: true });
			Saved.Check(Outcome, Outcome.Ok ? Outcome.Data : undefined);
			if (Outcome.Ok) Router.refresh();
		}}>
			<div><h2 className="text-base">{T("Plan for the team")}</h2><p className="mt-0.5 text-sm text-muted">{T("Only the people who run the community see this. Residents see the status and your notes for them.")}</p></div>
			{Props.IsOverdue && <p className="text-sm font-medium text-danger">{T("Past its date")}</p>}
			<Field Label={T("Responsible person")} Error={ErrorFor("AssigneeId")}><Select value={Values.AssigneeId ?? ""} onChange={(Event) => SetValues({ ...Values, AssigneeId: Event.target.value || null })}><option value="">{T("Nobody yet")}</option>{Props.Team.map((Person) => <option key={Person.Id} value={Person.Id}>{Person.Name}</option>)}</Select></Field>
			<Field Label={T("Finish by")} IsOptional={T("optional")} Hint={T("The responsible person gets a reminder on that day.")} Error={ErrorFor("DueOn")}><Input type="date" value={Values.DueOn ?? ""} onChange={(Event) => SetValues({ ...Values, DueOn: Event.target.value || null })} /></Field>
			<Field Label={T("Private note")} IsOptional={T("optional")} Error={ErrorFor("StaffNote")}><Textarea maxLength={2000} rows={3} value={Values.StaffNote} onChange={(Event) => SetValues({ ...Values, StaffNote: Event.target.value })} placeholder={T("Contact of the repair company, price, where the key is")} /></Field>
			<ConflictNotice Current={Saved.Conflict} Mine={Values} OnKeep={Saved.Keep} Labels={{ AssigneeId: { Label: T("Responsible person"), Show: NameOf }, DueOn: T("Finish by"), StaffNote: T("Private note") }} />
			{Failure && !Failure.Field && !Saved.Conflict && <p role="alert" className="text-sm text-danger">{Failure.Error}</p>}
			<Button type="submit" IsLoading={IsWorking}>{T("Save")}</Button>
		</form>
	);
}

export function ConfirmFixed(Props: { Id: string; Status: keyof typeof IssueStatuses }) {
	const T = useT();
	const Router = useRouter();
	const { Run } = useAction();
	const [IsOpen, SetIsOpen] = useState(false);
	return (
		<>
			<Button onClick={() => SetIsOpen(true)}>{T("It has been fixed")}</Button>
			<ConfirmDialog IsOpen={IsOpen} OnClose={() => SetIsOpen(false)} Title={T("Mark as resolved?")} Description={T("The timeline will show that you, the reporter, confirmed it.")} ConfirmLabel={T("Yes, it is fixed")} OnConfirm={async () => {
				const Outcome = await Run(() => UpdateIssueStatusAction(Props.Id, { From: Props.Status, Status: "resolved" }), { Success: T("Thank you for closing the loop.") });
				if (Outcome.Ok) Router.refresh();
			}} />
		</>
	);
}
