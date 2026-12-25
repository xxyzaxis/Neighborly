"use client";

import { ArrowRight, ChartBar, CircleHelp, Eye, ImagePlus, Megaphone, MessageSquareText, Plus, Sparkles, Star, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";

import { useT } from "@/i18n/client";
import { PostCategories, type PostCategory } from "@/lib/catalog";
import { Button, IconButton } from "@/ui/button";
import { Dialog } from "@/ui/dialog";
import { Badge, Notice } from "@/ui/display";
import { Checkbox, Choices, Field, Input, Select, Switch } from "@/ui/form";
import { useAction, useToast } from "@/ui/toast";
import { ImagePicker, useUpload } from "@/ui/upload";

import { Draft as DraftText, FindSimilarContent, PublishPost, SavePostEdit } from "./actions";
import { MentionField } from "./mention-field";
import { PostCard } from "./post-card";
import { SuggestCategory } from "./text";
import type { Person, PostView } from "./types";

export type ComposeKind = "post" | "question" | "recommendation" | "poll" | "announcement";
export type ComposeCommunity = { Id: string; Name: string; Slug: string; Kind: string; IsStaff: boolean; IsScheduling: boolean };
export type SharedContent = { Title: string; Body: string; Files: number };
type Form = {
	Kind: ComposeKind;
	CommunityId: string;
	Title: string;
	Body: string;
	Category: PostCategory;
	Area: string;
	MediaIds: string[];
	CommentsEnabled: boolean;
	Priority: "normal" | "important" | "urgent";
	ExpiresAt: string;
	PublishAt: string;
	Options: string[];
	Multiple: boolean;
	VerifiedOnly: boolean;
	Days: string;
};

const ToLocal = (Value: Date) => new Date(Value.getTime() - Value.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
const ToIso = (Value: string) => (Value ? new Date(Value).toISOString() : null);

export function Composer(Props: { Viewer: Person; Communities: ComposeCommunity[]; Kind: ComposeKind; CommunityId: string; Editing: PostView | null; HasAssist: boolean; Shared?: SharedContent }) {
	const T = useT();
	const Router = useRouter();
	const ShowToast = useToast();
	const { Run, IsWorking, Failure, ErrorFor } = useAction();
	const Helper = useAction();
	const { Editing } = Props;
	const Blank: Form = {
		Kind: Props.Kind,
		CommunityId: Props.CommunityId,
		Title: Editing?.Title ?? Props.Shared?.Title ?? "",
		Body: Editing?.Body ?? Props.Shared?.Body ?? "",
		Category: Editing?.Category ?? (Props.Kind === "announcement" ? "announcement" : "general"),
		Area: Editing?.Area ?? "",
		MediaIds: Editing?.Media.map((Item) => Item.Id) ?? [],
		CommentsEnabled: Editing?.CommentsEnabled ?? true,
		Priority: Editing?.Priority ?? "normal",
		ExpiresAt: Editing?.ExpiresAt ? ToLocal(Editing.ExpiresAt) : "",
		PublishAt: Editing?.IsScheduled ? ToLocal(Editing.PublishAt) : "",
		Options: ["", ""],
		Multiple: false,
		VerifiedOnly: false,
		Days: "7",
	};
	const [Form, SetForm] = useState(Blank);
	const [IsRestored, SetIsRestored] = useState(false);
	const [IsReady, SetIsReady] = useState(false);
	const [IsPreviewing, SetIsPreviewing] = useState(false);
	const [IsSuggestionHidden, SetIsSuggestionHidden] = useState(false);
	const [Similar, SetSimilar] = useState<{ Id: string; Title: string; Comments: number; Href: string }[]>([]);
	const [Notes, SetNotes] = useState("");
	const [IsDrafting, SetIsDrafting] = useState(false);
	const [Waiting, SetWaiting] = useState(Props.Shared?.Files ?? 0);
	const SharedPhotos = useRef<HTMLInputElement>(null);
	const { Upload, Pending } = useUpload();
	const IsDone = useRef(false);
	const Key = `draft:${Props.Viewer.Id}:${Editing?.Id ?? "new"}`;
	const Set = <Name extends keyof Form>(Name: Name, Value: Form[Name]) => SetForm((Current) => ({ ...Current, [Name]: Value }));
	const HasContent = Boolean(Form.Title.trim() || Form.Body.trim() || Form.MediaIds.length > 0 || Form.Options.some((Option) => Option.trim()));
	useEffect(() => {
		if (Props.Shared) return;
		try {
			const Stored = JSON.parse(localStorage.getItem(Key) ?? "null") as (Form & { SavedAt: number }) | null;
			if (Stored && Date.now() - Stored.SavedAt < 14 * 86_400_000) {
				const { SavedAt: _Unused, ...Rest } = Stored;
				const Community = Props.Communities.find((Item) => Item.Id === Rest.CommunityId) ?? Props.Communities.find((Item) => Item.Id === Props.CommunityId)!;
				SetForm({ ...Blank, ...Rest, Kind: Editing ? Blank.Kind : Props.Kind === "post" && (Rest.Kind !== "announcement" || Community.IsStaff) ? Rest.Kind : Props.Kind, CommunityId: Editing ? Blank.CommunityId : Community.Id });
				SetIsRestored(true);
			}
		} catch {
			localStorage.removeItem(Key);
		}
		SetIsReady(true);
	}, [Key]);
	useEffect(() => {
		if (!IsReady || IsDone.current) return;
		const Timer = setTimeout(() => {
			if (IsDone.current) return;
			if (HasContent && JSON.stringify(Form) !== JSON.stringify(Blank)) localStorage.setItem(Key, JSON.stringify({ ...Form, SavedAt: Date.now() }));
			else localStorage.removeItem(Key);
		}, 400);
		return () => clearTimeout(Timer);
	}, [Form, IsReady]);
	const Subject = `${Form.Title} ${Form.Body}`.trim();
	useEffect(() => {
		if (Form.Kind !== "question" || Editing || Subject.length < 12) return SetSimilar([]);
		const Timer = setTimeout(async () => {
			const Outcome = await FindSimilarContent({ CommunityId: Form.CommunityId, Kind: "question", Text: Form.Title || Form.Body.slice(0, 300) }).catch(() => null);
			SetSimilar(Outcome?.Ok ? Outcome.Data : []);
		}, 700);
		return () => clearTimeout(Timer);
	}, [Form.Kind, Form.CommunityId, Form.Title, Form.Title ? "" : Form.Body]);
	const Community = Props.Communities.find((Item) => Item.Id === Form.CommunityId)!;
	const IsOfficial = Form.Kind === "announcement";
	const Suggested = Form.Kind === "post" && !IsSuggestionHidden && !Editing ? SuggestCategory(Subject) : null;
	const Suggestion = Suggested && !(Suggested.Kind === "category" && Suggested.Category === Form.Category) ? Suggested : null;
	const Discard = () => {
		localStorage.removeItem(Key);
		SetForm(Blank);
		SetIsRestored(false);
	};
	const Submit = async () => {
		const Shared = { Title: Form.Title, Body: Form.Body, Area: Form.Area, MediaIds: Form.MediaIds, CommentsEnabled: Form.CommentsEnabled, Priority: Form.Priority, ExpiresAt: IsOfficial ? ToIso(Form.ExpiresAt) : null, PublishAt: IsOfficial ? ToIso(Form.PublishAt) : null };
		const Outcome = Editing
			? await Run(() => SavePostEdit(Editing.Id, { ...Shared, Category: Form.Category }), { IsInline: true })
			: await Run(() => PublishPost({ ...Shared, Kind: Form.Kind, CommunityId: Form.CommunityId, Category: Form.Category === "safety" || Form.Category === "news" ? Form.Category : "general", Poll: Form.Kind === "poll" ? { Options: Form.Options, Multiple: Form.Multiple, VerifiedOnly: Form.VerifiedOnly, ClosesAt: new Date(Date.now() + Number(Form.Days) * 86_400_000).toISOString() } : null }), { IsInline: true });
		if (!Outcome.Ok) {
			SetIsPreviewing(false);
			requestAnimationFrame(() => document.querySelector<HTMLElement>("[aria-invalid=true], [data-problem]")?.focus());
			return;
		}
		IsDone.current = true;
		localStorage.removeItem(Key);
		ShowToast(Editing ? T("Changes saved") : "IsScheduled" in Outcome.Data && Outcome.Data.IsScheduled ? T("Scheduled. Members are told when it goes out.") : T("Posted to {name}", { name: Community.Name }));
		Router.push(`/p/${Outcome.Data.Id}`);
	};
	const Kinds: { Value: ComposeKind; Label: string; Icon: ReactNode }[] = [
		{ Value: "post", Label: T("Post"), Icon: <MessageSquareText /> },
		{ Value: "question", Label: T("Question"), Icon: <CircleHelp /> },
		{ Value: "recommendation", Label: T("Recommendation"), Icon: <Star /> },
		{ Value: "poll", Label: T("Poll"), Icon: <ChartBar /> },
		...(Community.IsStaff ? [{ Value: "announcement" as const, Label: T("Announcement"), Icon: <Megaphone /> }] : []),
	];
	const Texts = {
		post: { Title: T("Title"), Hint: "", Body: T("What would you like to share?") },
		question: { Title: T("Your question"), Hint: T("For example: Who can fix a dripping tap this week?"), Body: T("Anything that helps people answer") },
		recommendation: { Title: T("What do you recommend?"), Hint: T("For example: Bike repair on the corner of the park"), Body: T("What was good about it, and who is it for?") },
		poll: { Title: T("What do you want to ask?"), Hint: T("For example: Which Saturday suits you for the cleanup?"), Body: T("Background, if people need it") },
		announcement: { Title: T("Headline"), Hint: T("Say what and when. For example: No hot water on Tuesday, 8:00 to 12:00"), Body: T("What happens, what people should do, and who to contact") },
	}[Form.Kind];
	const PreviewPost: PostView = {
		Id: "preview", Community: { Id: Community.Id, Name: Community.Name, Slug: Community.Slug, Kind: Community.Kind, IsPublic: false }, Author: Props.Viewer, Category: Form.Kind === "post" || IsOfficial ? Form.Category : Form.Kind,
		Title: Form.Title.trim(), Body: Form.Body.trim(), Language: T.Language, Area: Form.Area.trim(), CommentsEnabled: Form.CommentsEnabled, IsOfficial, Priority: Form.Priority, PublishAt: new Date(ToIso(Form.PublishAt) ?? Date.now()), IsScheduled: Boolean(IsOfficial && Form.PublishAt), ExpiresAt: null, IsExpired: false, EditedAt: null, IsPinned: false, IsLocked: false,
		CommentCount: 0, Reactions: [], MyReaction: null, IsSaved: false, IsFollowing: true, FollowsAuthor: false, IsAcknowledged: false, Media: Form.MediaIds.map((Id) => ({ Id, Alt: "", Width: 4, Height: 3 })), Mentions: [],
		Attachment: Form.Kind === "poll" ? { Kind: "poll", Id: "preview", Poll: { Id: "preview", Question: Form.Title, IsMultiple: Form.Multiple, IsVerifiedOnly: Form.VerifiedOnly, ClosesAt: new Date(Date.now() + Number(Form.Days) * 86_400_000), IsClosed: false, Voters: 0, MyOptionIds: [], Options: Form.Options.filter((Option) => Option.trim()).map((Label, Position) => ({ Id: String(Position), Label, Votes: null })) } } : null,
		Shared: null, IsMine: true, CanEdit: false, CanModerate: false, CanShare: false, CanTranslate: false, Reasons: [],
	};
	const SubmitLabel = Editing ? T("Save changes") : IsOfficial && Form.PublishAt ? T("Schedule") : IsOfficial ? T("Publish announcement") : T("Publish");
	const FreeKinds: PostCategory[] = ["general", "news", "safety", "question", "recommendation"];
	return (
		<form className="space-y-5" onSubmit={(Event) => { Event.preventDefault(); void Submit(); }}>
			{IsRestored && <Notice Tone="sky" Action={<Button Size="sm" Kind="ghost" onClick={Discard}>{T("Discard draft")}</Button>}>{T("We brought back your unfinished draft.")}</Notice>}
			{Waiting > 0 && (
				<Notice Tone="brand" Icon={<ImagePlus />} Title={T.Count(Waiting, "{n} photo is waiting to be added.", "{n} photos are waiting to be added.")}>
					<p>{T("Nothing is published until you press Publish.")}</p>
					<Button className="mt-2.5" Icon={<ImagePlus />} IsLoading={Pending > 0} onClick={() => SharedPhotos.current?.click()}>{T("Add shared photos")}</Button>
					<input ref={SharedPhotos} type="file" accept="image/*" multiple hidden onChange={async (Event) => {
						const Files = [...(Event.target.files ?? [])].slice(0, 8 - Form.MediaIds.length);
						Event.target.value = "";
						const Added = await Upload(Files);
						if (Added.length === 0) return;
						SetForm((Current) => ({ ...Current, MediaIds: [...Current.MediaIds, ...Added].slice(0, 8) }));
						SetWaiting(0);
					}} />
				</Notice>
			)}
			{!Editing && <Choices Label={T("What are you writing?")} Options={Kinds} Selected={[Form.Kind]} OnChange={([Next]) => SetForm((Current) => ({ ...Current, Kind: Next!, Category: Next === "announcement" ? "announcement" : Current.Category === "announcement" ? "general" : Current.Category }))} />}
			{!Editing && (
				<Field Label={T("Who sees it")} Hint={IsOfficial ? T("Every member of {name} gets a notification.", { name: Community.Name }) : T("Only members of this community can read it.")} Error={ErrorFor("CommunityId")}>
					<Select value={Form.CommunityId} onChange={(Event) => {
						const Next = Props.Communities.find((Item) => Item.Id === Event.target.value)!;
						SetForm((Current) => ({ ...Current, CommunityId: Next.Id, Kind: Current.Kind === "announcement" && !Next.IsStaff ? "post" : Current.Kind, Category: Current.Kind === "announcement" && !Next.IsStaff ? "general" : Current.Category, PublishAt: Next.IsScheduling ? Current.PublishAt : "" }));
					}}>
						{Props.Communities.map((Item) => <option key={Item.Id} value={Item.Id}>{Item.Name}</option>)}
					</Select>
				</Field>
			)}
			{IsOfficial && Props.HasAssist && !Editing && (
				<div>
					<Button Size="sm" Icon={<Sparkles />} onClick={() => SetIsDrafting(true)}>{T("Draft it from my notes")}</Button>
					<Dialog IsOpen={IsDrafting} OnClose={() => SetIsDrafting(false)} Title={T("Draft from notes")} Description={T("Write the facts in any order. AI turns them into a draft that you check and edit before anything is published. Your notes are sent to Anthropic for this.")} Footer={<Button Kind="primary" IsLoading={Helper.IsWorking} disabled={Notes.trim().length < 10} onClick={async () => {
						const Outcome = await Helper.Run(() => DraftText({ CommunityId: Form.CommunityId, Notes }), { IsInline: true });
						if (!Outcome.Ok) return;
						SetForm((Current) => ({ ...Current, Title: Outcome.Data.Title.slice(0, 140), Body: Outcome.Data.Body }));
						SetIsDrafting(false);
						ShowToast(T("Draft ready. Check every fact before you publish."));
					}}>{T("Write a draft")}</Button>}>
						<Field Label={T("Your notes")} Error={Helper.Failure?.Error}><textarea value={Notes} onChange={(Event) => SetNotes(Event.target.value)} maxLength={3000} rows={6} className="w-full rounded-md border border-line-strong/55 bg-surface px-3 py-2.5" /></Field>
					</Dialog>
				</div>
			)}
			<Field Label={Texts.Title} Hint={Texts.Hint || undefined} IsOptional={Form.Kind === "post" ? T("optional") : undefined} Error={ErrorFor("Title")}>
				<Input value={Form.Title} maxLength={140} onChange={(Event) => Set("Title", Event.target.value)} autoComplete="off" />
			</Field>
			{Similar.length > 0 && (
				<Notice Tone="sky" Title={T("Your neighbors may have answered this already")}>
					<ul className="mt-1.5 space-y-0.5">
						{Similar.map((Item) => <li key={Item.Id}><Link href={Item.Href} target="_blank" className="inline-flex min-h-8 items-center gap-2 font-medium text-ink hover:underline"><span>{Item.Title}</span><span className="font-normal text-muted">{T.Count(Item.Comments, "{n} answer", "{n} answers")}</span></Link></li>)}
					</ul>
				</Notice>
			)}
			{Form.Kind === "poll" && !Editing && (
				<fieldset>
					<legend className="mb-1.5 text-sm font-medium">{T("Answers")}</legend>
					<div className="space-y-2">
						{Form.Options.map((Option, Position) => (
							<div key={Position} className="flex gap-1">
								<Input aria-label={T("Answer {n}", { n: Position + 1 })} placeholder={T("Answer {n}", { n: Position + 1 })} value={Option} maxLength={100} onChange={(Event) => Set("Options", Form.Options.map((Item, Index) => (Index === Position ? Event.target.value : Item)))} />
								{Form.Options.length > 2 && <IconButton Label={T("Remove answer {n}", { n: Position + 1 })} className="size-10" onClick={() => Set("Options", Form.Options.filter((_Unused, Index) => Index !== Position))}><X /></IconButton>}
							</div>
						))}
					</div>
					{ErrorFor("Poll") && <p role="alert" className="mt-1.5 text-sm text-danger">{ErrorFor("Poll")}</p>}
					{Form.Options.length < 10 && <Button Size="sm" Kind="ghost" Icon={<Plus />} className="mt-2 -ml-2" onClick={() => Set("Options", [...Form.Options, ""])}>{T("Add an answer")}</Button>}
					<div className="mt-3 grid gap-x-6 gap-y-3 sm:grid-cols-[200px_1fr]">
						<Field Label={T("Open for")} Error={ErrorFor("ClosesAt")}>
							<Select value={Form.Days} onChange={(Event) => Set("Days", Event.target.value)}>{["1", "3", "7", "14", "30"].map((Days) => <option key={Days} value={Days}>{T.Count(Number(Days), "{n} day", "{n} days")}</option>)}</Select>
						</Field>
						<div className="sm:pt-6">
							<Checkbox Label={T("People can choose more than one answer")} checked={Form.Multiple} onChange={(Event) => Set("Multiple", Event.target.checked)} />
							<Checkbox Label={T("Only verified residents can vote")} checked={Form.VerifiedOnly} onChange={(Event) => Set("VerifiedOnly", Event.target.checked)} />
						</div>
					</div>
					<p className="mt-2 text-sm text-muted">{T("Each person has one ballot. Results show after voting. This is an informal poll, not a legal vote of owners.")}</p>
				</fieldset>
			)}
			<Field Label={Form.Kind === "post" ? T("Text") : T("Details")} IsOptional={Form.Kind === "post" || IsOfficial ? undefined : T("optional")} Hint={T("Type @ to mention a neighbor")} Error={ErrorFor("Body")}>
				<MentionField CommunityId={Form.CommunityId} Value={Form.Body} OnChange={(Next) => Set("Body", Next)} maxLength={8000} placeholder={Texts.Body} className="min-h-36" />
			</Field>
			{Suggestion && (
				<div className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg bg-sunken px-4 py-2.5 text-sm">
					{Suggestion.Kind === "elsewhere" ? (
						<>
							<span className="min-w-0 flex-1">{Suggestion.Category === "marketplace" ? T("Selling or giving something away? A listing shows the price and photos, and people can reply in private.") : Suggestion.Category === "event" ? T("Inviting people? An event collects replies and reminds everyone.") : Suggestion.Category === "help" ? T("Need a hand? A help request lets neighbors offer in private.") : T("Lost or found something? A lost and found notice stays visible until it is solved.")}</span>
							<Link href={Suggestion.Href} className="inline-flex min-h-9 items-center gap-1 font-semibold text-brand-ink hover:underline">{T("Use that instead")}<ArrowRight className="size-4" aria-hidden /></Link>
						</>
					) : Suggestion.Category === "question" || Suggestion.Category === "recommendation" ? (
						<>
							<span className="min-w-0 flex-1">{Suggestion.Category === "question" ? T("This reads like a question. Questions get more answers when they are marked as one.") : T("This reads like a recommendation. Marking it makes it easier to find later.")}</span>
							<button type="button" onClick={() => Set("Kind", Suggestion.Category as "question")} className="min-h-9 font-semibold text-brand-ink hover:underline">{Suggestion.Category === "question" ? T("Make it a question") : T("Make it a recommendation")}</button>
						</>
					) : (
						<>
							<span className="min-w-0 flex-1">{T("Suggested category: {name}", { name: T(PostCategories[Suggestion.Category]) })}</span>
							<button type="button" onClick={() => Set("Category", Suggestion.Category)} className="min-h-9 font-semibold text-brand-ink hover:underline">{T("Use it")}</button>
						</>
					)}
					<IconButton Label={T("Dismiss")} className="-mr-2" onClick={() => SetIsSuggestionHidden(true)}><X /></IconButton>
				</div>
			)}
			<ImagePicker Label={T("Photos")} Value={Form.MediaIds} OnChange={(Next) => Set("MediaIds", Next)} Limit={8} />
			{IsOfficial && (
				<fieldset className="space-y-4 border-t border-line pt-5">
					<legend className="sr-only">{T("Announcement settings")}</legend>
					<div>
						<p className="mb-1.5 text-sm font-medium">{T("Priority")}</p>
						<Choices Label={T("Priority")} Options={[{ Value: "normal", Label: T("Normal") }, { Value: "important", Label: T("Important") }, { Value: "urgent", Label: T("Urgent") }]} Selected={[Form.Priority]} OnChange={([Next]) => Set("Priority", Next!)} />
						<p className="mt-1.5 text-sm text-muted">{Form.Priority === "urgent" ? T("Shown first and sent to everyone at once, even to people who turned notifications off. Keep it for danger and outages.") : Form.Priority === "important" ? T("Stays at the top until each person confirms reading it, for up to 14 days.") : T("Shown in the feed and in Announcements.")}</p>
					</div>
					<Checkbox Label={T("This is about safety")} checked={Form.Category === "safety"} onChange={(Event) => Set("Category", Event.target.checked ? "safety" : "announcement")} />
					<div className="grid gap-4 sm:grid-cols-2">
						{(!Editing || Editing.IsScheduled) && (
							<Field Label={T("Publish")} IsOptional={T("optional")} Hint={Community.IsScheduling ? T("Leave empty to publish now.") : T("Scheduling is part of Community Pro. Publishing now is always free.")} Error={ErrorFor("PublishAt")}>
								<Input type="datetime-local" disabled={!Community.IsScheduling} min={ToLocal(new Date())} value={Form.PublishAt} onChange={(Event) => Set("PublishAt", Event.target.value)} />
							</Field>
						)}
						<Field Label={T("Relevant until")} IsOptional={T("optional")} Hint={T("After that it leaves the home page.")} Error={ErrorFor("ExpiresAt")}>
							<Input type="datetime-local" min={ToLocal(new Date())} value={Form.ExpiresAt} onChange={(Event) => Set("ExpiresAt", Event.target.value)} />
						</Field>
					</div>
				</fieldset>
			)}
			<div className="space-y-4 border-t border-line pt-5">
				{!IsOfficial && (
					<div className="grid gap-4 sm:grid-cols-2">
						{(Form.Kind === "post" || (Editing && FreeKinds.includes(Editing.Category))) && !(Editing?.Attachment) && (
							<Field Label={T("Category")}>
								<Select value={Form.Category} onChange={(Event) => Set("Category", Event.target.value as PostCategory)}>{(Editing ? FreeKinds : FreeKinds.slice(0, 3)).map((Name) => <option key={Name} value={Name}>{T(PostCategories[Name])}</option>)}</Select>
							</Field>
						)}
						<Field Label={T("Approximate place")} IsOptional={T("optional")} Hint={T("A street or a landmark. Never a flat number.")} Error={ErrorFor("Area")}>
							<Input value={Form.Area} maxLength={80} onChange={(Event) => Set("Area", Event.target.value)} />
						</Field>
					</div>
				)}
				<Switch Label={T("Allow comments")} Hint={Form.CommentsEnabled ? undefined : T("People can still react and save.")} Checked={Form.CommentsEnabled} OnChange={(Next) => Set("CommentsEnabled", Next)} />
			</div>
			{Failure && !["Title", "Body", "Poll", "ClosesAt", "PublishAt", "ExpiresAt", "Area", "CommunityId"].includes(Failure.Field ?? "") && <Notice Tone="danger"><p role="alert" data-problem tabIndex={-1}>{Failure.Error}</p></Notice>}
			<div className="sticky bottom-[calc(3.5rem+env(safe-area-inset-bottom))] z-10 -mx-4 flex items-center gap-2 border-t border-line bg-canvas px-4 py-3 sm:mx-0 sm:px-0 lg:bottom-0">
				<Button type="submit" Kind="primary" IsLoading={IsWorking} disabled={!HasContent}>{SubmitLabel}</Button>
				<Button Icon={<Eye />} disabled={!HasContent} onClick={() => SetIsPreviewing(true)}>{T("Preview")}</Button>
				{!Editing && !Props.Shared && HasContent && <span className="ml-auto text-sm text-muted max-sm:sr-only">{T("Draft kept on this device")}</span>}
			</div>
			<Dialog IsOpen={IsPreviewing} OnClose={() => SetIsPreviewing(false)} Size="lg" Title={T("Preview")} Footer={<><Button onClick={() => SetIsPreviewing(false)}>{T("Keep editing")}</Button><Button Kind="primary" IsLoading={IsWorking} onClick={Submit}>{SubmitLabel}</Button></>}>
				{IsOfficial && Form.Priority !== "normal" && <Badge Tone={Form.Priority === "urgent" ? "danger" : "amber"} className="mb-3">{Form.Priority === "urgent" ? T("Urgent") : T("Important")}</Badge>}
				<PostCard Post={PreviewPost} Communities={[]} IsPreview />
			</Dialog>
		</form>
	);
}
