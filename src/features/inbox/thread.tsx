"use client";

import { ArrowDown, ArrowLeft, Ban, BellOff, Bell, Briefcase, CalendarDays, ChevronRight, CircleAlert, Copy, Ellipsis, Eraser, Flag, HandHeart, ImagePlus, LoaderCircle, SendHorizontal, Tag, Trash2, UserRound, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";

import { AnswerRequestAction, BlockAction, ClearThreadAction, DeleteMessageAction, MarkThreadReadAction, MuteThreadAction, SendMessageAction } from "@/app/(app)/messages/actions";
import { LangOf } from "@/features/feed/text";
import { ReportDialog, type ReportTarget } from "@/features/moderation/report-dialog";
import { useT } from "@/i18n/client";
import { HelpStatuses, ListingStatuses } from "@/lib/catalog";
import type { MessageView, SubjectView, ThreadView } from "@/server/services/messages";
import { Button, IconButton } from "@/ui/button";
import { Cx } from "@/ui/cx";
import { ConfirmDialog } from "@/ui/dialog";
import { Avatar, MediaUrl } from "@/ui/display";
import { Menu, type MenuItem } from "@/ui/menu";
import { useUnread } from "@/ui/shell/unread";
import { FormatDate, FormatPrice } from "@/ui/time";
import { useAction, useToast } from "@/ui/toast";
import { useUpload } from "@/ui/upload";

import { useInboxRefresh } from "./inbox";
import { Fetch, usePolling } from "./polling";

type Outgoing = { Id: string; Body: string; MediaId: string | null; CreatedAt: Date; Error: string | null };
type Bubble = MessageView & { Error?: string | null; IsSending?: boolean };
const Drafts = new Map<string, string>();

function Merge(Known: MessageView[], Page: ThreadView) {
	const Fresh = Page.Messages.map((Item) => ({ ...Item, CreatedAt: new Date(Item.CreatedAt) }));
	if (Fresh.length === 0) return [];
	const Start = Known.findIndex((Item) => Item.Id === Fresh[0]!.Id);
	if (Start === -1) return Fresh;
	return [...Known.slice(0, Start), ...Fresh];
}

export function Thread(Props: { Initial: ThreadView }) {
	const T = useT();
	const Router = useRouter();
	const ShowToast = useToast();
	const { Run } = useAction();
	const { Refresh: RefreshUnread } = useUnread();
	const RefreshInbox = useInboxRefresh();
	const [View, SetView] = useState(Props.Initial);
	const [Messages, SetMessages] = useState(Props.Initial.Messages);
	const [HasOlder, SetHasOlder] = useState(Props.Initial.HasOlder);
	const [Queue, SetQueue] = useState<Outgoing[]>([]);
	const [IsLoadingOlder, SetIsLoadingOlder] = useState(false);
	const [HasNew, SetHasNew] = useState(false);
	const [Target, SetTarget] = useState<ReportTarget | null>(null);
	const [Asking, SetAsking] = useState<"clear" | "block" | { DeleteId: string } | null>(null);
	const Root = useRef<HTMLDivElement>(null);
	const Scroller = useRef<HTMLDivElement>(null);
	const Older = useRef<HTMLDivElement>(null);
	const Marked = useRef<string | null>(null);
	const ActiveAt = useRef(0);
	const Known = useRef(Messages);
	Known.current = Messages;
	const Person = View.Person;
	const Name = Person?.Name ?? T("Former neighbor");

	const MarkRead = async (Items: MessageView[]) => {
		const Newest = Items.findLast((Item) => !Item.IsMine);
		if (!Newest || Newest.Id === Marked.current || document.visibilityState !== "visible") return;
		Marked.current = Newest.Id;
		const Outcome = await MarkThreadReadAction(View.Id, Newest.Id).catch(() => null);
		if (!Outcome?.Ok) Marked.current = null;
		else await Promise.all([RefreshUnread(), RefreshInbox()]);
	};
	const Poll = async () => {
		const Page = await Fetch<ThreadView>(`/messages/${View.Id}/thread`);
		if (!Page) return;
		const Next = Merge(Known.current, Page);
		const HasIncoming = Next.at(-1)?.Id !== Known.current.at(-1)?.Id;
		if (HasIncoming) ActiveAt.current = Date.now();
		if (HasIncoming && !Next.at(-1)?.IsMine && (Scroller.current?.scrollTop ?? 0) < -160) SetHasNew(true);
		if (Next[0]?.Id !== Known.current[0]?.Id) SetHasOlder(Page.HasOlder);
		SetView(Page);
		SetMessages(Next);
		SetQueue((All) => All.filter((Item) => !Next.some((Sent) => Sent.Id === Item.Id)));
		await MarkRead(Next);
	};
	usePolling(Poll, () => (Date.now() - ActiveAt.current < 90_000 ? 3000 : 8000));
	useEffect(() => {
		ActiveAt.current = Date.now();
		void MarkRead(Props.Initial.Messages);
	}, []);

	const LoadOlder = async () => {
		if (IsLoadingOlder || !Known.current[0]) return;
		SetIsLoadingOlder(true);
		const Page = await Fetch<ThreadView>(`/messages/${View.Id}/thread?before=${Known.current[0].Id}`);
		SetIsLoadingOlder(false);
		if (!Page) return ShowToast(T("Could not reach Neighborly. Check your connection and try again."), { Kind: "error" });
		SetHasOlder(Page.HasOlder);
		SetMessages((Current) => [...Page.Messages.filter((Item) => !Current.some((Seen) => Seen.Id === Item.Id)).map((Item) => ({ ...Item, CreatedAt: new Date(Item.CreatedAt) })), ...Current]);
	};

	useEffect(() => {
		const View = window.visualViewport;
		if (!View) return;
		const Fit = () => {
			Root.current?.style.setProperty("--view-height", `${View.height}px`);
			Root.current?.style.setProperty("--view-top", `${View.offsetTop}px`);
		};
		Fit();
		View.addEventListener("resize", Fit);
		View.addEventListener("scroll", Fit);
		return () => {
			View.removeEventListener("resize", Fit);
			View.removeEventListener("scroll", Fit);
		};
	}, []);

	const Deliver = async (Item: Outgoing) => {
		SetQueue((All) => [...All.filter((Other) => Other.Id !== Item.Id), { ...Item, Error: null }]);
		const Outcome = await SendMessageAction({ ConversationId: View.Id, Id: Item.Id, Body: Item.Body, MediaId: Item.MediaId }).catch(() => ({ Ok: false as const, Error: T("Not sent. Check your connection.") }));
		if (!Outcome.Ok) return SetQueue((All) => All.map((Other) => (Other.Id === Item.Id ? { ...Other, Error: Outcome.Error } : Other)));
		await Poll();
		await RefreshInbox();
	};
	const Send = (Body: string, MediaId: string | null) => {
		Scroller.current?.scrollTo({ top: 0 });
		void Deliver({ Id: crypto.randomUUID(), Body, MediaId, CreatedAt: new Date(), Error: null });
	};
	const After = async (Work: Promise<{ Ok: boolean }>) => {
		if ((await Work).Ok) await Promise.all([Poll(), RefreshInbox(), RefreshUnread()]);
	};

	const Answer = async (IsAccepted: boolean) => {
		const Outcome = await Run(() => AnswerRequestAction(View.Id, IsAccepted), { Success: IsAccepted ? undefined : T("Request declined.") });
		if (!Outcome.Ok) return;
		Router.replace(IsAccepted ? `/messages/${View.Id}` : "/messages?filter=requests");
		await Promise.all([Poll(), RefreshInbox(), RefreshUnread()]);
	};

	const Items: MenuItem[] = [
		...(Person ? [{ Label: T("View profile"), Icon: <UserRound />, Href: `/u/${Person.Id}` }] : []),
		{ Label: View.IsMuted ? T("Unmute") : T("Mute"), Hint: View.IsMuted ? undefined : T("No alerts from this conversation"), Icon: View.IsMuted ? <Bell /> : <BellOff />, OnSelect: () => After(Run(() => MuteThreadAction(View.Id, !View.IsMuted), { Success: View.IsMuted ? T("Unmuted") : T("Muted") })) },
		{ Label: T("Clear conversation"), Icon: <Eraser />, OnSelect: () => SetAsking("clear") },
		...(Person ? ["divider" as const, { Label: T("Report"), Icon: <Flag />, OnSelect: () => SetTarget({ UserId: Person.Id }) }, View.Closed === "blocked" ? { Label: T("Unblock"), Icon: <Ban />, OnSelect: () => After(Run(() => BlockAction(Person.Id, false), { Success: T("Unblocked") })) } : { Label: T("Block"), Icon: <Ban />, IsDangerous: true, OnSelect: () => SetAsking("block") }] : []),
	];
	const All: Bubble[] = [...Messages, ...Queue.filter((Item) => !Messages.some((Sent) => Sent.Id === Item.Id)).map((Item) => ({ ...Item, IsMine: true, Width: null, Height: null, IsDeleted: false, IsSeen: false, IsSending: !Item.Error }))];
	const LastMine = All.findLast((Item) => Item.IsMine)?.Id;
	const Today = FormatDate(new Date(), "en");
	const Yesterday = FormatDate(new Date(Date.now() - 86_400_000), "en");
	const DayLabel = (Value: Date) => {
		const Day = FormatDate(Value, "en");
		return Day === Today ? T("Today") : Day === Yesterday ? T("Yesterday") : FormatDate(Value, T.Language, { weekday: "long", day: "numeric", month: "long" });
	};

	return (
		<div ref={Root} className="fixed inset-x-0 top-[var(--view-top,0px)] z-40 flex h-[var(--view-height,100dvh)] flex-col bg-canvas lg:static lg:z-auto lg:h-full">
			<header className="flex items-center gap-2 border-b border-line px-2 pt-[env(safe-area-inset-top)] lg:px-5">
				<Link href="/messages" aria-label={T("Back to messages")} className="flex size-11 shrink-0 items-center justify-center rounded-md text-muted hover:bg-hover lg:hidden"><ArrowLeft className="size-5" /></Link>
				<div className="flex h-16 min-w-0 flex-1 items-center gap-3">
					<Avatar Name={Name} Image={Person?.Image} />
					<div className="min-w-0">
						<h2 className="truncate text-base">{Person ? <Link href={`/u/${Person.Id}`} className="hover:underline">{Name}</Link> : Name}</h2>
						{View.IsMuted && <p className="flex items-center gap-1 text-xs text-muted"><BellOff className="size-3" aria-hidden />{T("Muted")}</p>}
					</div>
				</div>
				<Menu Label={T("Conversation options")} Trigger={<Ellipsis />} Items={Items} Width="w-64" />
			</header>
			{View.Subject && <SubjectStrip Subject={View.Subject} />}
			<div ref={Scroller} tabIndex={0} role="log" aria-label={T("Conversation with {name}", { name: Name })} onScroll={(Event) => {
				if (Event.currentTarget.scrollTop > -40) SetHasNew(false);
				if (HasOlder && Older.current && Older.current.getBoundingClientRect().bottom > Event.currentTarget.getBoundingClientRect().top - 200) void LoadOlder();
			}} className="flex min-h-0 flex-1 flex-col-reverse overflow-y-auto overscroll-contain px-4 focus-visible:-outline-offset-2 lg:px-6">
				<div className="mx-auto w-full max-w-3xl py-5">
					{HasOlder ? (
						<div ref={Older} className="mb-4 flex justify-center"><Button Kind="ghost" Size="sm" IsLoading={IsLoadingOlder} onClick={LoadOlder}>{T("Show earlier messages")}</Button></div>
					) : View.Subject?.Kind === "listing" && All.length > 0 ? (
						<p className="mx-auto mb-5 max-w-md text-center text-sm text-muted">{T("Meet in a public place, look before you pay, and never send money in advance.")}</p>
					) : null}
					{All.length === 0 && <p className="py-10 text-center text-muted">{T("No messages here. Anything new will appear below.")}</p>}
					<ol>
						{All.map((Item, Position) => {
							const Before = All[Position - 1];
							const Next = All[Position + 1];
							const IsNewDay = !Before || FormatDate(Before.CreatedAt, "en") !== FormatDate(Item.CreatedAt, "en");
							const Continues = (First?: Bubble, Second?: Bubble) => Boolean(First && Second && First.IsMine === Second.IsMine && Second.CreatedAt.getTime() - First.CreatedAt.getTime() < 300_000);
							const IsLastInGroup = !Continues(Item, Next);
							return (
								<li key={Item.Id} className={Cx(IsNewDay ? "" : Continues(Before, Item) ? "mt-1" : "mt-4")}>
									{IsNewDay && <p className={Cx("mb-4 text-center text-xs font-medium text-muted", Position > 0 && "mt-7")}><time suppressHydrationWarning dateTime={Item.CreatedAt.toISOString()}>{DayLabel(Item.CreatedAt)}</time></p>}
									<div className={Cx("group flex items-center gap-1", Item.IsMine ? "flex-row-reverse" : "")}>
										<div className="max-w-[82%] min-w-0 lg:max-w-[72%]">
											<span className="sr-only">{Item.IsMine ? T("You") : Name}</span>
											{Item.IsDeleted ? (
												<p className="rounded-lg border border-line px-3.5 py-2 text-sm text-muted italic">{T("Message deleted")}</p>
											) : (
												<div className={Cx("overflow-hidden rounded-lg", Item.IsMine ? "bg-brand-soft" : "border border-line bg-surface", Item.IsSending && "opacity-60")}>
													{Item.MediaId && <a href={MediaUrl(Item.MediaId)} target="_blank" rel="noreferrer" className="block"><img src={MediaUrl(Item.MediaId, 480)} width={Item.Width ?? undefined} height={Item.Height ?? undefined} alt={T("Photo from {name}", { name: Item.IsMine ? T("You") : Name })} className="h-auto max-h-80 w-auto max-w-full object-contain" /></a>}
													{Item.Body && <p lang={LangOf(Item.Body, T.Language)} className="px-3.5 py-2 wrap-anywhere whitespace-pre-wrap"><Linked Text={Item.Body} /></p>}
												</div>
											)}
										</div>
										{!Item.IsDeleted && !Item.IsSending && !Item.Error && (
											<div className="opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100 pointer-coarse:opacity-45">
												<Menu Label={T("Message options")} Trigger={<Ellipsis />} Align={Item.IsMine ? "end" : "start"} Side={Position < 3 ? "bottom" : "top"} Items={[
													...(Item.Body ? [{ Label: T("Copy text"), Icon: <Copy />, OnSelect: () => void navigator.clipboard.writeText(Item.Body).then(() => ShowToast(T("Copied."))) }] : []),
													Item.IsMine ? { Label: T("Delete for everyone"), Icon: <Trash2 />, IsDangerous: true, OnSelect: () => SetAsking({ DeleteId: Item.Id }) } : { Label: T("Report"), Icon: <Flag />, OnSelect: () => SetTarget({ MessageId: Item.Id }) },
												]} />
											</div>
										)}
									</div>
									{Item.Error ? (
										<div role="alert" className="mt-1.5 flex flex-wrap items-center justify-end gap-x-3 gap-y-1 text-sm text-danger">
											<span className="flex items-center gap-1.5"><CircleAlert className="size-4 shrink-0" aria-hidden />{Item.Error}</span>
											<button type="button" className="min-h-8 font-medium underline underline-offset-2" onClick={() => void Deliver({ Id: Item.Id, Body: Item.Body, MediaId: Item.MediaId, CreatedAt: Item.CreatedAt, Error: null })}>{T("Try again")}</button>
											<button type="button" className="min-h-8 text-muted underline underline-offset-2" onClick={() => SetQueue((Current) => Current.filter((Other) => Other.Id !== Item.Id))}>{T("Remove")}</button>
										</div>
									) : IsLastInGroup ? (
										<p className={Cx("mt-1 text-xs text-muted", Item.IsMine && "text-right")}>
											{Item.IsSending ? T("Sending") : <time suppressHydrationWarning dateTime={Item.CreatedAt.toISOString()}>{FormatDate(Item.CreatedAt, T.Language, { timeStyle: "short" })}</time>}
											{Item.Id === LastMine && Item.IsSeen && ` · ${T("Seen")}`}
										</p>
									) : null}
								</li>
							);
						})}
					</ol>
				</div>
			</div>
			<div className="relative border-t border-line bg-canvas px-3 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] lg:px-6 lg:pb-5">
				{HasNew && <Button Size="sm" Icon={<ArrowDown />} className="absolute bottom-full left-1/2 mb-3 -translate-x-1/2 shadow-float" onClick={() => Scroller.current?.scrollTo({ top: 0, behavior: "smooth" })}>{T("New messages")}</Button>}
				<div className="mx-auto max-w-3xl">
					{View.Closed ? (
						<div className="flex flex-wrap items-center justify-center gap-3 py-2 text-center text-sm text-muted">
							{View.Closed === "blocked" ? T("You blocked {name}. Neither of you can write.", { name: Name }) : T("This person is no longer on Neighborly.")}
							{View.Closed === "blocked" && <Button Size="sm" onClick={() => After(Run(() => BlockAction(Person!.Id, false), { Success: T("Unblocked") }))}>{T("Unblock")}</Button>}
						</div>
					) : View.State !== "accepted" ? (
						<div className="flex flex-wrap items-center justify-between gap-3 py-1">
							<div className="min-w-0 flex-1 basis-64">
								<p className="font-medium">{T("{name} would like to write to you", { name: Name })}</p>
								<p className="text-sm text-muted">{View.State === "declined" ? T("You declined. {name} was not told and can only see that you have not answered. Accept to write to each other.", { name: Name }) : T("They cannot see whether you read this. If you decline, they are not told.")}</p>
							</div>
							<div className="flex gap-2 max-sm:w-full max-sm:[&>*]:flex-1">
								{View.State === "request" && <Button onClick={() => Answer(false)}>{T("Decline")}</Button>}
								<Button Kind="primary" onClick={() => Answer(true)}>{T("Accept")}</Button>
							</div>
						</div>
					) : (
						<>
							{View.IsPending && <p className="mb-2.5 text-sm text-muted">{T("Waiting for {name} to accept. Until then you can send up to three messages.", { name: Name })}</p>}
							<Composer Id={View.Id} Name={Name} HasPhotos={!View.IsPending} OnSend={Send} />
						</>
					)}
				</div>
			</div>
			<ConfirmDialog IsOpen={Asking === "clear"} OnClose={() => SetAsking(null)} Title={T("Clear this conversation?")} Description={T("The messages disappear for you. {name} keeps their copy.", { name: Name })} ConfirmLabel={T("Clear")} IsDangerous OnConfirm={() => After(Run(() => ClearThreadAction(View.Id), { Success: T("Conversation cleared.") }))} />
			<ConfirmDialog IsOpen={Asking === "block"} OnClose={() => SetAsking(null)} Title={T("Block {name}?", { name: Name })} Description={T("You will not see each other's posts or messages. They are not told. You can undo this in Settings.")} ConfirmLabel={T("Block")} IsDangerous OnConfirm={async () => {
				const Outcome = await Run(() => BlockAction(Person!.Id, true));
				if (Outcome.Ok) ShowToast(T("Blocked"), { Action: { Label: T("Report"), OnSelect: () => SetTarget({ UserId: Person!.Id }) } });
				await After(Promise.resolve(Outcome));
			}} />
			<ConfirmDialog IsOpen={typeof Asking === "object" && Asking !== null} OnClose={() => SetAsking(null)} Title={T("Delete this message?")} Description={T("It disappears for both of you. This cannot be undone.")} ConfirmLabel={T("Delete")} IsDangerous OnConfirm={() => (typeof Asking === "object" && Asking ? After(Run(() => DeleteMessageAction(Asking.DeleteId))) : undefined)} />
			{Target && <ReportDialog Target={Target} Person={View.Closed === "blocked" ? null : Person} Messages={"UserId" in Target ? Messages.filter((Item) => !Item.IsMine && !Item.IsDeleted).slice(-60).reverse().map((Item) => ({ Id: Item.Id, Text: Item.Body || T("Photo"), When: FormatDate(Item.CreatedAt, T.Language, { dateStyle: "medium", timeStyle: "short" }) })) : undefined} IsOpen OnClose={() => SetTarget(null)} />}
		</div>
	);
}

function Linked(Props: { Text: string }) {
	return Props.Text.split(/(https?:\/\/[^\s<>"]+[^\s<>".,;:!?)\]])/g).map((Part, Position) => (Position % 2 === 1 ? <a key={Position} href={Part} target="_blank" rel="noopener noreferrer nofollow ugc" className="wrap-anywhere underline underline-offset-2">{Part}</a> : Part));
}

