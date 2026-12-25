"use client";

import { Ban, CircleCheck } from "lucide-react";
import { useRouter } from "next/navigation";
import { useId, useRef, useState } from "react";

import { BlockAction } from "@/app/(app)/messages/actions";
import { useT } from "@/i18n/client";
import { ReportReasons } from "@/lib/catalog";
import { Button } from "@/ui/button";
import { Dialog } from "@/ui/dialog";
import { Field, Textarea } from "@/ui/form";
import { Announce, useAction } from "@/ui/toast";

import { SendReport } from "./actions";

export type ReportTarget = { PostId: string } | { CommentId: string } | { MessageId: string } | { ReviewId: string } | { BusinessId: string } | { UserId: string };
type Reason = keyof typeof ReportReasons;

export function ReportDialog(Props: { Target: ReportTarget; CommunityId?: string; Person?: { Id: string; Name: string } | null; Messages?: { Id: string; Text: string; When: string }[]; IsOpen: boolean; OnClose: () => void }) {
	const T = useT();
	const Group = useId();
	const { Run, IsWorking, Failure } = useAction();
	const [Reason, SetReason] = useState<Reason | null>(null);
	const [Details, SetDetails] = useState("");
	const [Attached, SetAttached] = useState<string[]>([]);
	const [IsSent, SetIsSent] = useState(false);
	const [IsBlocked, SetIsBlocked] = useState(false);
	const Done = useRef<HTMLButtonElement>(null);
	const Thanks = T("Thank you. A person will review it, and we will tell you the outcome. The person you reported does not find out who sent it.");
	const Router = useRouter();
	const Close = () => {
		if (IsBlocked) Router.refresh();
		Props.OnClose();
		SetReason(null);
		SetDetails("");
		SetAttached([]);
		SetIsSent(false);
		SetIsBlocked(false);
	};
	if (IsSent) {
		return (
			<Dialog Size="sm" IsOpen={Props.IsOpen} OnClose={Close} Title={T("Report sent")} Footer={
				<>
					{Props.Person && !IsBlocked && <Button Icon={<Ban />} IsLoading={IsWorking} onClick={async () => {
						if (!(await Run(() => BlockAction(Props.Person!.Id, true), { Announce: T("Blocked") })).Ok) return;
						SetIsBlocked(true);
						Done.current?.focus();
					}}>{T("Block {name}", { name: Props.Person.Name.split(" ")[0]! })}</Button>}
					<Button ref={Done} autoFocus Kind="primary" onClick={Close}>{T("Done")}</Button>
				</>
			}>
				<div className="flex gap-3">
					<CircleCheck className="mt-0.5 size-5 shrink-0 text-brand" aria-hidden />
					<div className="space-y-2 text-muted">
						<p>{Thanks}</p>
						{Props.Person && <p>{IsBlocked ? T("Blocked. You find them in Settings, under Blocked and muted people.") : T("If you do not want to hear from them again, you can also block them. They are not told.")}</p>}
					</div>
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
						const Outcome = await Run(() => SendReport({ Target: Props.Target, CommunityId: Props.CommunityId, Reason: Reason!, Details, MessageIds: Attached }), { IsInline: true });
						if (!Outcome.Ok) return;
						SetIsSent(true);
						Announce(`${T("Report sent")}. ${Thanks}`);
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
			{Props.Messages && Props.Messages.length > 0 && (
				<fieldset className="mt-4">
					<legend className="text-sm font-medium">{T("Which messages should we see?")}</legend>
					<p className="mb-1 text-sm text-muted">{T("We see only the ones you tick, not the rest of the conversation.")}</p>
					<div className="max-h-52 divide-y divide-line overflow-y-auto rounded-md border border-line px-3">
						{Props.Messages.map((Item) => (
							<label key={Item.Id} className="flex min-h-11 cursor-pointer items-start gap-2.5 py-2.5">
								<input type="checkbox" checked={Attached.includes(Item.Id)} disabled={Attached.length >= 20 && !Attached.includes(Item.Id)} onChange={(Event) => SetAttached(Event.target.checked ? [...Attached, Item.Id] : Attached.filter((Id) => Id !== Item.Id))} className="mt-0.5 size-[18px] shrink-0 accent-brand" />
								<span className="min-w-0"><span className="line-clamp-3 text-sm wrap-anywhere">{Item.Text}</span><span className="block text-xs text-muted">{Item.When}</span></span>
							</label>
						))}
					</div>
				</fieldset>
			)}
			<Field Label={T("Anything that helps us understand")} IsOptional={T("optional")} className="mt-4">
				<Textarea value={Details} maxLength={1000} onChange={(Event) => SetDetails(Event.target.value)} />
			</Field>
			{Failure && <p role="alert" className="mt-3 text-sm text-danger">{Failure.Error}</p>}
			<p className="mt-4 text-sm text-muted">{T("If someone is in danger right now, call 112.")}</p>
		</Dialog>
	);
}
