"use client";

import { ChevronDown, Gift, Handshake, Search, Tag, Wrench } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";

import { CreateListingAction, UpdateListingAction } from "@/app/(app)/market/actions";
import { useT } from "@/i18n/client";
import { ListingCategories, ListingConditions, type ListingTypes } from "@/lib/catalog";
import type { ListingInput } from "@/server/services/listings";
import { Button } from "@/ui/button";
import { Cx } from "@/ui/cx";
import { Choices, Field, Input, MoveRadio, Select, Textarea } from "@/ui/form";
import { useAction } from "@/ui/toast";
import { ImagePicker } from "@/ui/upload";

import { CommunityField, HasLimit, type WriterCommunity } from "./community-field";

type Type = keyof typeof ListingTypes;
export type ListingDraft = { Type: Type; Title: string; Description: string; PriceCents: number | null; PriceNote: string; Category: string; Condition: string | null; Area: string; Availability: string; MediaIds: string[] };

export function ListingForm(Props: { Communities: WriterCommunity[]; CommunityId: string; Type: Type; Listing?: ListingDraft & { Id: string } }) {
	const T = useT();
	const Router = useRouter();
	const { Run, IsWorking, Failure, ErrorFor } = useAction();
	const Start = Props.Listing;
	const [CommunityId, SetCommunityId] = useState(Props.CommunityId);
	const [Kind, SetKind] = useState<Type>(Props.Type);
	const [MediaIds, SetMediaIds] = useState(Start?.MediaIds ?? []);
	const [Category, SetCategory] = useState(Start?.Category ?? "");
	const [Condition, SetCondition] = useState(Start?.Condition ?? "good");
	const [IsLeaving, SetIsLeaving] = useState(false);
	const Kinds: { Value: Type; Label: string; Icon: typeof Tag; Hint: string; Example: string; Days: number }[] = [
		{ Value: "sale", Label: T("Sell"), Icon: Tag, Hint: T("Set a price. You arrange payment yourselves."), Example: T("Oak desk with two drawers"), Days: 30 },
		{ Value: "free", Label: T("Give away"), Icon: Gift, Hint: T("No price, just a new home."), Example: T("Box of children's books"), Days: 14 },
		{ Value: "borrow", Label: T("Lend"), Icon: Handshake, Hint: T("Neighbors ask for dates, you decide."), Example: T("Hammer drill with bits"), Days: 180 },
		{ Value: "wanted", Label: T("Look for"), Icon: Search, Hint: T("Tell neighbors what you need."), Example: T("Pram in good condition"), Days: 30 },
		{ Value: "service", Label: T("Offer a service"), Icon: Wrench, Hint: T("Something you do well."), Example: T("Bike repairs at home"), Days: 90 },
	];
	const Chosen = Kinds.find((Option) => Option.Value === Kind)!;
	const Shown = Category || (Kind === "service" ? "services" : Kind === "borrow" ? "tools" : "");
	const HasPrice = ["sale", "wanted", "service"].includes(Kind);
	const Submit = async (Event: FormEvent<HTMLFormElement>) => {
		Event.preventDefault();
		if (IsWorking || IsLeaving) return;
		const Form = new FormData(Event.currentTarget);
		const Text = (Name: string) => String(Form.get(Name) ?? "").trim();
		const Price = Number.parseFloat(Text("Price").replace(/\s/g, "").replace(",", "."));
		const Input = { Type: Kind, Title: Text("Title"), Description: Text("Description"), PriceCents: HasPrice && Number.isFinite(Price) ? Math.round(Price * 100) : null, PriceNote: Text("PriceNote"), Category: Shown, Condition: ["wanted", "service"].includes(Kind) ? null : Condition, Area: Text("Area"), Availability: Text("Availability"), MediaIds } as ListingInput;
		const Outcome = await Run(() => (Start ? UpdateListingAction(Start.Id, Input) : CreateListingAction({ ...Input, CommunityId })), { Success: Start ? T("Changes saved.") : T("Your listing is up."), IsInline: true });
		if (!Outcome.Ok) return;
		SetIsLeaving(true);
		Router.push(`/market/${Outcome.Data.Id}`);
		Router.refresh();
	};
	return (
		<form onSubmit={Submit} noValidate className="max-w-xl space-y-6">
			<div>
				<div role="radiogroup" onKeyDown={MoveRadio} aria-label={T("What would you like to do?")} className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-line bg-line sm:grid-cols-5">
					{Kinds.map((Option) => (
						<button key={Option.Value} type="button" role="radio" tabIndex={Kind === Option.Value ? 0 : -1} aria-checked={Kind === Option.Value} onClick={() => SetKind(Option.Value)} className={Cx("flex min-h-12 items-center gap-2 px-3 py-2 text-left text-sm font-medium transition-colors last:col-span-2 focus-visible:z-10 focus-visible:outline-offset-[-2px] sm:min-h-16 sm:flex-col sm:justify-center sm:gap-1 sm:text-center sm:last:col-span-1", Kind === Option.Value ? "bg-brand-soft text-brand-ink" : "bg-surface text-muted hover:bg-hover hover:text-ink")}>
							<Option.Icon className="size-[18px] shrink-0" aria-hidden />{Option.Label}
						</button>
					))}
				</div>
				<p className="mt-2 text-sm text-muted">{Chosen.Hint}</p>
			</div>
			<ImagePicker Label={Kind === "wanted" ? T("An example photo") : T("Photos")} Value={MediaIds} OnChange={SetMediaIds} Limit={8} Hint={T("The first photo is the cover. Location data is removed.")} />
			<Field Label={T("Title")} Error={ErrorFor("Title")}><Input name="Title" required maxLength={100} defaultValue={Start?.Title} placeholder={Chosen.Example} /></Field>
			{HasPrice && (
				<div className="grid gap-4 sm:grid-cols-2">
					<Field Label={Kind === "wanted" ? T("Most you would pay") : T("Price")} IsOptional={Kind === "sale" ? undefined : T("optional")} Error={ErrorFor("PriceCents")}>
						<span className="relative block"><Input name="Price" inputMode="decimal" autoComplete="off" defaultValue={Start?.PriceCents ? String(Start.PriceCents / 100).replace(".", T.Language === "sk" ? "," : ".") : ""} className="pr-9" aria-label={Kind === "wanted" ? T("Most you would pay") : T("Price")} /><span aria-hidden className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-muted">€</span></span>
					</Field>
					{Kind === "service" && <Field Label={T("Price note")} IsOptional={T("optional")} Error={ErrorFor("PriceNote")}><Input name="PriceNote" maxLength={80} defaultValue={Start?.PriceNote} placeholder={T("per hour, or by agreement")} /></Field>}
				</div>
			)}
			<Field Label={T("Category")} Error={ErrorFor("Category")}>
				<Select value={Shown} onChange={(Event) => SetCategory(Event.target.value)}>
					<option value="" disabled>{T("Choose a category")}</option>
					{Object.entries(ListingCategories).map(([Key, Label]) => <option key={Key} value={Key}>{T(Label)}</option>)}
				</Select>
			</Field>
			<Field Label={T("Description")} IsOptional={T("optional")} Error={ErrorFor("Description")}>
				<Textarea name="Description" maxLength={4000} defaultValue={Start?.Description} placeholder={Kind === "wanted" ? T("What matters to you, and what does not") : Kind === "service" ? T("What you do, and how it works") : T("Size, age, and anything a neighbor should know")} />
			</Field>
			{!["wanted", "service"].includes(Kind) && (
				<div>
					<p className="mb-2 text-sm font-medium">{T("Condition")}</p>
					<Choices Label={T("Condition")} Options={Object.entries(ListingConditions).map(([Value, Label]) => ({ Value, Label: T(Label) }))} Selected={[Condition]} OnChange={(Next) => SetCondition(Next[0]!)} />
				</div>
			)}
			<details open={Boolean(Start?.Area || Start?.Availability || ErrorFor("Area") || ErrorFor("Availability"))} className="group border-y border-line">
				<summary className="flex min-h-12 list-none items-center justify-between font-medium [&::-webkit-details-marker]:hidden">{T("Handover details")}<ChevronDown className="size-4 text-muted transition-transform group-open:rotate-180" aria-hidden /></summary>
				<div className="space-y-4 pb-5">
					<Field Label={T("Pickup area")} Hint={T("A general area, never your exact address.")} Error={ErrorFor("Area")}><Input name="Area" maxLength={80} defaultValue={Start?.Area} placeholder={T("Near the tram stop")} /></Field>
					<Field Label={T("When it suits you")} Error={ErrorFor("Availability")}><Input name="Availability" maxLength={120} defaultValue={Start?.Availability} placeholder={T("Evenings, or Saturday morning")} /></Field>
				</div>
			</details>
			{!Start && <CommunityField Communities={Props.Communities} Value={CommunityId} OnChange={SetCommunityId} />}
			{Failure && <p role="alert" className="text-sm text-danger">{Failure.Error}</p>}
			<div className="flex flex-wrap items-center gap-x-4 gap-y-3">
				<Button type="submit" Kind="primary" Size="lg" disabled={!Start && HasLimit(Props.Communities, CommunityId)} IsLoading={IsWorking || IsLeaving}>{Start ? T("Save changes") : T("Publish listing")}</Button>
				{Start ? <Button Size="lg" Kind="ghost" onClick={() => Router.back()}>{T("Cancel")}</Button> : <p className="text-sm text-muted">{T("Stays up for {n} days. You can renew it.", { n: Chosen.Days })}</p>}
			</div>
		</form>
	);
}
