"use client";

import { Ban, BellOff, BellRing, CalendarClock, CircleHelp, EyeOff, Flag, Info, Landmark, Languages, Link2, Lock, LockOpen, MapPin, MessageCircle, MoreHorizontal, Pencil, Pin, PinOff, Share2, ShieldX, SquareArrowOutUpRight, Trash2, UserMinus, UserPlus, VolumeX } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";

import { DeleteNotice } from "@/features/community/delete-notice";
import { ReportDialog } from "@/features/moderation/report-dialog";
import { useT } from "@/i18n/client";
import { PostCategories } from "@/lib/catalog";
import { DayAsDate } from "@/lib/zoned";
import { Cx } from "@/ui/cx";
import { ConfirmDialog } from "@/ui/dialog";
import { Avatar, Badge } from "@/ui/display";
import { Menu, type MenuItem } from "@/ui/menu";
import { Ago, FormatDate } from "@/ui/time";
import { useAction, useToast } from "@/ui/toast";

import { BringBackPost, RemovePost, ToggleBlock, ToggleFollow, ToggleHidden, ToggleLock, ToggleMute, TogglePersonFollow, TogglePin, Translate } from "./actions";
import { AttachmentCard } from "./attachment";
import { Documents } from "./documents";
import { RemoveDialog, ShareDialog, WhyDialog, type CommunityOption } from "./dialogs";
import { ReadMarker } from "./highlights";
import { Photos } from "./photos";
import { PollCard } from "./poll-card";
import { ReactionButton } from "./reaction-button";
import { RichText } from "./rich-text";
import { SaveButton } from "./save-button";
import { LangOf } from "./text";
import { LangFor, PostHref, TargetOf, type PostView } from "./types";

export type PostCardProps = {
	Post: PostView;
	Communities: CommunityOption[];
	HasCommunity?: boolean;
	IsFull?: boolean;
	IsPreview?: boolean;
	Footer?: ReactNode;
	OnGone?: (Post: PostView) => void;
	OnBack?: (Post: PostView) => void;
	OnAuthorGone?: (AuthorId: string) => void;
};

