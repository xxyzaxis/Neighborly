"use client";

import { CircleCheck } from "lucide-react";
import { useId, useState } from "react";

import { useT } from "@/i18n/client";
import { ReportReasons } from "@/lib/catalog";
import { Button } from "@/ui/button";
import { Dialog } from "@/ui/dialog";
import { Field, Textarea } from "@/ui/form";
import { useAction } from "@/ui/toast";

import { SendReport } from "./actions";

export type ReportTarget = { PostId: string } | { CommentId: string } | { MessageId: string } | { ReviewId: string } | { BusinessId: string } | { UserId: string };
type Reason = keyof typeof ReportReasons;

export function ReportDialog(Props: { Target: ReportTarget; CommunityId?: string; IsOpen: boolean; OnClose: () => void }) {
	const T = useT();
	const Group = useId();
	const { Run, IsWorking, Failure } = useAction();
	const [Reason, SetReason] = useState<Reason | null>(null);
	const [Details, SetDetails] = useState("");
	const [IsSent, SetIsSent] = useState(false);
	const Close = () => {
		Props.OnClose();
		SetReason(null);
		SetDetails("");
		SetIsSent(false);
	};
	if (IsSent) {
		return (
			<Dialog Size="sm" IsOpen={Props.IsOpen} OnClose={Close} Title={T("Report sent")} Footer={<Button Kind="primary" onClick={Close}>{T("Done")}</Button>}>
				<div className="flex gap-3">
					<CircleCheck className="mt-0.5 size-5 shrink-0 text-brand" aria-hidden />
					<p className="text-muted">{T("Thank you. A person will review it, and we will tell you the outcome. The person you reported does not find out who sent it.")}</p>
				</div>
			</Dialog>
		);
	}
	return (
		<Dialog
			IsOpen={Props.IsOpen}
			OnClose={Close}
			Title={T("Report a problem")}
			Description={T("Your name stays hidden from the person you report.")}
			Footer={
				<>
					<Button onClick={Close}>{T("Cancel")}</Button>
					<Button Kind="primary" disabled={!Reason} IsLoading={IsWorking} onClick={async () => {
						const Outcome = await Run(() => SendReport({ Target: Props.Target, CommunityId: Props.CommunityId, Reason: Reason!, Details }), { IsInline: true });
						if (Outcome.Ok) SetIsSent(true);
					}}>{T("Send report")}</Button>
				</>
			}
		>
			<fieldset>
				<legend className="mb-1 text-sm font-medium">{T("What is the problem?")}</legend>
				<div className="grid sm:grid-cols-2 sm:gap-x-4">
					{(Object.keys(ReportReasons) as Reason[]).map((Key) => (
						<label key={Key} className="flex min-h-11 cursor-pointer items-center gap-2.5">
							<input type="radio" name={Group} checked={Reason === Key} onChange={() => SetReason(Key)} className="size-[18px] shrink-0 accent-brand" />
							{T(ReportReasons[Key])}
						</label>
					))}
				</div>
			</fieldset>
			<Field Label={T("Anything that helps us understand")} IsOptional={T("optional")} className="mt-4">
				<Textarea value={Details} maxLength={1000} onChange={(Event) => SetDetails(Event.target.value)} />
			</Field>
			{Failure && <p role="alert" className="mt-3 text-sm text-danger">{Failure.Error}</p>}
			<p className="mt-4 text-sm text-muted">{T("If someone is in danger right now, call 112.")}</p>
		</Dialog>
	);
}