function SubjectStrip(Props: { Subject: SubjectView }) {
	const T = useT();
	const { Subject } = Props;
	const Icon = { listing: Tag, event: CalendarDays, help: HandHeart, business: Briefcase }[Subject.Kind];
	const Label = { listing: T("Listing"), event: T("Event"), help: T("Help request"), business: T("Business") }[Subject.Kind];
	const Status = Subject.Kind === "listing" && Subject.Status !== "available" ? ListingStatuses[Subject.Status as keyof typeof ListingStatuses] : Subject.Kind === "help" ? HelpStatuses[Subject.Status as keyof typeof HelpStatuses] : null;
	const Details = [Label, Subject.PriceCents !== null && FormatPrice(Subject.PriceCents, T.Language, Subject.Currency), Subject.StartsAt && FormatDate(new Date(Subject.StartsAt), T.Language, { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }), Status && T(Status)].filter(Boolean).join(" · ");
	return (
		<Link href={Subject.Href} className="flex items-center gap-3 border-b border-line bg-surface px-4 py-2 transition-colors hover:bg-hover lg:px-5">
			{Subject.MediaId ? <img src={MediaUrl(Subject.MediaId, 160)} alt="" className="size-10 shrink-0 rounded-md bg-sunken object-cover" /> : <span className="flex size-10 shrink-0 items-center justify-center rounded-md bg-brand-soft text-brand-ink"><Icon className="size-4.5" aria-hidden /></span>}
			<span className="min-w-0 flex-1">
				<span lang={LangOf(Subject.Title, T.Language)} className="block truncate text-sm font-medium">{Subject.Title}</span>
				<span className="block truncate text-xs text-muted">{Details}</span>
			</span>
			<ChevronRight className="size-4 shrink-0 text-muted" aria-hidden />
		</Link>
	);
}

