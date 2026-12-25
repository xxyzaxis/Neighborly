"use client";

import { Flag, Languages, Lock, MessageCircle, MoreHorizontal, Pencil, ShieldX, Sparkles, ThumbsUp, Trash2 } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import { ReportDialog } from "@/features/moderation/report-dialog";
import { useT } from "@/i18n/client";
import type { LoadDiscussion } from "@/server/services/comments";
import { Button } from "@/ui/button";
import { Cx } from "@/ui/cx";
import { Avatar, Badge } from "@/ui/display";
import { Menu, type MenuItem } from "@/ui/menu";
import { Ago } from "@/ui/time";
import { Announce, useAction, useToast } from "@/ui/toast";

import { Comment as SendComment, LoadComments, RemoveComment, SaveCommentEdit, Summarize, ToggleHelpful, Translate } from "./actions";
import { RemoveDialog } from "./dialogs";
import { MentionField } from "./mention-field";
import { RichText } from "./rich-text";
import { LangOf } from "./text";
import type { CommentView, Person } from "./types";

type Data = Awaited<ReturnType<typeof LoadDiscussion>>;

export function Thread(Props: { Data: Data; Viewer: Person }) {
	const T = useT();
	const Path = usePathname();
	const Router = useRouter();
	const { Run, IsWorking } = useAction();
	const Summary = useAction();
	const [Data, SetData] = useState(Props.Data);
	const [Summarized, SetSummarized] = useState<string | null>(null);
	const [NewId, SetNewId] = useState<string | null>(null);
	const SentId = useRef<string | null>(null);
	useEffect(() => SetData(Props.Data), [Props.Data]);
	useEffect(() => {
		const Follow = () => {
			const Match = /^#(discussion|comment-[0-9a-f-]{36})$/.exec(location.hash);
			if (!Match) return;
			const Target = document.getElementById(Match[1]!);
			if (Target) {
				Target.scrollIntoView({ block: Match[1] === "discussion" ? "start" : "center" });
				if (Match[1] !== "discussion") SetNewId(Match[1]!.slice(8));
			} else if (!new URLSearchParams(location.search).has("comment")) Router.replace(`${Path}?comment=${Match[1]!.slice(8)}#${Match[1]}`, { scroll: false });
		};
		Follow();
		window.addEventListener("hashchange", Follow);
		return () => window.removeEventListener("hashchange", Follow);
	}, []);
	useEffect(() => {
		const Target = NewId ? document.getElementById(`comment-${NewId}`) : null;
		if (!Target) return;
		Target.scrollIntoView({ block: "nearest" });
		if (SentId.current !== NewId) return;
		SentId.current = null;
		Target.focus({ preventScroll: true });
	}, [NewId, Data]);
	const Reload = async (Focus?: string, RootId?: string) => {
		const After: Data[] = [];
		if (RootId) {
			const Outcome = await Run(() => LoadComments(Data.PostId, { RootId }));
			if (Outcome.Ok) SetData((Current) => ({ ...Current, Total: Outcome.Data.Total, Answers: Outcome.Data.Answers, Comments: Current.Comments.flatMap((Item) => (Item.Id === RootId ? Outcome.Data.Comments : [Item])) }));
		} else {
			let Cursor: string | null = null;
			do {
				const Outcome: Awaited<ReturnType<typeof LoadComments>> = await LoadComments(Data.PostId, { After: Cursor }).catch(() => ({ Ok: false as const, Error: "", Code: "network" }));
				if (!Outcome.Ok) return Router.refresh();
				After.push(Outcome.Data);
				Cursor = Outcome.Data.Next;
			} while (Cursor && After.length < 25 && !After.at(-1)!.Comments.some((Item) => Item.Id === Focus));
			SetData({ ...After.at(-1)!, HasEarlier: false, Comments: After.flatMap((Page) => Page.Comments) });
		}
		if (Focus) SetNewId(Focus);
	};
	const Sent = (Id: string, RootId?: string) => {
		SentId.current = Id;
		Announce(IsQuestion && !RootId ? T("Answer added") : T("Comment added"));
		return Reload(Id, RootId);
	};
	const RootOf = (Id: string) => Data.Comments.find((Root) => Contains(Root, Id))?.Id;
	const Change = (Id: string, Patch: Partial<CommentView>) => SetData((Current) => ({ ...Current, Comments: Current.Comments.map((Item) => Apply(Item, Id, Patch)) }));
	const IsQuestion = Data.Category === "question";
	return (
		<section id="discussion" aria-label={T("Discussion")} className="scroll-mt-20 border-t border-line pt-5">
			<div className="flex min-h-9 flex-wrap items-center justify-between gap-2">
				<h2 className="text-lg">{IsQuestion ? (Data.Answers > 0 ? T.Count(Data.Answers, "{n} answer", "{n} answers") : T("Answers")) : Data.Total > 0 ? T.Count(Data.Total, "{n} comment", "{n} comments") : T("Discussion")}</h2>
				{Data.CanSummarize && !Summarized && <Button Size="sm" Kind="ghost" Icon={<Sparkles />} IsLoading={Summary.IsWorking} onClick={async () => {
					const Outcome = await Summary.Run(() => Summarize(Data.PostId));
					if (Outcome.Ok) SetSummarized(Outcome.Data);
				}}>{T("Summarize discussion")}</Button>}
			</div>
			{Summarized && (
				<div className="mt-3 rounded-lg bg-sunken px-4 py-3">
					<p className="mb-1 flex items-center gap-1.5 text-sm font-medium text-muted"><Sparkles className="size-4" aria-hidden />{T("Summary by AI. It can miss things, so check the comments below.")}</p>
					<p className="whitespace-pre-line">{Summarized}</p>
				</div>
			)}
			{Data.CanWrite && Data.Comments.length > 0 && <Composer CommunityId={Data.CommunityId} PostId={Data.PostId} Viewer={Props.Viewer} IsAnswer={IsQuestion} Placeholder={IsQuestion ? T("Write an answer") : T("Write a comment")} OnSent={(Id) => Sent(Id)} />}
			{Data.HasEarlier && <Link href={`${Path}#discussion`} className="mt-3 inline-flex min-h-9 items-center text-sm font-medium text-brand-ink hover:underline pointer-coarse:min-h-11">{T("Show earlier comments")}</Link>}
			{Data.Comments.length > 0 ? (
				<ol className="mt-1 divide-y divide-line">
					{Data.Comments.map((Item) => <li key={Item.Id} className="py-4"><Entry Item={Item} Data={Data} Viewer={Props.Viewer} NewId={NewId} OnChange={Change} OnSent={(Id, ParentId) => Sent(Id, RootOf(ParentId))} OnReload={(Focus, Id) => Reload(Focus, RootOf(Id))} OnMore={() => Reload(undefined, Item.Id)} /></li>)}
				</ol>
			) : (
				<div className="py-5">
					{Data.CanWrite ? (
						<>
							<p className="mb-3 text-muted">{IsQuestion ? (Data.IsPostMine ? T("No answers yet. You will get a notification when a neighbor replies.") : T("No answers yet. If you know, or know who knows, write it here.")) : T("No comments yet.")}</p>
							<Composer CommunityId={Data.CommunityId} PostId={Data.PostId} Viewer={Props.Viewer} IsAnswer={IsQuestion} Placeholder={IsQuestion ? T("Write an answer") : T("Write a comment")} OnSent={(Id) => Sent(Id)} />
						</>
					) : !Data.IsLocked && Data.CommentsEnabled ? <p className="text-muted">{T("No comments yet.")}</p> : null}
				</div>
			)}
			{Data.Next && <Button className="mt-2" IsLoading={IsWorking} onClick={async () => {
				const Outcome = await Run(() => LoadComments(Data.PostId, { After: Data.Next }));
				if (Outcome.Ok) SetData({ ...Outcome.Data, HasEarlier: Data.HasEarlier, Comments: [...Data.Comments, ...Outcome.Data.Comments.filter((Item) => !Data.Comments.some((Known) => Known.Id === Item.Id))] });
			}}>{T("Show more comments")}</Button>}
			{!Data.CommentsEnabled ? (
				<p className="flex items-center gap-2 py-3 text-sm text-muted"><MessageCircle className="size-4" aria-hidden />{T("Comments are turned off for this post.")}</p>
			) : Data.IsLocked ? (
				<p className="flex items-center gap-2 py-3 text-sm text-muted"><Lock className="size-4" aria-hidden />{Data.IsStaff ? T("This discussion is locked. Only moderators can comment.") : T("A moderator locked this discussion. You can still read it.")}</p>
			) : Data.HasLeft ? <p className="py-3 text-sm text-muted">{T("You left this community. Here you see only your own comments, and you can still edit or delete them.")}</p>
				: !Data.CanWrite ? <p className="py-3 text-sm text-muted">{T("You cannot comment here right now.")}{Data.IsRestricted && <> <Link href="/settings/appeals" className="font-medium text-brand-ink hover:underline">{T("See the reason")}</Link></>}</p> : null}
		</section>
	);
}

