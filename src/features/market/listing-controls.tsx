"use client";

import { RefreshCw } from "lucide-react";
import { useRouter } from "next/navigation";

import { RenewListingAction, SetListingStatusAction } from "@/app/(app)/market/actions";
import { useT } from "@/i18n/client";
import type { ListingStatuses, ListingTypes } from "@/lib/catalog";
import { Button } from "@/ui/button";
import { Choices } from "@/ui/form";
import { useAction } from "@/ui/toast";

import { StatusText } from "./labels";

type Status = keyof typeof ListingStatuses;

export function StatusControl(Props: { Id: string; Type: keyof typeof ListingTypes; Status: Status; Options: readonly Status[] }) {
	const T = useT();
	const Router = useRouter();
	const { Run, IsWorking } = useAction();
	return (
		<div aria-busy={IsWorking}>
			<p className="mb-2 text-sm font-medium">{T("Status")}</p>
			<Choices
				Label={T("Status")}
				Options={Props.Options.map((Value) => ({ Value, Label: StatusText(T, Props.Type, Value) }))}
				Selected={[Props.Status]}
				OnChange={async ([Next]) => {
					if (IsWorking || !Next || Next === Props.Status) return;
					const Outcome = await Run(() => SetListingStatusAction(Props.Id, Next), { Success: T("Status changed.") });
					if (Outcome.Ok) Router.refresh();
				}}
			/>
		</div>
	);
}

export function RenewButton(Props: { Id: string; Kind?: "primary" | "secondary"; Size?: "sm" | "md" }) {
	const T = useT();
	const Router = useRouter();
	const { Run, IsWorking } = useAction();
	return (
		<Button Kind={Props.Kind} Size={Props.Size} Icon={<RefreshCw />} IsLoading={IsWorking} onClick={async () => {
			const Outcome = await Run(() => RenewListingAction(Props.Id), { Success: T("Renewed. Neighbors can see it again.") });
			if (Outcome.Ok) Router.refresh();
		}}>{T("Renew")}</Button>
	);
}
