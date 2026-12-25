"use client";

import { Eye } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { DocumentPicker } from "@/features/feed/documents";
import { PostCard } from "@/features/feed/post-card";
import type { Person } from "@/features/feed/types";
import { useT } from "@/i18n/client";
import { FromWall } from "@/lib/zoned";
import { Button } from "@/ui/button";
import { ConfirmDialog, Dialog } from "@/ui/dialog";
import { Badge } from "@/ui/display";
import { Checkbox, Choices, Field, Input, Switch, Textarea } from "@/ui/form";
import { useAction, useToast } from "@/ui/toast";
import { ImagePicker } from "@/ui/upload";

import { AnnounceToMany } from "./actions";

export function AnnounceManyForm(Props: { Viewer: Person; Back: string; CurrentId: string; Communities: { Id: string; Name: string; Members: number }[]; IsEverywhere: boolean }) {
	const T = useT();
	const Router = useRouter();
	const ShowToast = useToast();
	const { Run, IsWorking, ErrorFor, Failure } = useAction();
	const [Chosen, SetChosen] = useState<string[]>(Props.IsEverywhere ? Props.Communities.map((Item) => Item.Id) : [Props.CurrentId]);
	const [Title, SetTitle] = useState("");
	const [Body, SetBody] = useState("");
	const [MediaIds, SetMediaIds] = useState<string[]>([]);
	const [Documents, SetDocuments] = useState<{ Id: string; Name: string; Bytes: number }[]>([]);
	const [IsSafety, SetIsSafety] = useState(false);
	const [HasComments, SetHasComments] = useState(true);
	const [IsPreviewing, SetIsPreviewing] = useState(false);
	const [Priority, SetPriority] = useState<"normal" | "important" | "urgent">("normal");
	const [From, SetFrom] = useState("");
	const [Until, SetUntil] = useState("");
	const [AboutOn, SetAboutOn] = useState("");
	const [IsAsked, SetIsAsked] = useState(false);
	const ToMoment = (Value: string) => (Value ? FromWall(Value.slice(0, 10), Value.slice(11, 16), "Europe/Bratislava") : null);
	const Shown = Props.Communities.find((Item) => Chosen.includes(Item.Id)) ?? Props.Communities[0]!;
	const People = Props.Communities.filter((Item) => Chosen.includes(Item.Id)).reduce((Sum, Item) => Sum + Item.Members, 0);
	const Send = async () => {
		const Outcome = await Run(() => AnnounceToMany({ CommunityIds: Chosen, Title, Body, Priority, Category: IsSafety ? "safety" : "announcement", CommentsEnabled: HasComments, MediaIds, DocumentIds: Documents.map((Item) => Item.Id), PublishAt: ToMoment(From), ExpiresAt: ToMoment(Until), AboutOn: AboutOn || null }), { IsInline: true });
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
			<Field Label={T("Headline")} Hint={T("Say what and when. For example: No hot water on Tuesday, 8:00 to 12:00")} Error={ErrorFor("Title")}><Input value={Title} maxLength={140} onChange={(Event) => SetTitle(Event.target.value)} /></Field>
			<Field Label={T("Details")} Error={ErrorFor("Body")}><Textarea value={Body} maxLength={8000} placeholder={T("What happens, what people should do, and who to contact")} className="min-h-36" onChange={(Event) => SetBody(Event.target.value)} /></Field>
			<ImagePicker Label={T("Photos")} Value={MediaIds} OnChange={SetMediaIds} Limit={8} />
			<DocumentPicker Value={Documents} OnChange={SetDocuments} Limit={5} />
			<div>
				<p className="mb-1.5 text-sm font-medium">{T("Priority")}</p>
				<Choices Label={T("Priority")} Options={[{ Value: "normal", Label: T("Normal") }, { Value: "important", Label: T("Important") }, { Value: "urgent", Label: T("Urgent") }]} Selected={[Priority]} OnChange={([Next]) => SetPriority(Next as "normal")} />
				<p className="mt-1.5 text-sm text-muted">{Priority === "urgent" ? T("Shown first and sent to everyone at once, even to people who turned notifications off. Keep it for danger and outages.") : Priority === "important" ? T("Stays at the top until each person confirms reading it, for up to 14 days. With a day it is about, or an end date, it then stays as one line until that day.") : T("Shown in the feed and in Announcements.")}</p>
			</div>
			<Checkbox Label={T("This is about safety")} checked={IsSafety} onChange={(Event) => SetIsSafety(Event.target.checked)} />
			<div className="grid gap-4 sm:grid-cols-2">
				<Field Label={T("The day it is about")} IsOptional={T("optional")} Hint={T("It shows in the calendar on that day.")} Error={ErrorFor("AboutOn")} className="sm:col-span-2"><Input type="date" value={AboutOn} onChange={(Event) => SetAboutOn(Event.target.value)} /></Field>
				<Field Label={T("Publish at")} IsOptional={T("optional")} Hint={T("Leave empty to publish now.")} Error={ErrorFor("PublishAt")}><Input type="datetime-local" value={From} onChange={(Event) => SetFrom(Event.target.value)} /></Field>
				<Field Label={T("Ends at")} IsOptional={T("optional")} Hint={T("Then it moves to past notices.")} Error={ErrorFor("ExpiresAt")}><Input type="datetime-local" value={Until} onChange={(Event) => SetUntil(Event.target.value)} /></Field>
			</div>
			<p className="text-sm text-muted">{T("Times are in Bratislava time.")}</p>
			<Switch Label={T("Allow comments")} Hint={HasComments ? undefined : T("People can still react and save.")} Checked={HasComments} OnChange={SetHasComments} />
			{Failure && !Failure.Field && <p role="alert" className="text-sm text-danger">{Failure.Error}</p>}
			<div className="flex justify-end gap-2 border-t border-line pt-5"><Button Icon={<Eye />} disabled={!Title.trim() && !Body.trim()} onClick={() => SetIsPreviewing(true)}>{T("Preview")}</Button><Button type="submit" Kind="primary" IsLoading={IsWorking} disabled={Chosen.length === 0}>{From ? T("Schedule") : T("Publish announcement")}</Button></div>
			<Dialog IsOpen={IsPreviewing} OnClose={() => SetIsPreviewing(false)} Size="lg" Title={T("Preview")} Footer={<Button onClick={() => SetIsPreviewing(false)}>{T("Keep editing")}</Button>}>
				{Priority !== "normal" && <Badge Tone={Priority === "urgent" ? "danger" : "amber"} className="mb-3">{Priority === "urgent" ? T("Urgent") : T("Important")}</Badge>}
				<PostCard Communities={[]} IsPreview Post={{
					Id: "preview", Community: { Id: Shown.Id, Name: Shown.Name, Slug: "", Kind: "building", IsPublic: false }, Author: Props.Viewer, Category: IsSafety ? "safety" : "announcement", Title: Title.trim(), Body: Body.trim(), Language: T.Language, Area: "", CommentsEnabled: HasComments, IsOfficial: true, IsClaimingOfficial: false, Priority, PublishAt: ToMoment(From) ?? new Date(), IsScheduled: Boolean(From), ExpiresAt: null, AboutOn: AboutOn || null, Entrance: "", IsExpired: false, EditedAt: null, IsPinned: false, IsLocked: false,
					CommentCount: 0, Reactions: [], MyReaction: null, IsSaved: false, IsFollowing: true, FollowsAuthor: false, IsAcknowledged: false, Media: MediaIds.map((Id) => ({ Id, Alt: "", Width: 4, Height: 3 })), Documents, Mentions: [], Attachment: null, Shared: null, IsMine: true, CanEdit: false, CanModerate: false, CanShare: false, CanTranslate: false, Reasons: [],
				}} />
			</Dialog>
		</form>
	);
}