export function PostCard(Props: PostCardProps) {
	const T = useT();
	const Router = useRouter();
	const ShowToast = useToast();
	const { Run } = useAction();
	const [Post, SetPost] = useState(Props.Post);
	const [Open, SetOpen] = useState<"share" | "why" | "report" | "block" | "remove" | "delete" | null>(null);
	const [Translated, SetTranslated] = useState<{ Title: string; Body: string } | null>(null);
	const [IsTranslated, SetIsTranslated] = useState(false);
	const [IsTranslating, SetIsTranslating] = useState(false);
	useEffect(() => SetPost(Props.Post), [Props.Post]);
	const Href = PostHref(Post);
	const IsLinked = Href !== `/p/${Post.Id}`;
	const Author = Post.Author;
	const Name = Author?.Name ?? T("Former member");
	const Patch = async (Change: Partial<PostView>, Work: () => ReturnType<typeof ToggleFollow>, Success: string) => {
		const Before = Post;
		SetPost({ ...Post, ...Change });
		const Outcome = await Run(Work, { Success });
		if (!Outcome.Ok) SetPost(Before);
		else if (Props.IsFull) Router.refresh();
	};
	const Leave = () => {
		if (Props.IsFull) Router.push("/home");
		Props.OnGone?.(Post);
	};
	const Undo = (Work: () => ReturnType<typeof ToggleFollow>) => async () => {
		const Outcome = await Run(Work);
		if (!Outcome.Ok) return;
		if (Props.IsFull) Router.push(Href);
		Props.OnBack?.(Post);
	};
	const Delete = async (IsEverywhere = false) => {
		const Outcome = await Run(() => RemovePost(Post.Id, IsEverywhere));
		if (!Outcome.Ok) return;
		Leave();
		ShowToast(Post.IsOfficial ? T("Announcement deleted. You can restore it for 30 days under Announcements.") : T("Post deleted"), { Action: { Label: T("Undo"), OnSelect: Undo(() => BringBackPost(Post.Id)) } });
	};
	const Hide = async () => {
		const Outcome = await Run(() => ToggleHidden(Post.Id, true));
		if (!Outcome.Ok) return;
		Leave();
		ShowToast(T("Hidden. You will not see this post again."), { Action: { Label: T("Undo"), OnSelect: Undo(() => ToggleHidden(Post.Id, false)) } });
	};
	const Mute = async () => {
		const Outcome = await Run(() => ToggleMute(Author!.Id, true));
		if (!Outcome.Ok) return;
		if (Props.OnAuthorGone) Props.OnAuthorGone(Author!.Id);
		else Leave();
		ShowToast(T("You will no longer see posts from {name}.", { name: Name }), { Action: { Label: T("Undo"), OnSelect: Undo(() => ToggleMute(Author!.Id, false)) } });
	};
	const Copy = async () => {
		const Done = await navigator.clipboard.writeText(`${location.origin}${Href}`).then(() => true, () => false);
		ShowToast(Done ? T("Link copied. Only members of {community} can open it.", { community: Post.Community.Name }) : T("Your browser did not allow copying. Copy the address from the address bar."), { Kind: Done ? "success" : "error" });
	};
	const ToggleTranslation = async () => {
		if (IsTranslated || Translated) return SetIsTranslated(!IsTranslated);
		SetIsTranslating(true);
		const Outcome = await Run(() => Translate({ PostId: Post.Id }));
		SetIsTranslating(false);
		if (!Outcome.Ok) return;
		SetTranslated(Outcome.Data);
		SetIsTranslated(true);
	};
	const IsOther = Author && !Post.IsMine;
	const Items: MenuItem[] = [
		{ Label: T("Copy link"), Icon: <Link2 />, OnSelect: Copy },
		...(Post.CanShare ? [{ Label: T("Share with another community"), Icon: <Share2 />, OnSelect: () => SetOpen("share") }] : []),
		{ Label: Post.IsFollowing ? T("Stop following discussion") : T("Follow discussion"), Icon: Post.IsFollowing ? <BellOff /> : <BellRing />, OnSelect: () => void Patch({ IsFollowing: !Post.IsFollowing }, () => ToggleFollow(Post.Id, !Post.IsFollowing), Post.IsFollowing ? T("You will not get more replies from this discussion") : T("You will be told about new replies")) },
		...(Post.Reasons.length > 0 ? [{ Label: T("Why am I seeing this?"), Icon: <CircleHelp />, OnSelect: () => SetOpen("why") }] : []),
		...(Post.CanEdit ? ["divider" as const, { Label: T("Edit"), Icon: <Pencil />, Href: `/create?edit=${Post.Id}` }, { Label: T("Delete"), Icon: <Trash2 />, IsDangerous: true, OnSelect: () => (Post.IsOfficial ? SetOpen("delete") : void Delete()) }] : []),
		...(IsLinked && Post.IsMine ? ["divider" as const, { Label: Post.Attachment?.Kind === "event" ? T("Change or cancel event") : Post.Attachment?.Kind === "listing" ? T("Edit or remove listing") : T("Open to edit or remove"), Icon: <SquareArrowOutUpRight />, Href }] : []),
		...(!Post.IsMine ? ["divider" as const, { Label: T("Hide this post"), Icon: <EyeOff />, OnSelect: Hide }] : []),
		...(IsOther && !Post.IsOfficial ? [
			{ Label: Post.FollowsAuthor ? T("Unfollow {name}", { name: Name }) : T("Follow {name}", { name: Name }), Icon: Post.FollowsAuthor ? <UserMinus /> : <UserPlus />, OnSelect: () => void Patch({ FollowsAuthor: !Post.FollowsAuthor }, () => TogglePersonFollow(Author.Id, !Post.FollowsAuthor), Post.FollowsAuthor ? T("Unfollowed {name}", { name: Name }) : T("Following {name}", { name: Name })) },
			{ Label: T("Mute {name}", { name: Name }), Icon: <VolumeX />, OnSelect: Mute },
			{ Label: T("Block {name}", { name: Name }), Icon: <Ban />, OnSelect: () => SetOpen("block") },
		] : []),
		...(!Post.IsMine ? [{ Label: T("Report"), Icon: <Flag />, OnSelect: () => SetOpen("report") }] : []),
		...(Post.CanModerate ? [
			"divider" as const,
			{ Label: Post.IsPinned ? T("Unpin") : T("Pin to the top"), Icon: Post.IsPinned ? <PinOff /> : <Pin />, OnSelect: () => void Patch({ IsPinned: !Post.IsPinned }, () => TogglePin(Post.Id, !Post.IsPinned), Post.IsPinned ? T("Unpinned") : T("Pinned to the top")) },
			{ Label: Post.IsLocked ? T("Unlock comments") : T("Lock comments"), Icon: Post.IsLocked ? <LockOpen /> : <Lock />, OnSelect: () => void Patch({ IsLocked: !Post.IsLocked }, () => ToggleLock(Post.Id, !Post.IsLocked), Post.IsLocked ? T("Comments are open again") : T("Comments are locked")) },
			...(IsOther ? [{ Label: T("Remove as a moderator"), Icon: <ShieldX />, IsDangerous: true, OnSelect: () => SetOpen("remove") }] : []),
		] : []),
	];
	const Shown = IsTranslated && Translated ? Translated : Post;
	const IsLong = !Props.IsFull && (Shown.Body.length > 480 || Shown.Body.split("\n").length > 8);
	const Heading = Props.IsFull ? "h1" : "h2";
	const HasTitle = Shown.Title && !IsLinked;
	const Lang = IsTranslated && Translated ? undefined : LangFor(Post, T.Language);
	const Tone = Post.Category === "safety" ? "danger" : Post.Category === "question" ? "sky" : Post.Category === "recommendation" ? "brand" : Post.Category === "news" ? "plum" : "neutral";
	return (
		<article className={Cx("flex flex-col", !Props.IsPreview && !Props.IsFull && "py-5")} aria-label={Post.Title || Name}>
			<header className="flex items-start gap-3">
				{Post.IsOfficial ? <span aria-hidden className="flex size-10 shrink-0 items-center justify-center rounded-md bg-brand text-on-brand"><Landmark className="size-5" /></span> : <Avatar Name={Name} Image={Author?.Image} />}
				<div className="min-w-0 flex-1 pt-px">
					<p className="flex min-w-0 flex-wrap items-center gap-x-1.5 leading-snug">
						{Post.IsOfficial ? <Link href={`/c/${Post.Community.Slug}`} className="inline-flex min-h-6 items-center font-semibold hover:underline">{Post.Community.Name}</Link> : Author ? <Link href={`/u/${Author.Id}`} className="inline-flex min-h-6 items-center font-semibold hover:underline">{Name}</Link> : <span className="font-semibold text-muted">{Name}</span>}
						{Post.IsOfficial && <Badge Tone="brand">{T("Official")}</Badge>}
						{Post.IsClaimingOfficial && <Badge><Info aria-hidden />{T("Not an official notice")}</Badge>}
						{Post.IsPinned && <span className="inline-flex items-center gap-1 text-xs font-medium text-muted"><Pin className="size-3" aria-hidden />{T("Pinned")}</span>}
						{Post.IsLocked && <span className="inline-flex items-center gap-1 text-xs font-medium text-muted"><Lock className="size-3" aria-hidden />{T("Locked")}</span>}
					</p>
					<p className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-sm text-muted">
						{Props.HasCommunity && !Post.IsOfficial && <><Link href={`/c/${Post.Community.Slug}`} className="inline-flex min-h-6 items-center hover:text-ink hover:underline">{Post.Community.Name}</Link><span aria-hidden>·</span></>}
						{Post.IsOfficial && Author && <><span>{T("Posted by {name}", { name: Name })}</span><span aria-hidden>·</span></>}
						{Post.IsScheduled ? <span className="inline-flex items-center gap-1 font-medium text-amber"><CalendarClock className="size-3.5" aria-hidden />{T("Scheduled for {date}", { date: FormatDate(Post.PublishAt, T.Language, { dateStyle: "medium", timeStyle: "short" }) })}</span> : Props.IsPreview ? <span>{T("Now")}</span> : <Link href={Href} className="inline-flex min-h-6 items-center hover:text-ink hover:underline"><Ago Value={Post.PublishAt} Language={T.Language} /></Link>}
						{Post.EditedAt && <span>({T("edited")})</span>}
					</p>
				</div>
				{!Props.IsPreview && <div className="-mt-1 -mr-2"><Menu Label={T("More options")} Trigger={<MoreHorizontal />} Items={Items} Width="w-64" /></div>}
			</header>
			<div className="mt-2.5 space-y-3 sm:pl-[52px]">
				{Post.IsOfficial && (Post.AboutOn || Post.Entrance) && <p className="flex flex-wrap items-center gap-2 text-sm">{Post.AboutOn && <span className="inline-flex items-center gap-1.5 font-medium"><CalendarClock className="size-4 text-muted" aria-hidden />{FormatDate(DayAsDate(Post.AboutOn), T.Language, { weekday: "long", day: "numeric", month: "long" })}</span>}{Post.Entrance && <Badge>{T("Entrance {name}", { name: Post.Entrance })}</Badge>}</p>}
				{(!IsLinked && ((Post.Category !== "general" && Post.Category !== "announcement") || Post.Area)) || Post.IsExpired ? (
					<p className="flex flex-wrap items-center gap-2 text-sm text-muted">
						{!IsLinked && Post.Category !== "general" && Post.Category !== "announcement" && <Badge Tone={Tone}>{T(PostCategories[Post.Category])}</Badge>}
						{Post.IsExpired && <Badge>{T("No longer current")}</Badge>}
						{Post.Area && !IsLinked && <span className="inline-flex items-center gap-1"><MapPin className="size-3.5" aria-hidden />{Post.Area}</span>}
					</p>
				) : null}
				{HasTitle && <Heading lang={Lang} className={Cx("wrap-anywhere", Props.IsFull ? "text-2xl" : "text-lg")}>{Props.IsFull || Props.IsPreview ? Shown.Title : <Link href={Href} className="hover:underline">{Shown.Title}</Link>}</Heading>}
				{Shown.Body && !IsLinked && (
					<div>
						<RichText Lang={Lang} Text={Shown.Body} Mentions={Post.Mentions} className={Cx("leading-relaxed", IsLong && "line-clamp-6")} />
						{IsLong && <Link href={Href} className="mt-1 inline-flex min-h-8 items-center text-sm font-medium text-brand-ink hover:underline">{T("Read more")}</Link>}
					</div>
				)}
				{Post.IsOfficial && !IsLinked && !IsLong && !Props.IsPreview && !Post.IsScheduled && !Post.IsMine && <ReadMarker PostId={Post.Id} Version={Post.Version} />}
				{Post.IsOfficial && !IsLinked && !Props.IsPreview && !Post.CanTranslate && Post.Language !== T.Language && <p className="flex items-center gap-2 text-sm text-muted"><Languages className="size-4 shrink-0" aria-hidden />{Post.Language === "en" ? T("Written in English. Translation is not available here.") : T("Written in Slovak. Translation is not available here.")}</p>}
				{Post.CanTranslate && !Props.IsPreview && (
					<p className="flex flex-wrap items-center gap-x-2 text-sm text-muted">
						<Languages className="size-4" aria-hidden />
						{IsTranslated && <span>{T("Translated by AI")}</span>}
						<button type="button" disabled={IsTranslating} onClick={ToggleTranslation} className="min-h-8 font-medium text-brand-ink hover:underline pointer-coarse:min-h-11">{IsTranslating ? T("Translating") : IsTranslated ? T("Show original") : T("Translate")}</button>
					</p>
				)}
				{Post.Attachment?.Kind !== "listing" && Post.Attachment?.Kind !== "event" && <Photos Items={Post.Media} IsPreview={Props.IsPreview} />}
				<Documents Items={Post.Documents} IsPreview={Props.IsPreview} />
				{Post.Attachment && (Post.Attachment.Kind === "poll" ? <PollCard Poll={Post.Attachment.Poll} CanClose={!Props.IsPreview && (Post.IsMine || Post.CanModerate)} IsPreview={Props.IsPreview} /> : <AttachmentCard Item={Post.Attachment} Href={Href} Text={Post.Body} />)}
				{Post.Shared && <SharedCard Shared={Post.Shared} />}
				{Props.Footer}
			</div>
			{!Props.IsPreview && !Post.IsScheduled && (
				<footer className="mt-2 -ml-2 flex flex-wrap items-center gap-1 sm:ml-[44px]">
					<ReactionButton Post={Post} />
					{!Props.IsFull && (Post.CommentsEnabled || Post.CommentCount > 0) && (
						<Link href={`${Href}#discussion`} aria-label={Post.CommentCount > 0 ? T.Count(Post.CommentCount, "{n} comment", "{n} comments") : undefined} className="flex h-9 items-center gap-1.5 rounded-md px-2 text-sm font-medium text-muted transition-colors hover:bg-hover hover:text-ink pointer-coarse:h-11"><MessageCircle className="size-[18px]" aria-hidden />{Post.CommentCount > 0 ? <span className="tabular-nums">{Post.CommentCount}</span> : <span>{Post.Category === "question" ? T("Answer") : T("Add a comment")}</span>}</Link>
					)}
					<div className="ml-auto flex items-center"><SaveButton Target={TargetOf(Post)} IsSaved={Post.IsSaved} IsIconOnly /></div>
				</footer>
			)}
			{!Props.IsPreview && (
				<>
					<ShareDialog Post={Post} Communities={Props.Communities} IsOpen={Open === "share"} OnClose={() => SetOpen(null)} />
					{Post.IsOfficial && Post.CanEdit && <DeleteNotice Post={Post} IsOpen={Open === "delete"} OnClose={() => SetOpen(null)} OnConfirm={Delete} />}
					<WhyDialog Post={Post} IsOpen={Open === "why"} OnClose={() => SetOpen(null)} />
					<ReportDialog Target={{ PostId: Post.Id }} Person={IsOther ? { Id: Author.Id, Name } : null} CommunityId={Post.Community.Id} IsOpen={Open === "report"} OnClose={() => SetOpen(null)} />
					<RemoveDialog Target={{ PostId: Post.Id }} IsOpen={Open === "remove"} OnClose={() => SetOpen(null)} OnDone={Leave} />
					{IsOther && <ConfirmDialog IsOpen={Open === "block"} OnClose={() => SetOpen(null)} Title={T("Block {name}?", { name: Name })} Description={T("You will not see each other's posts and comments, and you cannot message each other. They are not told. You can undo this in Settings.")} ConfirmLabel={T("Block")} IsDangerous OnConfirm={async () => {
						const Outcome = await Run(() => ToggleBlock(Author.Id, true), { Success: T("Blocked {name}", { name: Name }) });
						if (!Outcome.Ok) return;
						if (Props.OnAuthorGone) Props.OnAuthorGone(Author.Id);
						else Leave();
					}} />}
				</>
			)}
		</article>
	);
}