function Contains(Item: CommentView, Id: string): boolean {
	return Item.Id === Id || Item.Replies.some((Reply) => Contains(Reply, Id));
}

function Apply(Item: CommentView, Id: string, Patch: Partial<CommentView>): CommentView {
	return Item.Id === Id ? { ...Item, ...Patch } : { ...Item, Replies: Item.Replies.map((Reply) => Apply(Reply, Id, Patch)) };
}

function Composer(Props: { CommunityId: string; PostId: string; ParentId?: string; Viewer: Person; Placeholder: string; IsAnswer?: boolean; Draft?: string; IsFocused?: boolean; OnSent: (Id: string) => Promise<unknown>; OnCancel?: () => void; OnClose?: () => void }) {
	const T = useT();
	const { Run, IsWorking, Failure } = useAction();
	const Key = `draft:${Props.Viewer.Id}:comment:${Props.PostId}:${Props.ParentId ?? ""}`;
	const [Body, SetBody] = useState(Props.Draft ?? "");
	useEffect(() => {
		const Stored = localStorage.getItem(Key);
		if (Stored) SetBody(Stored);
	}, [Key]);
	const Write = (Next: string) => {
		SetBody(Next);
		if (Next.trim() && Next !== Props.Draft) localStorage.setItem(Key, Next);
		else localStorage.removeItem(Key);
	};
	const Form = useRef<HTMLFormElement>(null);
	const Submit = async () => {
		if (!Body.trim() || IsWorking) return;
		const Outcome = await Run(() => SendComment(Props.PostId, { Body, ParentId: Props.ParentId }), { IsInline: true });
		if (!Outcome.Ok) return;
		Write("");
		Props.OnClose?.();
		await Props.OnSent(Outcome.Data.Id);
	};
	return (
		<form ref={Form} className="mt-3 flex gap-3" onSubmit={(Event) => { Event.preventDefault(); void Submit(); }}>
			{!Props.ParentId && <Avatar Name={Props.Viewer.Name} Image={Props.Viewer.Image} Size="sm" className="mt-1" />}
			<div className="min-w-0 flex-1">
				<MentionField CommunityId={Props.CommunityId} Value={Body} OnChange={Write} rows={1} maxLength={4000} autoFocus={Props.IsFocused} aria-label={Props.Placeholder} placeholder={Props.Placeholder} className={Cx("resize-none", Body || Props.ParentId ? "min-h-20!" : "min-h-10! pointer-coarse:min-h-11!")} onKeyDown={(Event) => {
					if (Event.key === "Enter" && (Event.metaKey || Event.ctrlKey)) void Submit();
					if (Event.key === "Escape") Props.OnCancel?.();
				}} />
				{Failure && <p role="alert" className="mt-1.5 text-sm text-danger">{Failure.Error}</p>}
				{(Body || Props.ParentId) && (
					<div className="mt-2 flex items-center gap-2">
						<Button type="submit" Kind="primary" Size="sm" IsLoading={IsWorking} disabled={!Body.trim()}>{Props.ParentId ? T("Reply") : Props.IsAnswer ? T("Send answer") : T("Add a comment")}</Button>
						{Props.OnCancel && <Button Size="sm" Kind="ghost" onClick={() => { Write(""); Props.OnCancel?.(); }}>{T("Cancel")}</Button>}
						<span className="ml-auto hidden text-xs text-muted sm:inline">{T("Type @ to mention a neighbor")}</span>
					</div>
				)}
			</div>
		</form>
	);
}

