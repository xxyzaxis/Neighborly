"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { DocumentPicker } from "@/features/feed/documents";
import { useT } from "@/i18n/client";
import { FromWall } from "@/lib/zoned";
import { Button } from "@/ui/button";
import { ConfirmDialog } from "@/ui/dialog";
import { Checkbox, Field, Input, Select, Textarea } from "@/ui/form";
import { useAction, useToast } from "@/ui/toast";
import { ImagePicker } from "@/ui/upload";

import { AnnounceToMany } from "./actions";

export function AnnounceManyForm(Props: { Back: string; CurrentId: string; Communities: { Id: string; Name: string; Members: number }[]; IsEverywhere: boolean }) {
	const T = useT();
	const Router = useRouter();
	const ShowToast = useToast();
	const { Run, IsWorking, ErrorFor, Failure } = useAction();
	const [Chosen, SetChosen] = useState<string[]>(Props.IsEverywhere ? Props.Communities.map((Item) => Item.Id) : [Props.CurrentId]);
	const [Title, SetTitle] = useState("");
	const [Body, SetBody] = useState("");
	const [MediaIds, SetMediaIds] = useState<string[]>([]);
	const [Documents, SetDocuments] = useState<{ Id: string; Name: string; Bytes: number }[]>([]);
	const [Priority, SetPriority] = useState<"normal" | "important" | "urgent">("normal");
	const [From, SetFrom] = useState("");
	const [Until, SetUntil] = useState("");
	const [AboutOn, SetAboutOn] = useState("");
	const [IsAsked, SetIsAsked] = useState(false);
	const ToMoment = (Value: string) => (Value ? FromWall(Value.slice(0, 10), Value.slice(11, 16), "Europe/Bratislava") : null);
	const People = Props.Communities.filter((Item) => Chosen.includes(Item.Id)).reduce((Sum, Item) => Sum + Item.Members, 0);
	const Send = async () => {
		const Outcome = await Run(() => AnnounceToMany({ CommunityIds: Chosen, Title, Body, Priority, MediaIds, DocumentIds: Documents.map((Item) => Item.Id), PublishAt: ToMoment(From), ExpiresAt: ToMoment(Until), AboutOn: AboutOn || null }), { IsInline: true });
		if (!Outcome.Ok) return;
		ShowToast(From ? T("The announcement is scheduled.") : T.Count(Outcome.Data.Total, "Published in {n} community.", "Published in {n} communities."));
		Router.push(From ? `${Props.Back}?view=scheduled` : Props.Back);
	};
	return (
		<form noValidate className="max-w-[640px] space-y-5" onSubmit={(Event) => {
			Event.preventDefault();
			if (Priority === "urgent") SetIsAsked(true);
			else void Send();
		}}>
			<ConfirmDialog IsOpen={IsAsked} OnClose={() => SetIsAsked(false)} Title={T("Send this urgent alert?")} Description={From ? T.Count(People, "It will go to {n} person at the time you set, also if they turned notifications off.", "It will go to {n} people at the time you set, also to those who turned notifications off.") : T.Count(People, "This goes to {n} person now, also if they turned notifications off.", "This goes to {n} people now, also to those who turned notifications off.")} ConfirmLabel={From ? T("Schedule") : T("Send now")} IsDangerous OnConfirm={Send} />
			<fieldset>
				<legend className="text-sm font-medium">{T("Where to publish")}</legend>
				<div className="mt-1.5 max-h-72 divide-y divide-line overflow-y-auto rounded-lg border border-line bg-surface">
					<Checkbox className="px-4" Label={<span className="font-medium">{T("All of them")}</span>} checked={Chosen.length === Props.Communities.length} onChange={(Event) => SetChosen(Event.target.checked ? Props.Communities.map((Item) => Item.Id) : [])} />
					{Props.Communities.map((Item) => <Checkbox key={Item.Id} className="px-4" Label={<>{Item.Name} <span className="text-sm text-muted">{T.Count(Item.Members, "{n} member", "{n} members")}</span></>} checked={Chosen.includes(Item.Id)} onChange={(Event) => SetChosen(Event.target.checked ? [...Chosen, Item.Id] : Chosen.filter((Id) => Id !== Item.Id))} />)}
				</div>
				<p className="mt-1.5 text-sm text-muted">{T.Count(People, "Reaches up to {n} person", "Reaches up to {n} people")}</p>
				<p className="mt-1.5 text-sm text-muted">{T("It goes to every entrance. To write to one entrance only, publish an announcement in that building.")}</p>
				{ErrorFor("CommunityIds") && <p role="alert" className="text-sm text-danger">{ErrorFor("CommunityIds")}</p>}
			</fieldset>
			<Field Label={T("Title")} Hint={T("Say what happens and when, such as: Water off on Tuesday, 8 to 12.")} Error={ErrorFor("Title")}><Input value={Title} maxLength={120} onChange={(Event) => SetTitle(Event.target.value)} /></Field>
			<Field Label={T("Text")} Error={ErrorFor("Body")}><Textarea value={Body} maxLength={5000} className="min-h-36" onChange={(Event) => SetBody(Event.target.value)} /></Field>
			<ImagePicker Label={T("Photos")} Value={MediaIds} OnChange={SetMediaIds} Limit={8} />
			<DocumentPicker Value={Documents} OnChange={SetDocuments} Limit={5} />
			<Field Label={T("Priority")} Hint={Priority === "urgent" ? T("Urgent announcements notify everyone, even people who muted the community. Keep them for safety.") : undefined}><Select value={Priority} onChange={(Event) => SetPriority(Event.target.value as "normal")}><option value="normal">{T("Normal")}</option><option value="important">{T("Important")}</option><option value="urgent">{T("Urgent")}</option></Select></Field>
			<div className="grid gap-4 sm:grid-cols-2">
				<Field Label={T("The day it is about")} IsOptional={T("optional")} Hint={T("It shows in the calendar on that day.")} Error={ErrorFor("AboutOn")} className="sm:col-span-2"><Input type="date" value={AboutOn} onChange={(Event) => SetAboutOn(Event.target.value)} /></Field>
				<Field Label={T("Publish at")} IsOptional={T("optional")} Hint={T("Leave empty to publish now.")} Error={ErrorFor("PublishAt")}><Input type="datetime-local" value={From} onChange={(Event) => SetFrom(Event.target.value)} /></Field>
				<Field Label={T("Ends at")} IsOptional={T("optional")} Hint={T("Then it moves to past notices.")} Error={ErrorFor("ExpiresAt")}><Input type="datetime-local" value={Until} onChange={(Event) => SetUntil(Event.target.value)} /></Field>
			</div>
			<p className="text-sm text-muted">{T("Times are in Bratislava time.")}</p>
			{Failure && !Failure.Field && <p role="alert" className="text-sm text-danger">{Failure.Error}</p>}
			<div className="flex justify-end border-t border-line pt-5"><Button type="submit" Kind="primary" IsLoading={IsWorking} disabled={Chosen.length === 0}>{From ? T("Schedule") : T("Publish")}</Button></div>
		</form>
	);
}
