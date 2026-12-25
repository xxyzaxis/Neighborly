"use client";

import { ArrowRight, ChartBar, CircleHelp, Eye, ImagePlus, Megaphone, MessageSquareText, Plus, Sparkles, Star, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";

import { ConflictNotice } from "@/features/editing/conflict";
import { LimitNotice } from "@/features/market/community-field";
import { useT } from "@/i18n/client";
import { PostCategories, type PostCategory } from "@/lib/catalog";
import { ClaimsOfficial } from "@/lib/official";
import { FromWall, ToWall } from "@/lib/zoned";
import { Button, IconButton } from "@/ui/button";
import { ConfirmDialog, Dialog } from "@/ui/dialog";
import { Badge, Notice } from "@/ui/display";
import { Checkbox, Choices, Field, Input, Select, Switch } from "@/ui/form";
import { InCommunity } from "@/ui/shell/place";
import { useAction, useToast } from "@/ui/toast";
import { ImagePicker, useUpload } from "@/ui/upload";

import { CountPeople, Draft as DraftText, FindSimilarContent, PublishPost, SavePostEdit } from "./actions";
import { DocumentPicker } from "./documents";
import { MentionField } from "./mention-field";
import { PostCard } from "./post-card";
import { LangOf, SuggestCategory } from "./text";
import type { Person, PostView } from "./types";

export type ComposeKind = "post" | "question" | "recommendation" | "poll" | "announcement";
export type ComposeCommunity = { Id: string; Name: string; Slug: string; Kind: string; IsStaff: boolean; IsScheduling: boolean; Entrances: { Name: string; People: number }[]; WithoutEntrance: number; Limit?: "restricted" | "unverified" | null };
export type SharedContent = { Title: string; Body: string; Files: number };
type Form = {
	Kind: ComposeKind;
	CommunityId: string;
	Title: string;
	Body: string;
	Category: PostCategory;
	Area: string;
	MediaIds: string[];
	Documents: { Id: string; Name: string; Bytes: number }[];
	AboutOn: string;
	Entrance: string;
	Change: "" | "small" | "important";
	CommentsEnabled: boolean;
	Priority: "normal" | "important" | "urgent";
	ExpiresAt: string;
	PublishAt: string;
	Options: string[];
	Multiple: boolean;
	VerifiedOnly: boolean;
	Days: string;
};

const ToLocal = (Value: Date) => Object.values(ToWall(Value, "Europe/Bratislava")).join("T");
const ToIso = (Value: string) => (Value ? FromWall(Value.slice(0, 10), Value.slice(11, 16), "Europe/Bratislava").toISOString() : null);

export function Composer(Props: { Viewer: Person; Communities: ComposeCommunity[]; Kind: ComposeKind; CommunityId: string; Editing: PostView | null; HasAssist: boolean; Shared?: SharedContent; IsCommunityAsked?: boolean; ManyHref?: string | null; Copies?: number }) {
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
		Documents: Editing?.Documents ?? [],
		AboutOn: Editing?.AboutOn ?? "",
		Entrance: Editing?.Entrance ?? "",
		Change: Editing?.Priority === "urgent" ? "important" : "",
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
	const [Version, SetVersion] = useState(Editing?.EditVersion);
	const [Conflict, SetConflict] = useState<{ Version?: string; Current: Record<string, unknown> } | null>(null);
	const [IsOut, SetIsOut] = useState(Editing ? !Editing.IsScheduled : false);
	const [IsEverywhere, SetIsEverywhere] = useState(false);
	const [IsReady, SetIsReady] = useState(false);
	const [IsPreviewing, SetIsPreviewing] = useState(false);
	const [IsSuggestionHidden, SetIsSuggestionHidden] = useState(false);
	const [Similar, SetSimilar] = useState<{ Id: string; Title: string; Comments: number; Href: string }[]>([]);
	const [Notes, SetNotes] = useState("");
	const [IsDrafting, SetIsDrafting] = useState(false);
	const [Waiting, SetWaiting] = useState(Props.Shared?.Files ?? 0);
	const [Asked, SetAsked] = useState<number | null>(null);
	const [HasBlanks, SetHasBlanks] = useState(false);
	const [IsChangeMissing, SetIsChangeMissing] = useState(false);
	const SharedPhotos = useRef<HTMLInputElement>(null);
	const { Upload, Pending } = useUpload();
	const IsDone = useRef(false);
	const Key = `draft:${Props.Viewer.Id}:${Editing?.Id ?? "new"}`;
	const Set = <Name extends keyof Form>(Name: Name, Value: Form[Name]) => SetForm((Current) => ({ ...Current, [Name]: Value }));
	const HasContent = Boolean(Form.Title.trim() || Form.Body.trim() || Form.MediaIds.length > 0 || Form.Documents.length > 0 || Form.Options.some((Option) => Option.trim()));
	useEffect(() => {
		if (Props.Shared) return;
		try {
			const Stored = JSON.parse(localStorage.getItem(Key) ?? "null") as (Form & { SavedAt: number; Version?: string }) | null;
			if (Stored && Date.now() - Stored.SavedAt < 14 * 86_400_000) {
				const { SavedAt: _Unused, Version: Started, ...Rest } = Stored;
				if (Editing && Started) SetVersion(Started);
				const Community = (Props.IsCommunityAsked ? null : Props.Communities.find((Item) => Item.Id === Rest.CommunityId)) ?? Props.Communities.find((Item) => Item.Id === Props.CommunityId)!;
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
			if (HasContent && JSON.stringify(Form) !== JSON.stringify(Blank)) localStorage.setItem(Key, JSON.stringify({ ...Form, Version, SavedAt: Date.now() }));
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
	const IsCorrecting = IsOfficial && Boolean(Editing) && IsOut;
	const IsLimited = Boolean(Community.Limit) && !Editing;
	const MoveTo = (Id: string) => {
		const Next = Props.Communities.find((Item) => Item.Id === Id);
		if (Next) SetForm((Current) => ({ ...Current, CommunityId: Next.Id, Kind: Current.Kind === "announcement" && !Next.IsStaff ? "post" : Current.Kind, Category: Current.Kind === "announcement" && !Next.IsStaff ? "general" : Current.Category, PublishAt: Next.IsScheduling ? Current.PublishAt : "", Entrance: "", Documents: Next.IsStaff ? Current.Documents : [] }));
	};
	const Suggested = Form.Kind === "post" && !IsSuggestionHidden && !Editing ? SuggestCategory(Subject) : null;
	const Suggestion = Suggested && !(Suggested.Kind === "category" && Suggested.Category === Form.Category) ? Suggested : null;
	const Discard = () => {
		localStorage.removeItem(Key);
		SetForm(Blank);
		SetVersion(Editing?.EditVersion);
		SetConflict(null);
		SetIsRestored(false);
	};
	const Blanks = (Props.Shared?.Body ?? "").split("\n").filter((Line) => Line.trimEnd().endsWith("…"));
	const Submit = async (IsSure = false) => {
		if (!IsSure && Blanks.some((Line) => Form.Body.split("\n").some((Written) => Written.trimEnd() === Line.trimEnd()))) {
			SetIsPreviewing(false);
			SetHasBlanks(true);
			return;
		}
		if (IsCorrecting && !Form.Change) {
			SetIsPreviewing(false);
			SetIsChangeMissing(true);
			requestAnimationFrame(() => document.querySelector<HTMLElement>("[name=change]")?.focus());
			return;
		}
		if (!IsOfficial || Form.Priority !== "urgent" || (IsCorrecting && Form.Change !== "important")) return Publish();
		const Counted = await Run(() => CountPeople(Form.CommunityId, Form.Entrance), { IsInline: true });
		if (!Counted.Ok) return;
		SetIsPreviewing(false);
		SetAsked(Counted.Data);
	};
	const Publish = async () => {
		const Shared = { Title: Form.Title, Body: Form.Body, Area: Form.Area, MediaIds: Form.MediaIds, DocumentIds: Form.Documents.map((Item) => Item.Id), CommentsEnabled: Form.CommentsEnabled, Priority: Form.Priority, ExpiresAt: IsOfficial ? ToIso(Form.ExpiresAt) : null, PublishAt: IsOfficial ? ToIso(Form.PublishAt) : null, AboutOn: (IsOfficial && Form.AboutOn) || null, Entrance: IsOfficial ? Form.Entrance : "" };
		const Outcome = Editing
			? await Run(() => SavePostEdit(Editing.Id, { ...Shared, Category: Form.Category, Change: Form.Change || "small", Version, IsEverywhere }), { IsInline: true })
			: await Run(() => PublishPost({ ...Shared, Kind: Form.Kind, CommunityId: Form.CommunityId, Category: Form.Category === "safety" || Form.Category === "news" ? Form.Category : "general", Poll: Form.Kind === "poll" ? { Options: Form.Options, Multiple: Form.Multiple, VerifiedOnly: Form.VerifiedOnly, ClosesAt: new Date(Date.now() + Number(Form.Days) * 86_400_000).toISOString() } : null }), { IsInline: true });
		SetConflict(!Outcome.Ok && Outcome.Code === "changed" ? (Outcome.Details ?? null) : null);
		if (!Outcome.Ok) {
			SetIsPreviewing(false);
			requestAnimationFrame(() => document.querySelector<HTMLElement>("[aria-invalid=true], [data-problem]")?.focus());
			return;
		}
		IsDone.current = true;
		if (!Props.Shared) localStorage.removeItem(Key);
		ShowToast(Editing ? (IsCorrecting && Form.Change === "important" ? T("Saved. Everyone is told about the change.") : T("Changes saved")) : "IsScheduled" in Outcome.Data && Outcome.Data.IsScheduled ? T("Scheduled. Members are told when it goes out.") : T("Posted to {name}", { name: Community.Name }));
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
		Title: Form.Title.trim(), Body: Form.Body.trim(), Language: T.Language, Area: Form.Area.trim(), CommentsEnabled: Form.CommentsEnabled, IsOfficial, IsClaimingOfficial: !IsOfficial && !Community.IsStaff && ClaimsOfficial(Form.Title, Form.Body), Priority: Form.Priority, PublishAt: new Date(ToIso(Form.PublishAt) ?? Date.now()), IsScheduled: Boolean(IsOfficial && Form.PublishAt), ExpiresAt: null, AboutOn: Form.AboutOn || null, Entrance: Form.Entrance, IsExpired: false, EditedAt: null, IsPinned: false, IsLocked: false,
		CommentCount: 0, Reactions: [], MyReaction: null, IsSaved: false, IsFollowing: true, FollowsAuthor: false, IsAcknowledged: false, Media: Form.MediaIds.map((Id) => ({ Id, Alt: "", Width: 4, Height: 3 })), Documents: Form.Documents, Mentions: [],
		Attachment: Form.Kind === "poll" ? { Kind: "poll", Id: "preview", Poll: { Id: "preview", Question: Form.Title, IsMultiple: Form.Multiple, IsVerifiedOnly: Form.VerifiedOnly, ClosesAt: new Date(Date.now() + Number(Form.Days) * 86_400_000), IsClosed: false, Voters: 0, MyOptionIds: [], Options: Form.Options.filter((Option) => Option.trim()).map((Label, Position) => ({ Id: String(Position), Label, Votes: null })) } } : null,
		Shared: null, IsMine: true, CanEdit: false, CanModerate: false, CanShare: false, CanTranslate: false, Reasons: [],
	};
	const SubmitLabel = Editing ? T("Save changes") : IsOfficial && Form.PublishAt ? T("Schedule") : IsOfficial ? T("Publish announcement") : T("Publish");
	const FreeKinds: PostCategory[] = ["general", "news", "safety", "question", "recommendation"];
	return (
		<form className="space-y-5" onSubmit={(Event) => { Event.preventDefault(); void Submit(); }}>
			<InCommunity Id={Form.CommunityId} OnChoose={Editing ? undefined : MoveTo} />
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
				<Field Label={T("Who sees it")} Hint={IsOfficial ? (Form.Entrance ? T("Only people in entrance {name} get it, and the people who run the community see it.", { name: Form.Entrance }) : T("Every member of {name} gets a notification.", { name: Community.Name })) : T("Only members of this community can read it.")} Error={ErrorFor("CommunityId")}>
					<Select value={Form.CommunityId} onChange={(Event) => MoveTo(Event.target.value)}>
						{Props.Communities.map((Item) => <option key={Item.Id} value={Item.Id}>{Item.Limit ? T("{name} (you cannot post here now)", { name: Item.Name }) : Item.Name}</option>)}
					</Select>
				</Field>
			)}
			{IsOfficial && !Editing && Props.ManyHref && <p className="text-sm">{T("Is it for more than one building?")} <Link href={Props.ManyHref} className="font-medium text-brand-ink underline underline-offset-2">{T("Write to all my buildings at once")}</Link></p>}
			{IsOfficial && Community.Entrances.length > 0 && (
				<Field Label={T("For which entrance")} Hint={[IsCorrecting && Form.Entrance !== Editing?.Entrance ? T("People in the new entrance are told, and those who no longer belong to it lose the notice.") : "", Form.Entrance && Community.WithoutEntrance > 0 ? T.Count(Community.WithoutEntrance, "{n} member has no entrance noted and does not get it. Fill it in under Members.", "{n} members have no entrance noted and do not get it. Fill it in under Members.") : ""].filter(Boolean).join(" ") || undefined} Error={ErrorFor("Entrance")}>
					<Select value={Form.Entrance} onChange={(Event) => { const Next = Event.target.value; SetForm((Current) => ({ ...Current, Entrance: Next, ...(IsCorrecting && Next !== Editing?.Entrance ? { Change: "important" as const } : {}) })); SetIsChangeMissing(false); }}><option value="">{T("The whole building")}</option>{Community.Entrances.map((Item) => <option key={Item.Name} value={Item.Name}>{T("Entrance {name}", { name: Item.Name })} ({T.Count(Item.People, "{n} person", "{n} people")})</option>)}</Select>
				</Field>
			)}
			{IsOfficial && !IsCorrecting && Community.Entrances.length === 0 && Community.Kind === "building" && <p className="text-sm text-muted">{T("To write to one entrance only, first fill in entrances in the member list.")} <Link href={`/c/${Community.Slug}/manage/members`} className="font-medium text-brand-ink underline underline-offset-2">{T("Members")}</Link></p>}
			{IsLimited && (
				<LimitNotice Community={Community} />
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
						{Similar.map((Item) => <li key={Item.Id}><Link href={Item.Href} target="_blank" className="inline-flex min-h-8 items-center gap-2 font-medium text-ink hover:underline"><span lang={LangOf(Item.Title, T.Language)}>{Item.Title}</span><span className="font-normal text-muted">{T.Count(Item.Comments, "{n} answer", "{n} answers")}</span></Link></li>)}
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
			{Community.IsStaff && <DocumentPicker Value={Form.Documents} OnChange={(Next) => Set("Documents", Next)} Limit={5} />}
			{IsOfficial && (
				<fieldset className="space-y-4 border-t border-line pt-5">
					<legend className="sr-only">{T("Announcement settings")}</legend>
					<div>
						<p className="mb-1.5 text-sm font-medium">{T("Priority")}</p>
						<Choices Label={T("Priority")} Options={[{ Value: "normal", Label: T("Normal") }, { Value: "important", Label: T("Important") }, { Value: "urgent", Label: T("Urgent") }]} Selected={[Form.Priority]} OnChange={([Next]) => Set("Priority", Next!)} />
						<p className="mt-1.5 text-sm text-muted">{Form.Priority === "urgent" ? T("Shown first and sent to everyone at once, even to people who turned notifications off. Keep it for danger and outages.") : Form.Priority === "important" ? T("Stays at the top until each person confirms reading it, for up to 14 days. With a day it is about, or an end date, it then stays as one line until that day.") : T("Shown in the feed and in Announcements.")}</p>
					</div>
					<Checkbox Label={T("This is about safety")} checked={Form.Category === "safety"} onChange={(Event) => Set("Category", Event.target.checked ? "safety" : "announcement")} />
					<div className="grid gap-4 sm:grid-cols-2">
						<Field Label={T("The day it is about")} IsOptional={T("optional")} Hint={T("For example the day of the water shutdown. It shows in the calendar on that day.")} Error={ErrorFor("AboutOn")}>
							<Input type="date" value={Form.AboutOn} onChange={(Event) => Set("AboutOn", Event.target.value)} />
						</Field>
						{(!Editing || !IsOut) && (
							<Field Label={T("Publish")} IsOptional={T("optional")} Hint={Community.IsScheduling ? T("Leave empty to publish now.") : T("Scheduling is part of Community Pro. Publishing now is always free.")} Error={ErrorFor("PublishAt")}>
								<Input type="datetime-local" disabled={!Community.IsScheduling} min={ToLocal(new Date())} value={Form.PublishAt} onChange={(Event) => Set("PublishAt", Event.target.value)} />
							</Field>
						)}
						<Field Label={T("Relevant until")} IsOptional={T("optional")} Hint={T("After that it leaves the home page.")} Error={ErrorFor("ExpiresAt")}>
							<Input type="datetime-local" min={ToLocal(new Date())} value={Form.ExpiresAt} onChange={(Event) => Set("ExpiresAt", Event.target.value)} />
						</Field>
					</div>
					<p className="text-sm text-muted">{T("Times are in Bratislava time.")}</p>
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
			{IsCorrecting && (
				<fieldset className="border-t border-line pt-5">
					<legend className="sr-only">{T("What kind of change is it?")}</legend>
					<p className="mb-1 font-medium" aria-hidden>{T("What kind of change is it?")}</p>
					{[{ Value: "small" as const, Label: T("Small correction"), Hint: T("A typo or a clearer sentence. Nobody is notified, and confirmations stay.") }, { Value: "important" as const, Label: T("Important change"), Hint: T("A different time, place, or instruction. Everyone is notified again and has to confirm reading again.") }].map((Item) => (
						<label key={Item.Value} className="flex cursor-pointer items-start gap-3 py-1.5">
							<input type="radio" name="change" checked={Form.Change === Item.Value} onChange={() => { Set("Change", Item.Value); SetIsChangeMissing(false); }} className="mt-1 size-4 shrink-0 accent-brand" />
							<span><span className="block">{Item.Label}</span><span className="block text-sm text-muted">{Item.Hint}</span></span>
						</label>
					))}
					<p className="mt-1 text-sm text-muted">{T("Readers can open the earlier version and see when it changed.")}</p>
					{IsChangeMissing && <p role="alert" className="mt-1 text-sm text-danger">{T("Choose whether this is a small correction or an important change.")}</p>}
				</fieldset>
			)}
			{Conflict && (
				<ConflictNotice
					Current={Conflict.Current}
					Mine={{ ...Form, DocumentIds: Form.Documents.map((Item) => Item.Id), AboutOn: Form.AboutOn || null, ExpiresAt: ToIso(Form.ExpiresAt), PublishAt: IsOut ? null : ToIso(Form.PublishAt), IsPublished: IsOut }}
					Labels={{ IsPublished: { Label: T("Published"), Show: (Value) => (Value ? T("It has gone out in the meantime. Members have the earlier text.") : T("Not yet")) }, Title: Texts.Title, Body: T("Text"), AboutOn: T("The day it is about"), Entrance: { Label: T("For which entrance"), Show: (Value) => (Value ? T("Entrance {name}", { name: String(Value) }) : T("The whole building")) }, Priority: { Label: T("Priority"), Show: (Value) => ({ normal: T("Normal"), important: T("Important"), urgent: T("Urgent") })[Value as "normal"] }, MediaIds: { Label: T("Photos") }, DocumentIds: { Label: T("Documents") }, ExpiresAt: { Label: T("Relevant until") }, PublishAt: { Label: T("Publish") }, Area: T("Approximate place"), CommentsEnabled: { Label: T("Allow comments") } }}
					OnTake={() => {
						IsDone.current = true;
						localStorage.removeItem(Key);
						location.reload();
					}}
					OnKeep={() => {
						SetVersion(Conflict.Version);
						if (Conflict.Current.IsPublished === true) SetIsOut(true);
						SetConflict(null);
					}}
				/>
			)}
			{Editing && IsOfficial && Boolean(Props.Copies) && <Checkbox Label={T.Count(Props.Copies!, "Change it in {n} other community where the same text was sent", "Change it in {n} other communities where the same text was sent")} checked={IsEverywhere} onChange={(Event) => SetIsEverywhere(Event.target.checked)} />}
			{IsEverywhere && <p className="-mt-3 text-sm text-muted">{T("Buildings where it was edited on its own stay as they are.")}</p>}
			<div data-action-bar className="sticky bottom-(--bottom-bar) z-10 -mx-4 flex flex-wrap items-center gap-2 border-t border-line bg-canvas px-4 py-3 sm:mx-0 sm:px-0 short:static @max-[15rem]:static">
				{Failure && !Conflict && <p role="alert" data-problem tabIndex={-1} className="basis-full text-sm font-medium text-danger outline-none">{Failure.Error}</p>}
				<Button type="submit" Kind="primary" IsLoading={IsWorking} disabled={!HasContent || IsLimited}>{SubmitLabel}</Button>
				<Button Icon={<Eye />} disabled={!HasContent} onClick={() => SetIsPreviewing(true)}>{T("Preview")}</Button>
				{!Editing && <span className="ml-auto min-w-0 text-right text-sm leading-tight"><span className="block truncate font-medium">{T("To {name}", { name: Community.Name })}</span>{!Props.Shared && HasContent && <span className="block text-xs text-muted max-sm:sr-only">{T("Draft kept on this device")}</span>}</span>}
			</div>
			<ConfirmDialog IsOpen={HasBlanks} OnClose={() => SetHasBlanks(false)} Title={T("Publish it with the blanks?")} Description={T("Some sentences still end with three dots. Finish them or delete them first.")} ConfirmLabel={T("Publish anyway")} CancelLabel={T("Keep editing")} OnConfirm={() => Submit(true)} />
			<ConfirmDialog
				IsOpen={Asked !== null}
				OnClose={() => SetAsked(null)}
				Title={T("Send this urgent alert?")}
				Description={Form.PublishAt && !IsCorrecting ? T.Count(Asked ?? 0, "It will go to {n} person at the time you set, also if they turned notifications off.", "It will go to {n} people at the time you set, also to those who turned notifications off.") : T.Count(Asked ?? 0, "This goes to {n} person now, also if they turned notifications off.", "This goes to {n} people now, also to those who turned notifications off.")}
				ConfirmLabel={Form.PublishAt && !IsCorrecting ? T("Schedule") : T("Send now")}
				IsDangerous
				OnConfirm={Publish}
			/>
			<Dialog IsOpen={IsPreviewing} OnClose={() => SetIsPreviewing(false)} Size="lg" Title={T("Preview")} Footer={<><Button onClick={() => SetIsPreviewing(false)}>{T("Keep editing")}</Button><Button Kind="primary" IsLoading={IsWorking} disabled={IsLimited} onClick={() => Submit()}>{SubmitLabel}</Button></>}>
				{IsOfficial && Form.Priority !== "normal" && <Badge Tone={Form.Priority === "urgent" ? "danger" : "amber"} className="mb-3">{Form.Priority === "urgent" ? T("Urgent") : T("Important")}</Badge>}
				<PostCard Post={PreviewPost} Communities={[]} IsPreview />
			</Dialog>
		</form>
	);
}
