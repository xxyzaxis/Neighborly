"use client";

import { useState } from "react";

import { DeclinePilotAction, GrantPilotAction, RevokePilotAction } from "@/app/(app)/platform/actions";
import { useT } from "@/i18n/client";
import { BusinessPlans, CommunityPlans } from "@/lib/plans";
import type { BillingTarget, PaidPlan } from "@/server/services/billing";
import { Button } from "@/ui/button";
import { Dialog } from "@/ui/dialog";
import { Choices, Field, Input, Select, Textarea } from "@/ui/form";
import { useAction } from "@/ui/toast";

import { ReasonButton } from "./forms";

const InDays = (Days: number) => new Date(Date.now() + Days * 86_400_000).toISOString().slice(0, 10);

export function GrantPilotButton(Props: { Target: BillingTarget; Name: string; Current?: { Plan: string; Until: string; Reason: string }; IsPrimary?: boolean }) {
	const T = useT();
	const { Run, IsWorking, Failure, ErrorFor } = useAction();
	const Plans: { Key: PaidPlan; Name: string }[] = Props.Target.Kind === "community" ? [{ Key: "pro", Name: CommunityPlans.pro.Name }, { Key: "plus", Name: CommunityPlans.plus.Name }] : Props.Target.Kind === "business" ? [{ Key: "business_pro", Name: BusinessPlans.business_pro.Name }] : [{ Key: "organization", Name: CommunityPlans.organization.Name }];
	const [IsOpen, SetIsOpen] = useState(false);
	const [Values, SetValues] = useState({ Plan: (Props.Current?.Plan ?? Plans[0]!.Key) as PaidPlan, Until: Props.Current?.Until ?? InDays(90), Reason: Props.Current?.Reason ?? "" });
	return (
		<>
			<Button Size="sm" Kind={Props.IsPrimary ? "primary" : "secondary"} onClick={() => SetIsOpen(true)}>{Props.Current ? T("Change") : T("Start a pilot")}</Button>
			<Dialog
				IsOpen={IsOpen}
				OnClose={() => SetIsOpen(false)}
				Title={T("Pilot for {name}", { name: Props.Name })}
				Description={T("The paid tools work until the date you choose and then stop by themselves. Nobody is charged, and nothing is deleted. The people who run it are told.")}
				Footer={<><Button onClick={() => SetIsOpen(false)}>{T("Cancel")}</Button><Button Kind="primary" IsLoading={IsWorking} onClick={async () => {
					const Outcome = await Run(() => GrantPilotAction(Props.Target, Values), { Success: T("The pilot is running"), IsInline: true });
					if (Outcome.Ok) SetIsOpen(false);
				}}>{Props.Current ? T("Save") : T("Start a pilot")}</Button></>}
			>
				<div className="space-y-5">
					{Plans.length > 1 && <Field Label={T("Plan")} Error={ErrorFor("Plan")}><Select value={Values.Plan} onChange={(Event) => SetValues({ ...Values, Plan: Event.target.value as PaidPlan })}>{Plans.map((Item) => <option key={Item.Key} value={Item.Key}>{Item.Name}</option>)}</Select></Field>}
					<Choices Label={T("Length")} Options={[{ Value: "30", Label: T("30 days") }, { Value: "90", Label: T("90 days") }, { Value: "180", Label: T("180 days") }, { Value: "365", Label: T("1 year") }]} Selected={(["30", "90", "180", "365"] as const).filter((Days) => InDays(Number(Days)) === Values.Until)} OnChange={(Next) => SetValues({ ...Values, Until: InDays(Number(Next[0])) })} />
					<Field Label={T("Last day")} Error={ErrorFor("Until")}><Input type="date" min={InDays(1)} max={InDays(365)} value={Values.Until} onChange={(Event) => SetValues({ ...Values, Until: Event.target.value })} /></Field>
					<Field Label={T("Reason")} Hint={T("Saved in the audit log.")} Error={ErrorFor("Reason")}><Textarea rows={2} maxLength={500} value={Values.Reason} onChange={(Event) => SetValues({ ...Values, Reason: Event.target.value })} /></Field>
					{Failure && !Failure.Field && <p role="alert" className="text-sm text-danger">{Failure.Error}</p>}
				</div>
			</Dialog>
		</>
	);
}

export function RevokePilotButton(Props: { Id: string; Name: string }) {
	const T = useT();
	return <ReasonButton Label={T("End now")} Kind="ghost" IsDangerous Title={T("End the pilot of {name}?", { name: Props.Name })} Description={T("The paid tools stop at once. Nothing is deleted. The people who run it are told.")} FieldLabel={T("Reason")} Hint={T("The person reads this word for word.")} Success={T("The pilot has ended")} OnSubmit={(Reason) => RevokePilotAction(Props.Id, Reason)} />;
}

export function DeclinePilotButton(Props: { Id: string; Name: string }) {
	const T = useT();
	return <ReasonButton Label={T("Decline")} Title={T("Decline the pilot for {name}", { name: Props.Name })} FieldLabel={T("Reason")} Hint={T("The person reads this word for word.")} Success={T("Request declined")} OnSubmit={(Reason) => DeclinePilotAction(Props.Id, Reason)} />;
}
