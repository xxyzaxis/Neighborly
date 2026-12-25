"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { PlacePicker } from "@/features/account/place-picker";
import { MapView } from "@/features/discover/map-view";
import { ConflictNotice, useBase } from "@/features/editing/conflict";
import { useT } from "@/i18n/client";
import { BusinessCategories } from "@/lib/catalog";
import type { PlaceOption } from "@/server/services/places";
import { Button } from "@/ui/button";
import { ConfirmDialog } from "@/ui/dialog";
import { Field, Input, Select, Textarea } from "@/ui/form";
import { useAction, useToast } from "@/ui/toast";

import { FindSimilar, SuggestBusiness, UpdateBusiness } from "./actions";

type FarQuestion = { Text: string } | null;
type Values = { Name: string; Category: string; Description: string; Address: string; ServiceArea: string; Phone: string; Email: string; Website: string; Lat: number | null; Lng: number | null };

export function DetailsForm(Props: { BusinessId?: string; Initial?: Values; Live?: Record<string, unknown>; LiveName?: string; Place: (PlaceOption & { Lat: number; Lng: number }) | null; Center?: { Lat: number; Lng: number; Zoom?: number } }) {
	const T = useT();
	const Router = useRouter();
	const ShowToast = useToast();
	const { Run, IsWorking, ErrorFor, Failure } = useAction();
	const [Values, SetValues] = useState<Values>(Props.Initial ?? { Name: "", Category: "", Description: "", Address: "", ServiceArea: "", Phone: "", Email: "", Website: "", Lat: null, Lng: null });
	const [Place, SetPlace] = useState<PlaceOption | null>(Props.Place);
	const [Similar, SetSimilar] = useState<{ Slug: string; Name: string }[]>([]);
	const Set = (Changes: Partial<Values>) => SetValues((Before) => ({ ...Before, ...Changes }));
	const Bind = (Name: "Name" | "Address" | "ServiceArea" | "Phone" | "Email" | "Website" | "Description") => ({ value: Values[Name], onChange: (Event: { target: { value: string } }) => Set({ [Name]: Event.target.value }) });
	const [Far, SetFar] = useState<FarQuestion>(null);
	const Saved = useBase(Props.Live ?? {});
	const Send = async (IsFarConfirmed = false) => {
		const Input = { ...Values, Category: Values.Category as keyof typeof BusinessCategories, PlaceId: Place?.Id ?? null, IsFarConfirmed };
		const Ask = (Outcome: { Ok: boolean; Field?: string; Error?: string }) => { if (!Outcome.Ok && Outcome.Field === "Location") SetFar({ Text: Outcome.Error! }); };
		if (Props.BusinessId) {
			const Outcome = await Run(() => UpdateBusiness(Props.BusinessId!, Input, Saved.Base), { IsInline: true });
			Ask(Outcome);
			Saved.Check(Outcome, Outcome.Ok ? Outcome.Data.Saved : undefined);
			if (Outcome.Ok) ShowToast(Outcome.Data.IsWaiting ? T("Saved. The new name or category appears after we check it.") : T("Saved"));
			return;
		}
		const { Email: _Email, ...Suggestion } = Input;
		const Outcome = await Run(() => SuggestBusiness(Suggestion), { Success: T("Added to the directory. Thank you."), IsInline: true });
		Ask(Outcome);
		if (Outcome.Ok) Router.push(`/directory/${Outcome.Data.Slug}`);
	};
	const Optional = T("optional");
	return (
		<form className="space-y-5" noValidate onSubmit={(Event) => { Event.preventDefault(); void Send(); }}>
			<Field Label={T("Name")} Hint={Props.LiveName ? T("A new name or category appears after our team checks it. Until then neighbors see {name}.", { name: Props.LiveName }) : undefined} Error={ErrorFor("Name")}>
				<Input {...Bind("Name")} required maxLength={80} autoComplete="off" onBlur={async () => { if (!Props.BusinessId && Values.Name.trim().length > 2) { const Outcome = await FindSimilar(Values.Name); if (Outcome.Ok) SetSimilar(Outcome.Data); } }} />
			</Field>
			{Similar.length > 0 && <p role="status" className="-mt-2 text-sm text-muted">{T("Already listed?")} {Similar.map((Item, Position) => <span key={Item.Slug}>{Position > 0 && ", "}<Link href={`/directory/${Item.Slug}`} className="font-medium text-brand-ink underline underline-offset-2">{Item.Name}</Link></span>)}</p>}
			<Field Label={T("Category")} Error={ErrorFor("Category")}>
				<Select value={Values.Category} onChange={(Event) => Set({ Category: Event.target.value })}>
					<option value="" disabled>{T("Choose a category")}</option>
					{Object.entries(BusinessCategories).map(([Key, Label]) => <option key={Key} value={Key}>{T(Label)}</option>)}
				</Select>
			</Field>
			<Field Label={T("Description")} IsOptional={Optional} Error={ErrorFor("Description")}><Textarea {...Bind("Description")} maxLength={1500} /></Field>
			<Field Label={T("Address")} Hint={T("Enter an address, the area it serves, or both. An address is a place customers can visit.")} Error={ErrorFor("Address")}><Input {...Bind("Address")} maxLength={160} autoComplete="off" /></Field>
			<div>
				<PlacePicker Label={T("Town or neighborhood")} Hint={T("The business appears in the directory for people around this place. The pin does not change that.")} Value={Place} OnChange={SetPlace} />
				{ErrorFor("PlaceId") && <p role="alert" className="mt-1.5 text-sm text-danger">{ErrorFor("PlaceId")}</p>}
			</div>
			{Values.Address.trim() !== "" && (
				<div>
					<p className="mb-1.5 text-sm font-medium">{T("Place on the map")} <span className="font-normal text-muted">({Optional})</span></p>
					<MapView key={Props.Place?.Id === Place?.Id ? "start" : Place?.Id} className="h-64" Points={[]} Center={Props.Initial?.Lat != null && Props.Initial.Lng !== null ? { Lat: Props.Initial.Lat, Lng: Props.Initial.Lng, Zoom: 15 } : Values.Lat !== null && Values.Lng !== null ? { Lat: Values.Lat, Lng: Values.Lng, Zoom: 15 } : Props.Center} Picked={Values.Lat !== null && Values.Lng !== null ? { Lat: Values.Lat, Lng: Values.Lng } : null} OnPick={(Place) => Set(Place)} />
					<p className="mt-1.5 text-sm text-muted">{Values.Lat === null ? T("Move the map to the right street and tap the spot. Without it, neighbors still find the business in the list.") : T("Tap another spot to move the pin.")}</p>
					{Values.Lat !== null && <Button Kind="ghost" Size="sm" className="mt-1" onClick={() => Set({ Lat: null, Lng: null })}>{T("Remove from the map")}</Button>}
				</div>
			)}
			<Field Label={T("Area it serves")} IsOptional={Values.Address.trim() ? Optional : T("needed without an address")} Hint={T("For example: Ružinov and Nové Mesto")} Error={ErrorFor("ServiceArea")}><Input {...Bind("ServiceArea")} maxLength={160} autoComplete="off" /></Field>
			<div className="grid gap-5 sm:grid-cols-2">
				<Field Label={T("Phone")} IsOptional={Optional} Error={ErrorFor("Phone")}><Input {...Bind("Phone")} type="tel" maxLength={30} autoComplete="off" /></Field>
				<Field Label={T("Website")} IsOptional={Optional} Error={ErrorFor("Website")}><Input {...Bind("Website")} type="url" inputMode="url" maxLength={300} autoComplete="off" /></Field>
				{Props.BusinessId && <Field Label={T("Public email")} IsOptional={Optional} Error={ErrorFor("Email")}><Input {...Bind("Email")} type="email" maxLength={200} autoComplete="off" /></Field>}
			</div>
			{!Props.BusinessId && <p className="text-sm text-muted">{T("Only add contact details the business publishes itself.")}</p>}
			<ConflictNotice Current={Saved.Conflict} Mine={{ ...Values, PlaceId: Place?.Id ?? null }} OnKeep={Saved.Keep} Labels={{ Name: T("Name"), Category: { Label: T("Category"), Show: (Value) => T(BusinessCategories[Value as keyof typeof BusinessCategories] ?? "Other services") }, Description: T("Description"), Address: T("Address"), PlaceId: { Label: T("Town or neighborhood") }, Lat: { Label: T("Place on the map") }, ServiceArea: T("Area it serves"), Phone: T("Phone"), Website: T("Website"), Email: T("Public email") }} />
			{Failure && !Saved.Conflict && (!Failure.Field || (Failure.Field === "Location" && !Far)) && <p role="alert" className="text-sm text-danger">{Failure.Error}</p>}
			<Button type="submit" Kind="primary" IsLoading={IsWorking}>{Props.BusinessId ? T("Save") : T("Add business")}</Button>
			<ConfirmDialog IsOpen={Far !== null} OnClose={() => SetFar(null)} Title={T("Is the pin in the right place?")} Description={Far?.Text ?? ""} CancelLabel={T("Move the pin")} ConfirmLabel={T("Yes, it is there")} OnConfirm={() => Send(true)} />
		</form>
	);
}
