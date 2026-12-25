"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { MapView } from "@/features/discover/map-view";
import { useT } from "@/i18n/client";
import { BusinessCategories } from "@/lib/catalog";
import { Button } from "@/ui/button";
import { Field, Input, Select, Textarea } from "@/ui/form";
import { useAction } from "@/ui/toast";

import { FindSimilar, SuggestBusiness, UpdateBusiness } from "./actions";

type Values = { Name: string; Category: string; Description: string; Address: string; ServiceArea: string; Phone: string; Email: string; Website: string; Lat: number | null; Lng: number | null };

export function DetailsForm(Props: { BusinessId?: string; Initial?: Values; Center?: { Lat: number; Lng: number } }) {
	const T = useT();
	const Router = useRouter();
	const { Run, IsWorking, ErrorFor, Failure } = useAction();
	const [Values, SetValues] = useState<Values>(Props.Initial ?? { Name: "", Category: "", Description: "", Address: "", ServiceArea: "", Phone: "", Email: "", Website: "", Lat: null, Lng: null });
	const [Similar, SetSimilar] = useState<{ Slug: string; Name: string }[]>([]);
	const Set = (Changes: Partial<Values>) => SetValues((Before) => ({ ...Before, ...Changes }));
	const Bind = (Name: "Name" | "Address" | "ServiceArea" | "Phone" | "Email" | "Website" | "Description") => ({ value: Values[Name], onChange: (Event: { target: { value: string } }) => Set({ [Name]: Event.target.value }) });
	const Send = async () => {
		const Input = { ...Values, Category: Values.Category as keyof typeof BusinessCategories };
		if (Props.BusinessId) {
			await Run(() => UpdateBusiness(Props.BusinessId!, Input), { Success: T("Saved"), IsInline: true });
			return;
		}
		const { Email: _Email, ...Suggestion } = Input;
		const Outcome = await Run(() => SuggestBusiness(Suggestion), { Success: T("Added to the directory. Thank you."), IsInline: true });
		if (Outcome.Ok) Router.push(`/directory/${Outcome.Data.Slug}`);
	};
	const Optional = T("optional");
	return (
		<form className="space-y-5" noValidate onSubmit={(Event) => { Event.preventDefault(); void Send(); }}>
			<Field Label={T("Name")} Error={ErrorFor("Name")}>
				<Input {...Bind("Name")} required maxLength={80} autoComplete="off" onBlur={async () => { if (!Props.BusinessId) { const Outcome = await FindSimilar(Values.Name); if (Outcome.Ok) SetSimilar(Outcome.Data); } }} />
			</Field>
			{Similar.length > 0 && <p role="status" className="-mt-2 text-sm text-muted">{T("Already listed?")} {Similar.map((Item, Position) => <span key={Item.Slug}>{Position > 0 && ", "}<Link href={`/directory/${Item.Slug}`} className="font-medium text-brand-ink underline underline-offset-2">{Item.Name}</Link></span>)}</p>}
			<Field Label={T("Category")} Error={ErrorFor("Category")}>
				<Select value={Values.Category} onChange={(Event) => Set({ Category: Event.target.value })}>
					<option value="" disabled>{T("Choose a category")}</option>
					{Object.entries(BusinessCategories).map(([Key, Label]) => <option key={Key} value={Key}>{T(Label)}</option>)}
				</Select>
			</Field>
			<Field Label={T("Description")} IsOptional={Optional} Error={ErrorFor("Description")}><Textarea {...Bind("Description")} maxLength={1500} /></Field>
			<Field Label={T("Address")} Hint={T("Only a place customers can visit. Leave it empty for businesses that come to you.")} Error={ErrorFor("Address")}><Input {...Bind("Address")} maxLength={160} autoComplete="off" /></Field>
			{Values.Address.trim() !== "" && (
				<div>
					<p className="mb-1.5 text-sm font-medium">{T("Place on the map")} <span className="font-normal text-muted">({Optional})</span></p>
					<MapView className="h-64" Points={[]} Center={Values.Lat !== null && Values.Lng !== null ? { Lat: Values.Lat, Lng: Values.Lng, Zoom: 15 } : Props.Center} Picked={Values.Lat !== null && Values.Lng !== null ? { Lat: Values.Lat, Lng: Values.Lng } : null} OnPick={(Place) => Set(Place)} />
					{Values.Lat !== null && <Button Kind="ghost" Size="sm" className="mt-1" onClick={() => Set({ Lat: null, Lng: null })}>{T("Remove from the map")}</Button>}
				</div>
			)}
			<Field Label={T("Area it serves")} IsOptional={Optional} Hint={T("For example: Ružinov and Nové Mesto")} Error={ErrorFor("ServiceArea")}><Input {...Bind("ServiceArea")} maxLength={160} autoComplete="off" /></Field>
			<div className="grid gap-5 sm:grid-cols-2">
				<Field Label={T("Phone")} IsOptional={Optional} Error={ErrorFor("Phone")}><Input {...Bind("Phone")} type="tel" maxLength={30} autoComplete="off" /></Field>
				<Field Label={T("Website")} IsOptional={Optional} Error={ErrorFor("Website")}><Input {...Bind("Website")} type="url" inputMode="url" maxLength={300} autoComplete="off" /></Field>
				{Props.BusinessId && <Field Label={T("Public email")} IsOptional={Optional} Error={ErrorFor("Email")}><Input {...Bind("Email")} type="email" maxLength={200} autoComplete="off" /></Field>}
			</div>
			{!Props.BusinessId && <p className="text-sm text-muted">{T("Only add contact details the business publishes itself.")}</p>}
			{Failure && !Failure.Field && <p role="alert" className="text-sm text-danger">{Failure.Error}</p>}
			<Button type="submit" Kind="primary" IsLoading={IsWorking}>{Props.BusinessId ? T("Save") : T("Add business")}</Button>
		</form>
	);
}
