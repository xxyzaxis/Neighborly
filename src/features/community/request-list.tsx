"use client";

import { useState } from "react";

import { useT } from "@/i18n/client";
import { Button } from "@/ui/button";
import { Dialog } from "@/ui/dialog";
import { Avatar, Badge } from "@/ui/display";
import { Checkbox, Field, Textarea } from "@/ui/form";
import { Ago } from "@/ui/time";
import { useAction, useToast } from "@/ui/toast";

import { AnswerRequests, Verify } from "./actions";
import { HomeLabel } from "./labels";

export type JoinRequest = { Id: string; Name: string; Image: string | null; Note: string; Flat: string; Entrance: string; Former: "removed" | "moved_out" | "declined" | null; CameWith: string | null; CreatedAt: Date };

export function RequestList(Props: { CommunityId: string; Requests: JoinRequest[]; HasBulk?: boolean; IsUnconfirmed?: boolean }) {
	const T = useT();
	const ShowToast = useToast();
	const { Run, IsWorking } = useAction();
	const [Busy, SetBusy] = useState<string | null>(null);
	const [Chosen, SetChosen] = useState<string[]>([]);
	const [Declining, SetDeclining] = useState<string[] | null>(null);
	const [Reason, SetReason] = useState("");
	const Pasts = { removed: T("Removed from here before"), moved_out: T("Moved out before"), declined: T("Declined before") };
	const Answer = async (Ids: string[], IsApproved: boolean, IsVerified = false) => {
		SetBusy(`${Ids.join()}-${IsApproved}-${IsVerified}`);
		const Names = Ids.length === 1 ? (Props.Requests.find((Item) => Item.Id === Ids[0])?.Name ?? "") : "";
		const Outcome = await Run(() => AnswerRequests(Props.CommunityId, Ids, IsApproved, IsVerified, Reason));
		SetReason("");
		SetDeclining(null);
		if (Outcome.Ok) ShowToast(Names ? (IsApproved ? (IsVerified ? T("{name} is approved and verified.", { name: Names }) : T("{name} is approved.", { name: Names })) : T("Request declined.")) : IsApproved ? T("Requests approved.") : T("Requests declined."), Names && IsApproved && !IsVerified ? { Action: { Label: T("Mark as verified"), OnSelect: () => void Run(() => Verify(Props.CommunityId, Ids[0]!, true), { Success: T("{name} is verified.", { name: Names }) }) } } : undefined);
		SetBusy(null);
		SetChosen([]);
	};
	return (
		<>
			{Props.HasBulk && Props.Requests.length > 1 && (
				<div className="flex min-h-12 flex-wrap items-center gap-3 border-b border-line">
					<Checkbox Label={T("Select all")} checked={Chosen.length === Props.Requests.length} onChange={(Event) => SetChosen(Event.target.checked ? Props.Requests.map((Item) => Item.Id) : [])} />
					{Chosen.length > 0 && <span className="flex gap-2"><Button Size="sm" disabled={IsWorking} onClick={() => Answer(Chosen, true, true)}>{T("Approve and verify")}</Button><Button Size="sm" disabled={IsWorking} onClick={() => Answer(Chosen, true)}>{T("Approve")}</Button><Button Size="sm" Kind="ghost" disabled={IsWorking} onClick={() => SetDeclining(Chosen)}>{T("Decline")}</Button></span>}
				</div>
			)}
			{!Props.IsUnconfirmed && Props.Requests.length > 0 && <p className="mt-2 text-sm text-muted">{T("Verify those you know live here. Verified residents can vote in polls for residents, and post where only verified people may.")}</p>}
			<ul className="divide-y divide-line">
				{Props.Requests.map((Item) => (
					<li key={Item.Id} className="flex flex-wrap items-center gap-x-3 gap-y-2 py-3">
						{Props.HasBulk && Props.Requests.length > 1 && <Checkbox Label={<span className="sr-only">{T("Select {name}", { name: Item.Name })}</span>} checked={Chosen.includes(Item.Id)} onChange={(Event) => SetChosen(Event.target.checked ? [...Chosen, Item.Id] : Chosen.filter((Id) => Id !== Item.Id))} />}
						<Avatar Name={Item.Name} Image={Item.Image} Size="sm" />
						<div className="min-w-0 flex-1 basis-40">
							<p className="flex flex-wrap items-center gap-x-2 gap-y-1 font-medium">{Item.Name}{Item.Former && <Badge Tone="amber">{Pasts[Item.Former]}</Badge>}</p>
							{(Item.Flat || Item.Entrance) && <p className="text-sm">{HomeLabel(T, Item)}</p>}
							{Item.Note && <p className="text-sm whitespace-pre-line wrap-anywhere">{Item.Note}</p>}
							<p className="text-sm text-muted">{Props.IsUnconfirmed ? <>{T("Approved, but the email is not confirmed yet")} · </> : Item.CameWith && <>{T("with the code {name}", { name: Item.CameWith })} · </>}<Ago Value={Item.CreatedAt} Language={T.Language} /></p>
						</div>
						<div className="flex flex-wrap gap-2">
							{!Props.IsUnconfirmed && <><Button Size="sm" disabled={IsWorking} IsLoading={Busy === `${Item.Id}-true-true`} aria-label={T("Approve and verify {name}", { name: Item.Name })} onClick={() => Answer([Item.Id], true, true)}>{T("Approve and verify")}</Button><Button Size="sm" disabled={IsWorking} IsLoading={Busy === `${Item.Id}-true-false`} aria-label={T("Approve {name}", { name: Item.Name })} onClick={() => Answer([Item.Id], true)}>{T("Approve")}</Button></>}
							<Button Size="sm" Kind="ghost" disabled={IsWorking} IsLoading={Busy === `${Item.Id}-false-false`} aria-label={T("Decline {name}", { name: Item.Name })} onClick={() => SetDeclining([Item.Id])}>{T("Decline")}</Button>
						</div>
					</li>
				))}
			</ul>
			<Dialog Size="sm" IsOpen={Declining !== null} OnClose={() => SetDeclining(null)} Title={T("Decline the request?")} Footer={<><Button onClick={() => SetDeclining(null)}>{T("Cancel")}</Button><Button Kind="danger" IsLoading={IsWorking} onClick={() => Answer(Declining!, false)}>{T("Decline")}</Button></>}>
				<Field Label={T("Reason")} IsOptional={T("optional")} Hint={T("The person receives these words and can ask again with a note for you.")}><Textarea value={Reason} maxLength={300} onChange={(Event) => SetReason(Event.target.value)} /></Field>
			</Dialog>
		</>
	);
}
