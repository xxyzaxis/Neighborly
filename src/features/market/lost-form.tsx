"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";

import { CreateLostAction, UpdateLostAction } from "@/app/(app)/lost/actions";
import { useT } from "@/i18n/client";
import type { LostInput } from "@/server/services/lost";
import { Button } from "@/ui/button";
import { Choices, Field, Input, Textarea } from "@/ui/form";
import { useAction } from "@/ui/toast";
import { ImagePicker } from "@/ui/upload";

import { CommunityField, HasLimit, type WriterCommunity } from "./community-field";

export function LostForm(Props: { Communities: WriterCommunity[]; CommunityId: string; Kind: "lost" | "found"; Subject: "pet" | "item"; Start?: { Id: string; Title: string; Description: string; Area: string; SeenAt: string | null; MediaIds: string[] } }) {
	const T = useT();
	const Router = useRouter();
	const { Run, IsWorking, Failure, ErrorFor } = useAction();
	const { Start } = Props;
	const [Kind, SetKind] = useState(Props.Kind);
	const [Subject, SetSubject] = useState(Props.Subject);
	const [MediaIds, SetMediaIds] = useState(Start?.MediaIds ?? []);
	const [CommunityId, SetCommunityId] = useState(Props.CommunityId);
	const [SeenAt, SetSeenAt] = useState("");
	const [IsLeaving, SetIsLeaving] = useState(false);
	useEffect(() => {
		if (!Start?.SeenAt) return;
		const Moment = new Date(Start.SeenAt);
		SetSeenAt(new Date(Moment.getTime() - Moment.getTimezoneOffset() * 60_000).toISOString().slice(0, 16));
	}, [Start?.SeenAt]);
	const IsLost = Kind === "lost";
	const IsPet = Subject === "pet";
	const Submit = async (Event: FormEvent<HTMLFormElement>) => {
		Event.preventDefault();
		if (IsWorking || IsLeaving) return;
		const Form = new FormData(Event.currentTarget);
		const Values: LostInput = { Kind, Subject, Title: String(Form.get("Title")), Description: String(Form.get("Description")), Area: String(Form.get("Area")), SeenAt: SeenAt ? new Date(SeenAt).toISOString() : null, MediaIds };
		const Outcome = await Run(() => (Start ? UpdateLostAction(Start.Id, Values) : CreateLostAction({ ...Values, CommunityId })), { Success: Start ? T("Changes saved.") : T("Posted. Your neighbors will keep an eye out."), IsInline: true });
		if (!Outcome.Ok) return;
		SetIsLeaving(true);
		Router.push(`/lost/${Outcome.Data.Id}`);
		Router.refresh();
	};
	return (
		<form onSubmit={Submit} noValidate className="max-w-xl space-y-6">
			<div className="flex flex-wrap gap-x-8 gap-y-4">
				<div><p className="mb-2 text-sm font-medium">{T("What happened?")}</p><Choices Label={T("What happened?")} Options={[{ Value: "lost", Label: T("I lost it") }, { Value: "found", Label: T("I found it") }]} Selected={[Kind]} OnChange={([Next]) => SetKind(Next!)} /></div>
				<div><p className="mb-2 text-sm font-medium">{T("What is it?")}</p><Choices Label={T("What is it?")} Options={[{ Value: "pet", Label: T("A pet") }, { Value: "item", Label: T("A thing") }]} Selected={[Subject]} OnChange={([Next]) => SetSubject(Next!)} /></div>
			</div>
			<ImagePicker Label={T("Photos")} Value={MediaIds} OnChange={SetMediaIds} Limit={6} Hint={!IsLost && !IsPet ? T("Leave out one detail, so the real owner can prove it is theirs.") : IsPet ? T("A clear photo from the side helps the most.") : undefined} />
			<Field Label={T("Short description")} Error={ErrorFor("Title")}><Input name="Title" maxLength={100} defaultValue={Start?.Title} placeholder={IsPet ? T("Grey tabby cat with white paws") : T("Bunch of keys with a red tag")} /></Field>
			<div className="grid gap-4 sm:grid-cols-2">
				<Field Label={IsLost ? T("Last seen near") : T("Found near")} Error={ErrorFor("Area")}><Input name="Area" maxLength={100} defaultValue={Start?.Area} placeholder={T("Playground behind the school")} /></Field>
				<Field Label={IsLost ? T("Last seen on") : T("Found on")} IsOptional={T("optional")} Error={ErrorFor("SeenAt")}><Input type="datetime-local" value={SeenAt} onChange={(Event) => SetSeenAt(Event.target.value)} /></Field>
			</div>
			<Field Label={T("More details")} IsOptional={T("optional")} Hint={T("Neighbors reach you through messages. Your phone number is not needed.")} Error={ErrorFor("Description")}><Textarea name="Description" maxLength={3000} defaultValue={Start?.Description} placeholder={IsPet && IsLost ? T("Name, collar, how it reacts to strangers") : IsPet ? T("Where it is now, collar, behavior") : T("Color, size, marks")} /></Field>
			{!Start && <CommunityField Communities={Props.Communities} Value={CommunityId} OnChange={SetCommunityId} />}
			{Failure && <p role="alert" className="text-sm text-danger">{Failure.Error}</p>}
			<div className="flex gap-2">
				<Button type="submit" Kind="primary" Size="lg" disabled={!Start && HasLimit(Props.Communities, CommunityId)} IsLoading={IsWorking || IsLeaving}>{Start ? T("Save changes") : T("Post it")}</Button>
				{Start && <Button Size="lg" Kind="ghost" onClick={() => Router.back()}>{T("Cancel")}</Button>}
			</div>
		</form>
	);
}
