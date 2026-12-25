"use client";

import { HandHeart, HandHelping } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";

import { CreateHelpAction, UpdateHelpAction } from "@/app/(app)/help/actions";
import { useT } from "@/i18n/client";
import { HelpCategories } from "@/lib/catalog";
import type { HelpInput } from "@/server/services/help";
import { Button } from "@/ui/button";
import { Cx } from "@/ui/cx";
import { Choices, Field, Input, MoveRadio, Textarea } from "@/ui/form";
import { useAction } from "@/ui/toast";

import { CommunityField, HasLimit, type WriterCommunity } from "./community-field";
import { HelpIcons } from "./icons";

export function HelpForm(Props: { Communities: WriterCommunity[]; CommunityId: string; Direction: "request" | "offer"; Start?: { Id: string; Title: string; Description: string; Category: string; Reward: string; Timing: string; Area: string } }) {
	const T = useT();
	const Router = useRouter();
	const { Run, IsWorking, Failure, ErrorFor } = useAction();
	const { Start } = Props;
	const [Direction, SetDirection] = useState(Props.Direction);
	const [Category, SetCategory] = useState<string[]>(Start ? [Start.Category] : []);
	const [CommunityId, SetCommunityId] = useState(Props.CommunityId);
	const [IsLeaving, SetIsLeaving] = useState(false);
	const IsOffer = Direction === "offer";
	const Submit = async (Event: FormEvent<HTMLFormElement>) => {
		Event.preventDefault();
		if (IsWorking || IsLeaving) return;
		const Form = new FormData(Event.currentTarget);
		const Text = (Name: string) => String(Form.get(Name) ?? "");
		const Values = { Direction, Title: Text("Title"), Description: Text("Description"), Category: Category[0], Reward: Text("Reward"), Timing: Text("Timing"), Area: Text("Area") } as HelpInput;
		const Outcome = await Run(() => (Start ? UpdateHelpAction(Start.Id, Values) : CreateHelpAction({ ...Values, CommunityId })), { Success: Start ? T("Changes saved.") : IsOffer ? T("Thank you. Neighbors can see your offer.") : T("Your neighbors can see it now."), IsInline: true });
		if (!Outcome.Ok) return;
		SetIsLeaving(true);
		Router.push(`/help/${Outcome.Data.Id}`);
		Router.refresh();
	};
	return (
		<form onSubmit={Submit} noValidate className="max-w-xl space-y-6">
			{!Start && (
				<div role="radiogroup" onKeyDown={MoveRadio} aria-label={T("Ask or offer")} className="grid grid-cols-2 gap-3">
					{([{ Value: "request", Icon: HandHelping, Label: T("I need help"), Hint: T("Asking is fine. Most people like to help.") }, { Value: "offer", Icon: HandHeart, Label: T("I can help"), Hint: T("Tell neighbors what you are happy to do.") }] as const).map((Option) => (
						<button key={Option.Value} type="button" role="radio" tabIndex={Direction === Option.Value ? 0 : -1} aria-checked={Direction === Option.Value} onClick={() => SetDirection(Option.Value)} className={Cx("rounded-lg border px-4 py-3.5 text-left transition-colors", Direction === Option.Value ? "border-brand bg-brand-soft" : "border-line bg-surface hover:bg-hover")}>
							<Option.Icon className={Cx("mb-1.5 size-5", Direction === Option.Value ? "text-brand-ink" : "text-muted")} aria-hidden />
							<span className="block font-medium">{Option.Label}</span>
							<span className="mt-0.5 block text-sm text-muted">{Option.Hint}</span>
						</button>
					))}
				</div>
			)}
			<Field Label={IsOffer ? T("What can you help with?") : T("What do you need help with?")} Error={ErrorFor("Title")}><Input name="Title" maxLength={100} defaultValue={Start?.Title} placeholder={IsOffer ? T("Math homework for grades 5 to 9") : T("Carrying a wardrobe to the second floor")} /></Field>
			<Field Label={T("What kind of help?")} Error={ErrorFor("Category") && T("Choose a category.")}>
				<Choices Label={T("What kind of help?")} Selected={Category} OnChange={SetCategory} Options={Object.entries(HelpCategories).map(([Value, Label]) => {
					const Icon = HelpIcons[Value as keyof typeof HelpCategories];
					return { Value, Label: T(Label), Icon: <Icon aria-hidden /> };
				})} />
			</Field>
			<Field Label={T("A few more words")} IsOptional={T("optional")} Error={ErrorFor("Description")}><Textarea name="Description" maxLength={3000} defaultValue={Start?.Description} placeholder={IsOffer ? T("How you can help and who it suits") : T("How long it might take, how many people, anything to bring")} /></Field>
			<div className="grid gap-4 sm:grid-cols-2">
				<Field Label={T("When")} IsOptional={T("optional")} Error={ErrorFor("Timing")}><Input name="Timing" maxLength={80} defaultValue={Start?.Timing} placeholder={T("Saturday morning, or any evening")} /></Field>
				<Field Label={T("Roughly where")} IsOptional={T("optional")} Hint={T("Share the exact address later, in messages.")} Error={ErrorFor("Area")}><Input name="Area" maxLength={80} defaultValue={Start?.Area} placeholder={T("Near the school")} /></Field>
			</div>
			{!IsOffer && <Field Label={T("A small thank-you")} IsOptional={T("optional")} Hint={T("Coffee, cake, a jar of jam. Nobody expects it.")} Error={ErrorFor("Reward")}><Input name="Reward" maxLength={80} defaultValue={Start?.Reward} /></Field>}
			{!Start && <CommunityField Communities={Props.Communities} Value={CommunityId} OnChange={SetCommunityId} />}
			{Failure && Failure.Field !== "Category" && <p role="alert" className="text-sm text-danger">{Failure.Error}</p>}
			<div className="flex gap-2">
				<Button type="submit" Kind="primary" Size="lg" disabled={!Start && HasLimit(Props.Communities, CommunityId)} IsLoading={IsWorking || IsLeaving}>{Start ? T("Save changes") : IsOffer ? T("Offer help") : T("Ask neighbors")}</Button>
				{Start && <Button Size="lg" Kind="ghost" onClick={() => Router.back()}>{T("Cancel")}</Button>}
			</div>
		</form>
	);
}
