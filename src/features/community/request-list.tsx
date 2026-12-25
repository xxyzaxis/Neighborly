"use client";

import { useState } from "react";

import { useT } from "@/i18n/client";
import { Button } from "@/ui/button";
import { Avatar } from "@/ui/display";
import { Checkbox } from "@/ui/form";
import { Ago } from "@/ui/time";
import { useAction, useToast } from "@/ui/toast";

import { AnswerRequests, Verify } from "./actions";

export type JoinRequest = { Id: string; Name: string; Image: string | null; Note: string; CreatedAt: Date };

export function RequestList(Props: { CommunityId: string; Requests: JoinRequest[]; HasBulk?: boolean }) {
	const T = useT();
	const ShowToast = useToast();
	const { Run, IsWorking } = useAction();
	const [Busy, SetBusy] = useState<string | null>(null);
	const [Chosen, SetChosen] = useState<string[]>([]);
	const Answer = async (Ids: string[], IsApproved: boolean, IsVerified = false) => {
		SetBusy(`${Ids.join()}-${IsApproved}`);
		const Names = Ids.length === 1 ? (Props.Requests.find((Item) => Item.Id === Ids[0])?.Name ?? "") : "";
		const Outcome = await Run(() => AnswerRequests(Props.CommunityId, Ids, IsApproved, IsVerified));
		if (Outcome.Ok) ShowToast(Names ? (IsApproved ? T("{name} is now a member.", { name: Names }) : T("Request declined.")) : IsApproved ? T("Requests approved.") : T("Requests declined."), Names && IsApproved ? { Action: { Label: T("Mark as verified"), OnSelect: () => void Run(() => Verify(Props.CommunityId, Ids[0]!, true), { Success: T("{name} is verified.", { name: Names }) }) } } : undefined);
		SetBusy(null);
		SetChosen([]);
	};
	return (
		<>
			{Props.HasBulk && Props.Requests.length > 1 && (
				<div className="flex min-h-12 flex-wrap items-center gap-3 border-b border-line">
					<Checkbox Label={T("Select all")} checked={Chosen.length === Props.Requests.length} onChange={(Event) => SetChosen(Event.target.checked ? Props.Requests.map((Item) => Item.Id) : [])} />
					{Chosen.length > 0 && <span className="flex gap-2"><Button Size="sm" disabled={IsWorking} onClick={() => Answer(Chosen, true, true)}>{T("Approve and verify")}</Button><Button Size="sm" disabled={IsWorking} onClick={() => Answer(Chosen, true)}>{T("Approve")}</Button><Button Size="sm" Kind="ghost" disabled={IsWorking} onClick={() => Answer(Chosen, false)}>{T("Decline")}</Button></span>}
				</div>
			)}
			<ul className="divide-y divide-line">
				{Props.Requests.map((Item) => (
					<li key={Item.Id} className="flex flex-wrap items-center gap-x-3 gap-y-2 py-3">
						{Props.HasBulk && Props.Requests.length > 1 && <Checkbox Label={<span className="sr-only">{T("Select {name}", { name: Item.Name })}</span>} checked={Chosen.includes(Item.Id)} onChange={(Event) => SetChosen(Event.target.checked ? [...Chosen, Item.Id] : Chosen.filter((Id) => Id !== Item.Id))} />}
						<Avatar Name={Item.Name} Image={Item.Image} Size="sm" />
						<div className="min-w-0 flex-1 basis-40">
							<p className="font-medium">{Item.Name}</p>
							<p className="text-sm wrap-anywhere text-muted">{Item.Note && <>{Item.Note} · </>}<Ago Value={Item.CreatedAt} Language={T.Language} /></p>
						</div>
						<div className="flex gap-2">
							<Button Size="sm" disabled={IsWorking} IsLoading={Busy === `${Item.Id}-true`} aria-label={T("Approve {name}", { name: Item.Name })} onClick={() => Answer([Item.Id], true)}>{T("Approve")}</Button>
							<Button Size="sm" Kind="ghost" disabled={IsWorking} IsLoading={Busy === `${Item.Id}-false`} aria-label={T("Decline {name}", { name: Item.Name })} onClick={() => Answer([Item.Id], false)}>{T("Decline")}</Button>
						</div>
					</li>
				))}
			</ul>
		</>
	);
}
