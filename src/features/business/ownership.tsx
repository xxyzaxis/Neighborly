"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import { useT } from "@/i18n/client";
import { Button } from "@/ui/button";
import { ConfirmDialog } from "@/ui/dialog";
import { Avatar } from "@/ui/display";
import { Field, Input } from "@/ui/form";
import { useAction } from "@/ui/toast";

import { FindSuccessors, HandOverBusiness, LeaveBusiness } from "./actions";

export function OwnershipTools(Props: { BusinessId: string; Slug: string; Name: string }) {
	const T = useT();
	const Router = useRouter();
	const { Run } = useAction();
	const [Query, SetQuery] = useState("");
	const [Found, SetFound] = useState<{ Id: string; Name: string; Image: string | null }[] | null>(null);
	const [Chosen, SetChosen] = useState<{ Id: string; Name: string } | null>(null);
	const [IsLeaving, SetIsLeaving] = useState(false);
	useEffect(() => {
		if (Query.trim().length < 2) {
			SetFound(null);
			return;
		}
		let IsCurrent = true;
		const Timer = setTimeout(async () => {
			const Outcome = await FindSuccessors(Props.BusinessId, Query).catch(() => null);
			if (IsCurrent && Outcome?.Ok) SetFound(Outcome.Data);
		}, 250);
		return () => {
			IsCurrent = false;
			clearTimeout(Timer);
		};
	}, [Query, Props.BusinessId]);
	const Finish = () => {
		Router.push(`/directory/${Props.Slug}`);
		Router.refresh();
	};
	return (
		<div className="max-w-2xl divide-y divide-line">
			<section className="pb-8">
				<h2 className="text-lg">{T("Hand the page over")}</h2>
				<p className="mt-1 mb-4 text-sm text-muted">{T("The new manager gets every right at once, and you lose access. You can choose someone from your communities.")}</p>
				<Field Label={T("Who takes over")}><Input type="search" value={Query} autoComplete="off" placeholder={T("Search by name")} onChange={(Event) => SetQuery(Event.target.value)} /></Field>
				<ul aria-live="polite" className="mt-2 divide-y divide-line">
					{Found?.map((Person) => <li key={Person.Id} className="flex items-center gap-3 py-2"><Avatar Name={Person.Name} Image={Person.Image} Size="sm" /><span className="min-w-0 flex-1 truncate">{Person.Name}</span><Button Size="sm" aria-label={T("Hand over to {name}", { name: Person.Name })} onClick={() => SetChosen(Person)}>{T("Hand over")}</Button></li>)}
					{Found?.length === 0 && <li className="py-3 text-muted">{T("Nobody with that name in your communities.")}</li>}
				</ul>
			</section>
			<section className="py-8">
				<h2 className="text-lg">{T("Stop managing this page")}</h2>
				<p className="mt-1 mb-4 text-sm text-muted">{T("The page stays in the directory without the verified mark, so someone else can ask to manage it. Sponsorships stop. If the business has closed for good, write to support and we take the page down.")}</p>
				<Button className="text-danger" onClick={() => SetIsLeaving(true)}>{T("Stop managing this page")}</Button>
			</section>
			<ConfirmDialog IsOpen={Chosen !== null} OnClose={() => SetChosen(null)} Title={T("Hand {business} over to {person}?", { business: Props.Name, person: Chosen?.Name ?? "" })} Description={T("You lose access at once. Only the new manager can give it back to you.")} ConfirmLabel={T("Hand over")} IsDangerous OnConfirm={async () => {
				if ((await Run(() => HandOverBusiness(Props.BusinessId, Chosen!.Id), { Success: T("{name} now manages the page.", { name: Chosen!.Name }) })).Ok) Finish();
			}} />
			<ConfirmDialog IsOpen={IsLeaving} OnClose={() => SetIsLeaving(false)} Title={T("Stop managing {name}?", { name: Props.Name })} Description={T("You lose access at once. To get it back, you would have to ask for the page again. Unpaid sponsorships are deleted and paid ones stop. If you already paid, write to support about the unused time.")} ConfirmLabel={T("Stop managing")} IsDangerous OnConfirm={async () => {
				if ((await Run(() => LeaveBusiness(Props.BusinessId), { Success: T("You no longer manage this page.") })).Ok) Finish();
			}} />
		</div>
	);
}