function Entry(Props: { Item: CommentView; Data: Data; Viewer: Person; NewId: string | null; OnChange: (Id: string, Patch: Partial<CommentView>) => void; OnSent: (Id: string, ParentId: string) => Promise<unknown>; OnReload: (Focus: string | undefined, Id: string) => Promise<unknown>; OnMore?: () => Promise<unknown> }) {
	const T = useT();
	const ShowToast = useToast();
	const { Run, IsWorking } = useAction();
	const { Item, Data } = Props;
	const [Mode, SetMode] = useState<"reply" | "edit" | null>(null);
	const [Open, SetOpen] = useState<"report" | "remove" | null>(null);
	const [Draft, SetDraft] = useState("");
	const [Translated, SetTranslated] = useState<string | null>(null);
	const [IsTranslated, SetIsTranslated] = useState(false);
	const Name = Item.Author?.Name ?? T("Former member");
	const Delete = async () => {
		const Outcome = await Run(() => RemoveComment(Item.Id, true));
		if (!Outcome.Ok) return;
		await Props.OnReload(undefined, Item.Id);
		ShowToast(T("Comment deleted"), { Action: { Label: T("Undo"), OnSelect: async () => {
			if ((await Run(() => RemoveComment(Item.Id, false))).Ok) await Props.OnReload(Item.Id, "");
		} } });
	};
	const Items: MenuItem[] = [
		...(Item.IsMine ? [
			...(Data.CanWrite || Data.HasLeft ? [{ Label: T("Edit"), Icon: <Pencil />, OnSelect: () => { SetDraft(Item.Body); SetMode("edit"); } }] : []),
			{ Label: T("Delete"), Icon: <Trash2 />, IsDangerous: true, OnSelect: Delete },
		] : [
			{ Label: T("Report"), Icon: <Flag />, OnSelect: () => SetOpen("report") },
			...(Data.IsStaff ? [{ Label: T("Remove as a moderator"), Icon: <ShieldX />, IsDangerous: true, OnSelect: () => SetOpen("remove") }] : []),
		]),
	];
	const Action = "flex h-8 items-center gap-1.5 rounded-md px-2 text-sm font-medium transition-colors hover:bg-hover pointer-coarse:h-11 [&_svg]:size-4";
	return (
		<div id={`comment-${Item.Id}`} tabIndex={-1} data-holds-focus className="scroll-mt-24">
			{Item.State !== "visible" ? (
				<p className="py-1 text-sm text-muted italic">{Item.State === "deleted" ? T("The author deleted this comment.") : Item.State === "removed" ? T("A moderator removed this comment.") : T("This comment is not available.")}</p>
			) : (
				<div className={Cx("flex gap-3 rounded-md transition-colors duration-700", Props.NewId === Item.Id && "bg-brand-soft/60 ring-8 ring-brand-soft/60")}>
					<Avatar Name={Name} Image={Item.Author?.Image} Size="sm" />
					<div className="min-w-0 flex-1">
						<div className="flex items-start gap-2">
							<p className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2 pt-1 leading-snug">
								{Item.Author ? <Link href={`/u/${Item.Author.Id}`} className="font-semibold hover:underline">{Name}</Link> : <span className="font-semibold text-muted">{Name}</span>}
								{Item.Role && Item.Role !== "member" && <Badge Tone="brand">{Item.Role === "moderator" ? T("Moderator") : T("Administrator")}</Badge>}
								<span className="text-sm text-muted"><Ago Value={Item.CreatedAt} Language={T.Language} />{Item.EditedAt && ` (${T("edited")})`}</span>
							</p>
							<div className="-my-0.5 -mr-1.5"><Menu Label={T("Options for this comment")} Trigger={<MoreHorizontal />} Items={Items} /></div>
						</div>
						{Mode === "edit" ? (
							<form className="mt-1.5" onSubmit={async (Event) => {
								Event.preventDefault();
								const Outcome = await Run(() => SaveCommentEdit(Item.Id, Draft), { Success: T("Comment updated") });
								if (!Outcome.Ok) return;
								SetMode(null);
								SetTranslated(null);
								SetIsTranslated(false);
								await Props.OnReload(undefined, Item.Id);
							}}>
								<MentionField CommunityId={Data.CommunityId} Value={Draft} OnChange={SetDraft} autoFocus maxLength={4000} aria-label={T("Edit comment")} className="min-h-20" />
								<div className="mt-2 flex gap-2"><Button type="submit" Kind="primary" Size="sm" IsLoading={IsWorking} disabled={!Draft.trim()}>{T("Save")}</Button><Button Size="sm" Kind="ghost" onClick={() => SetMode(null)}>{T("Cancel")}</Button></div>
							</form>
						) : <RichText Lang={IsTranslated && Translated ? undefined : LangOf(Item.Body, T.Language)} Text={IsTranslated && Translated ? Translated : Item.Body} Mentions={Item.Mentions} className="mt-0.5 leading-relaxed" />}
						{Mode !== "edit" && (
							<div className="mt-1 -ml-2 flex flex-wrap items-center gap-x-1">
								{Item.IsMine ? (Item.HelpfulCount > 0 && <span className="flex h-8 items-center gap-1.5 px-2 text-sm text-muted [&_svg]:size-4"><ThumbsUp aria-hidden />{T.Count(Item.HelpfulCount, "{n} person found this helpful", "{n} people found this helpful")}</span>) : (
									<button type="button" aria-pressed={Item.IsHelpful} disabled={!Data.CanWrite && !Item.IsHelpful} onClick={async () => {
										const Next = !Item.IsHelpful;
										Props.OnChange(Item.Id, { IsHelpful: Next, HelpfulCount: Item.HelpfulCount + (Next ? 1 : -1) });
										const Outcome = await Run(() => ToggleHelpful(Item.Id, Next));
										if (!Outcome.Ok) Props.OnChange(Item.Id, { IsHelpful: Item.IsHelpful, HelpfulCount: Item.HelpfulCount });
									}} className={Cx(Action, Item.IsHelpful ? "text-brand-ink" : "text-muted hover:text-ink", "disabled:opacity-60")}><ThumbsUp className={Item.IsHelpful ? "fill-brand/25" : undefined} aria-hidden />{T("Helpful")}{Item.HelpfulCount > 0 && <span className="tabular-nums">{Item.HelpfulCount}</span>}</button>
								)}
								{Data.CanWrite && <button type="button" aria-expanded={Mode === "reply"} onClick={() => SetMode(Mode === "reply" ? null : "reply")} className={Cx(Action, "text-muted hover:text-ink")}>{T("Reply")}</button>}
								{Item.CanTranslate && <button type="button" onClick={async () => {
									if (Translated) return SetIsTranslated(!IsTranslated);
									const Outcome = await Run(() => Translate({ CommentId: Item.Id }));
									if (!Outcome.Ok) return;
									SetTranslated(Outcome.Data.Body);
									SetIsTranslated(true);
								}} disabled={IsWorking} className={Cx(Action, "text-muted hover:text-ink")}><Languages aria-hidden />{IsTranslated ? T("Show original") : T("Translate")}</button>}
								{IsTranslated && <span className="text-xs text-muted">{T("Translated by AI")}</span>}
							</div>
						)}
						{Mode === "reply" && <Composer CommunityId={Data.CommunityId} PostId={Data.PostId} ParentId={Item.Id} Viewer={Props.Viewer} Placeholder={T("Reply to {name}", { name: Name })} Draft={Item.Depth === 2 ? `@${Name} ` : ""} IsFocused OnCancel={() => SetMode(null)} OnClose={() => SetMode(null)} OnSent={(Id) => Props.OnSent(Id, Item.Id)} />}
					</div>
				</div>
			)}
			{(Item.Replies.length > 0 || Item.HiddenReplies > 0) && (
				<ol className={Cx("mt-3 space-y-4 border-l border-line", Item.Depth === 0 ? "ml-4 pl-4 sm:pl-6" : "ml-3 pl-3 sm:ml-4 sm:pl-5")}>
					{Item.Replies.map((Reply) => <li key={Reply.Id}><Entry Item={Reply} Data={Data} Viewer={Props.Viewer} NewId={Props.NewId} OnChange={Props.OnChange} OnSent={Props.OnSent} OnReload={Props.OnReload} /></li>)}
					{Item.HiddenReplies > 0 && <li><button type="button" onClick={Props.OnMore} className="min-h-9 text-sm font-medium text-brand-ink hover:underline pointer-coarse:min-h-11">{T.Count(Item.HiddenReplies, "Show {n} more reply", "Show {n} more replies")}</button></li>}
				</ol>
			)}
			<ReportDialog Target={{ CommentId: Item.Id }} Person={Item.Author && !Item.IsMine ? { Id: Item.Author.Id, Name } : null} CommunityId={Data.CommunityId} IsOpen={Open === "report"} OnClose={() => SetOpen(null)} />
			<RemoveDialog Target={{ CommentId: Item.Id }} IsOpen={Open === "remove"} OnClose={() => SetOpen(null)} OnDone={() => void Props.OnReload(undefined, Item.Id)} />
		</div>
	);
}
