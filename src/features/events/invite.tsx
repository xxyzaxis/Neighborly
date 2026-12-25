"use client";

import { Search, UserPlus } from "lucide-react";
import { useEffect, useState } from "react";

import { InviteNeighbors, SearchInvitees } from "@/app/(app)/events/actions";
import { useT } from "@/i18n/client";
import { Button } from "@/ui/button";
import { Dialog } from "@/ui/dialog";
import { Avatar, SkeletonRows } from "@/ui/display";
import { Input } from "@/ui/form";
import { useAction, useToast } from "@/ui/toast";

type Person = { Id: string; Name: string; Image: string | null; IsInvited: boolean };

export function InviteButton(Props: { EventId: string; CommunityName: string }) {
	const T = useT();
	const ShowToast = useToast();
	const { Run, IsWorking } = useAction();
	const Lookup = useAction();
	const [IsOpen, SetIsOpen] = useState(false);
	const [Query, SetQuery] = useState("");
	const [People, SetPeople] = useState<Person[] | null>(null);
	const [Chosen, SetChosen] = useState<string[]>([]);
	useEffect(() => {
		if (!IsOpen) return;
		let IsCurrent = true;
		const Timer = setTimeout(async () => {
			const Outcome = await Lookup.Run(() => SearchInvitees(Props.EventId, Query), { IsInline: true });
			if (IsCurrent && Outcome.Ok) SetPeople(Outcome.Data);
		}, Query ? 250 : 0);
		return () => {
			IsCurrent = false;
			clearTimeout(Timer);
		};
	}, [IsOpen, Query, Props.EventId]);
	const Close = () => {
		SetIsOpen(false);
		SetChosen([]);
		SetQuery("");
	};
	const Send = async () => {
		const Outcome = await Run(() => InviteNeighbors(Props.EventId, Chosen));
		if (!Outcome.Ok) return;
		ShowToast(Outcome.Data.Invited === 0 ? T("They have already been invited.") : T.Count(Outcome.Data.Invited, "{n} neighbor invited", "{n} neighbors invited"));
		Close();
	};
	return (
		<>
			<Button Icon={<UserPlus aria-hidden />} onClick={() => SetIsOpen(true)}>{T("Invite")}</Button>
			<Dialog
				IsOpen={IsOpen}
				OnClose={Close}
				Title={T("Invite neighbors")}
				Description={T("Members of {community} get one notification from you.", { community: Props.CommunityName })}
				Footer={<Button Kind="primary" disabled={Chosen.length === 0} IsLoading={IsWorking} onClick={Send}>{Chosen.length === 0 ? T("Send invitations") : T.Count(Chosen.length, "Invite {n} neighbor", "Invite {n} neighbors")}</Button>}
			>
				<div className="relative mb-2">
					<Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted" aria-hidden />
					<Input type="search" aria-label={T("Search members")} placeholder={T("Search members")} value={Query} onChange={(Event) => SetQuery(Event.target.value)} className="pl-9" />
				</div>
				{Lookup.Failure ? <p role="alert" className="py-4 text-danger">{Lookup.Failure.Error}</p> : !People ? <SkeletonRows Count={3} /> : People.length === 0 ? <p className="py-6 text-center text-muted">{Query ? T("No members match that name.") : T("Everyone here has already answered.")}</p> : (
					<ul className="min-h-60">
						{People.map((Person) => (
							<li key={Person.Id}>
								<label className="-mx-2 flex min-h-13 cursor-pointer items-center gap-3 rounded-md px-2 hover:bg-hover has-disabled:cursor-default has-disabled:opacity-60">
									<Avatar Name={Person.Name} Image={Person.Image} Size="sm" />
									<span className="min-w-0 flex-1 truncate">{Person.Name}</span>
									{Person.IsInvited ? <span className="text-sm text-muted">{T("Invited")}</span> : <input type="checkbox" className="size-[18px] accent-brand" checked={Chosen.includes(Person.Id)} disabled={!Chosen.includes(Person.Id) && Chosen.length >= 20} onChange={(Event) => SetChosen(Event.target.checked ? [...Chosen, Person.Id] : Chosen.filter((Id) => Id !== Person.Id))} />}
								</label>
							</li>
						))}
					</ul>
				)}
			</Dialog>
		</>
	);
}