function Composer(Props: { Id: string; Name: string; HasPhotos: boolean; OnSend: (Body: string, MediaId: string | null) => void }) {
	const T = useT();
	const { Upload, Pending } = useUpload();
	const [Body, SetBody] = useState("");
	const [MediaId, SetMediaId] = useState<string | null>(null);
	const Box = useRef<HTMLTextAreaElement>(null);
	useEffect(() => {
		SetBody(Drafts.get(Props.Id) ?? "");
		if (matchMedia("(pointer: fine)").matches) Box.current?.focus();
	}, [Props.Id]);
	const Change = (Next: string) => {
		SetBody(Next);
		Drafts.set(Props.Id, Next);
	};
	const CanSend = (Body.trim().length > 0 || MediaId !== null) && Pending === 0;
	const Submit = (Event?: FormEvent) => {
		Event?.preventDefault();
		if (!CanSend) return;
		Props.OnSend(Body.trim(), MediaId);
		Change("");
		SetMediaId(null);
		Box.current?.focus();
	};
	const Attach = async (Files: FileList | null) => {
		const Images = [...(Files ?? [])].filter((Item) => Item.type.startsWith("image/")).slice(0, 1);
		if (Images.length === 0 || !Props.HasPhotos) return;
		const [Added] = await Upload(Images);
		if (Added) SetMediaId(Added);
	};
	return (
		<form onSubmit={Submit}>
			{(MediaId || Pending > 0) && (
				<div className="relative mb-2.5 inline-block">
					{MediaId ? <img src={MediaUrl(MediaId, 160)} alt={T("Photo to send")} className="size-20 rounded-md bg-sunken object-cover" /> : <span className="flex size-20 items-center justify-center rounded-md bg-sunken text-muted"><LoaderCircle className="size-5 animate-spin" aria-label={T("Uploading")} /></span>}
					{MediaId && <button type="button" aria-label={T("Remove photo")} onClick={() => SetMediaId(null)} className="absolute -top-2 -right-2 flex size-7 items-center justify-center rounded-full bg-ink text-canvas"><X className="size-3.5" /></button>}
				</div>
			)}
			<div className="flex items-end gap-1.5">
				{Props.HasPhotos && (
					<label title={T("Add photo")} className="flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-md text-muted hover:bg-hover hover:text-ink has-focus-visible:outline-2 has-focus-visible:outline-brand">
						<ImagePlus className="size-5" aria-hidden />
						<input type="file" accept="image/*" aria-label={T("Add photo")} className="sr-only" onChange={(Event) => {
							void Attach(Event.target.files);
							Event.target.value = "";
						}} />
					</label>
				)}
				<textarea ref={Box} rows={1} maxLength={4000} value={Body} aria-label={T("Message to {name}", { name: Props.Name })} placeholder={T("Write a message")} onChange={(Event) => Change(Event.target.value)} onPaste={(Event) => void Attach(Event.clipboardData.files)} onKeyDown={(Event) => {
					if (Event.key !== "Enter" || Event.shiftKey || Event.nativeEvent.isComposing || !matchMedia("(pointer: fine)").matches) return;
					Event.preventDefault();
					Submit();
				}} className="field-sizing-content max-h-40 min-h-11 min-w-0 flex-1 resize-none rounded-md border border-line-strong/55 bg-surface px-3.5 py-2.5 leading-normal placeholder:text-muted/80 focus-visible:outline-offset-0" />
				<IconButton type="submit" Label={T("Send")} onMouseDown={(Event) => Event.preventDefault()} disabled={!CanSend} className="size-11 bg-brand text-on-brand hover:bg-brand-hover hover:text-on-brand"><SendHorizontal /></IconButton>
			</div>
		</form>
	);
}
