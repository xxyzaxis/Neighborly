"use client";

import { Plus, Settings2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { ArchiveFacility, CreateFacility, UpdateFacility } from "@/app/(app)/facilities/actions";
import { ConflictNotice, useBase } from "@/features/editing/conflict";
import { useT } from "@/i18n/client";
import type { FacilityFields } from "@/server/services/facilities";
import { Button } from "@/ui/button";
import { ConfirmDialog, Dialog } from "@/ui/dialog";
import { Field, Input, Select, Textarea } from "@/ui/form";
import { useAction } from "@/ui/toast";

export function FacilityDialog(Props: { Communities: { Id: string; Name: string }[]; Existing?: FacilityFields & { Id: string }; IsPrimary?: boolean }) {
	const T = useT();
	const Router = useRouter();
	const { Run, IsWorking, ErrorFor } = useAction();
	const [IsOpen, SetIsOpen] = useState(false);
	const [IsRemoving, SetIsRemoving] = useState(false);
	const [CommunityId, SetCommunityId] = useState(Props.Communities[0]?.Id ?? "");
	const [Values, SetValues] = useState<FacilityFields>(Props.Existing ?? { Name: "", Description: "", OpenHour: 8, CloseHour: 22, SlotMinutes: 60, MaxDaysAhead: 30, MaxActive: 2 });
	const Pick = (Item: FacilityFields): FacilityFields => ({ Name: Item.Name, Description: Item.Description, OpenHour: Item.OpenHour, CloseHour: Item.CloseHour, SlotMinutes: Item.SlotMinutes, MaxDaysAhead: Item.MaxDaysAhead, MaxActive: Item.MaxActive });
	const Saved = useBase(Pick(Values));
	const Open = () => {
		if (Props.Existing) {
			SetValues(Props.Existing);
			Saved.SetBase(Pick(Props.Existing));
		}
		SetIsOpen(true);
	};
	const Set = (Changes: Partial<FacilityFields>) => SetValues((Now) => ({ ...Now, ...Changes }));
	const Hour = (Value: number) => `${String(Value).padStart(2, "0")}:00`;
	const Save = async () => {
		const Input = Pick(Values);
		const Existing = Props.Existing;
		const Outcome = Existing ? await Run(() => UpdateFacility(Existing.Id, Input, Saved.Base), { Success: T("Changes saved") }) : await Run(() => CreateFacility(CommunityId, Input), { Success: T("Neighbors can now book it") });
		Saved.Check(Outcome);
		if (!Outcome.Ok) return;
		SetIsOpen(false);
		if (!Existing) SetValues({ ...Values, Name: "", Description: "" });
		Router.refresh();
	};
	return (
		<>
			<Button Kind={Props.IsPrimary ? "primary" : "secondary"} Icon={Props.Existing ? <Settings2 aria-hidden /> : <Plus aria-hidden />} onClick={Open}>{Props.Existing ? T("Booking rules") : T("Add a space")}</Button>
			<Dialog IsOpen={IsOpen} OnClose={() => SetIsOpen(false)} Title={Props.Existing ? T("Booking rules") : T("Add a space to book")} Footer={<><Button onClick={() => SetIsOpen(false)}>{T("Cancel")}</Button><Button Kind="primary" IsLoading={IsWorking} onClick={Save}>{T("Save")}</Button></>}>
				<div className="space-y-4">
					<ConflictNotice Current={Saved.Conflict} Mine={{ ...Values }} OnKeep={Saved.Keep} Labels={{ Name: T("Name"), Description: T("Good to know"), OpenHour: { Label: T("Opens"), Show: (Value) => Hour(Number(Value)) }, CloseHour: { Label: T("Closes"), Show: (Value) => Hour(Number(Value)) }, SlotMinutes: { Label: T("One booking lasts"), Show: (Value) => T("{n} minutes", { n: Number(Value) }) }, MaxActive: T("Bookings per person"), MaxDaysAhead: T("Days ahead") }} />
					{!Props.Existing && Props.Communities.length > 1 && <Field Label={T("Community")}><Select value={CommunityId} onChange={(Event) => SetCommunityId(Event.target.value)}>{Props.Communities.map((Item) => <option key={Item.Id} value={Item.Id}>{Item.Name}</option>)}</Select></Field>}
					<Field Label={T("Name")} Error={ErrorFor("Name")}><Input value={Values.Name} maxLength={80} onChange={(Event) => Set({ Name: Event.target.value })} placeholder={T("Laundry room, common room, sauna")} /></Field>
					<Field Label={T("Good to know")} IsOptional={T("optional")} Error={ErrorFor("Description")}><Textarea rows={3} value={Values.Description} maxLength={600} onChange={(Event) => Set({ Description: Event.target.value })} placeholder={T("Where the key is, what to leave behind clean")} /></Field>
					<div className="grid grid-cols-2 gap-3">
						<Field Label={T("Opens")} Error={ErrorFor("OpenHour")}><Select value={Values.OpenHour} onChange={(Event) => Set({ OpenHour: Number(Event.target.value) })}>{Array.from({ length: 24 }, (_Unused, Value) => <option key={Value} value={Value}>{Hour(Value)}</option>)}</Select></Field>
						<Field Label={T("Closes")} Error={ErrorFor("CloseHour")}><Select value={Values.CloseHour} onChange={(Event) => Set({ CloseHour: Number(Event.target.value) })}>{Array.from({ length: 24 }, (_Unused, Value) => <option key={Value + 1} value={Value + 1}>{Hour(Value + 1)}</option>)}</Select></Field>
						<Field Label={T("One booking lasts")} className="col-span-2"><Select value={Values.SlotMinutes} onChange={(Event) => Set({ SlotMinutes: Number(Event.target.value) as FacilityFields["SlotMinutes"] })}>{[30, 60, 90, 120, 180, 240].map((Value) => <option key={Value} value={Value}>{Value % 60 === 0 ? T.Count(Value / 60, "{n} hour", "{n} hours") : T("{n} minutes", { n: Value })}</option>)}</Select></Field>
						<Field Label={T("Bookings per person")} Hint={T("Upcoming, at one time")} Error={ErrorFor("MaxActive")}><Input type="number" inputMode="numeric" min={1} max={20} value={Number.isNaN(Values.MaxActive) ? "" : Values.MaxActive} onChange={(Event) => Set({ MaxActive: Event.target.valueAsNumber })} /></Field>
						<Field Label={T("Days ahead")} Hint={T("How early people can book")} Error={ErrorFor("MaxDaysAhead")}><Input type="number" inputMode="numeric" min={1} max={180} value={Number.isNaN(Values.MaxDaysAhead) ? "" : Values.MaxDaysAhead} onChange={(Event) => Set({ MaxDaysAhead: Event.target.valueAsNumber })} /></Field>
					</div>
					{Props.Existing && <div className="border-t border-line pt-3"><Button Kind="ghost" className="-ml-4 text-danger" onClick={() => { SetIsOpen(false); SetIsRemoving(true); }}>{T("Remove this space")}</Button></div>}
				</div>
			</Dialog>
			{Props.Existing && <ConfirmDialog IsOpen={IsRemoving} OnClose={() => SetIsRemoving(false)} Title={T("Remove this space?")} Description={T("Upcoming bookings are cancelled and the people who made them are told.")} ConfirmLabel={T("Remove")} IsDangerous OnConfirm={async () => { if ((await Run(() => ArchiveFacility(Props.Existing!.Id), { Success: T("Space removed") })).Ok) Router.push("/facilities"); }} />}
		</>
	);
}