function SharedCard(Props: { Shared: NonNullable<PostView["Shared"]> }) {
	const T = useT();
	if (Props.Shared === "gone") return <p className="rounded-lg border border-line px-4 py-3 text-sm text-muted">{T("The original post is no longer available.")}</p>;
	const { Shared } = Props;
	return (
		<Link href={Shared.Href ?? `/c/${Shared.CommunitySlug}`} className="block rounded-lg border border-line bg-surface px-4 py-3 transition-colors hover:border-line-strong/60 hover:bg-hover">
			<span className="block text-sm text-muted">{T("{name} in {community}", { name: Shared.AuthorName || T("Former member"), community: Shared.CommunityName })}</span>
			{Shared.IsClaimingOfficial && <Badge className="mt-1"><Info aria-hidden />{T("Not an official notice")}</Badge>}
			{Shared.Title && <span lang={LangOf(Shared.Title, T.Language)} className="mt-1 block font-semibold wrap-anywhere">{Shared.Title}</span>}
			{Shared.Excerpt && <span lang={LangOf(Shared.Excerpt, T.Language)} className="mt-1 line-clamp-4 whitespace-pre-line wrap-anywhere">{Shared.Excerpt}</span>}
			{!Shared.Href && <span className="mt-2 block text-sm font-medium text-brand-ink">{T("Join {community} to read the discussion", { community: Shared.CommunityName })}</span>}
		</Link>
	);
}
