"use client";

import { PartyPopper } from "lucide-react";
import { useRouter } from "next/navigation";

import { SetLostResolvedAction } from "@/app/(app)/lost/actions";
import { useT } from "@/i18n/client";
import { Button } from "@/ui/button";
import { useAction } from "@/ui/toast";

export function ResolveButton(Props: { Id: string; IsResolved: boolean; IsLost: boolean }) {
	const T = useT();
	const Router = useRouter();
	const { Run, IsWorking } = useAction();
	return (
		<Button Kind={Props.IsResolved ? "secondary" : "primary"} Icon={Props.IsResolved ? undefined : <PartyPopper />} IsLoading={IsWorking} className="w-full" onClick={async () => {
			const Outcome = await Run(() => SetLostResolvedAction(Props.Id, !Props.IsResolved), { Success: Props.IsResolved ? T("Open again.") : T("Wonderful. We told everyone who followed it.") });
			if (Outcome.Ok) Router.refresh();
		}}>{Props.IsResolved ? T("Open it again") : Props.IsLost ? T("It is back with me") : T("The owner has it")}</Button>
	);
}
