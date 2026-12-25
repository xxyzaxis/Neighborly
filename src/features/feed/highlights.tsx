"use client";

import { Check, ChevronRight, CircleAlert, Megaphone, Pin, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import type { Translate } from "@/i18n";
import { useT } from "@/i18n/client";
import { Button, IconButton, LinkButton } from "@/ui/button";
import { Cx } from "@/ui/cx";
import { useUnread } from "@/ui/shell/unread";
import { Ago } from "@/ui/time";
import { useAction, useToast } from "@/ui/toast";

import { MarkRead, ReadPost, ToggleDismissed } from "./actions";
import { LangFor, PostHref, type PostView } from "./types";

export function ReadMarker(Props: { PostId: string; Version?: string }) {
	const Element = useRef<HTMLSpanElement>(null);
	useEffect(() => {
		let Timer: ReturnType<typeof setTimeout> | undefined;
		const Watcher = new IntersectionObserver(([Entry]) => {
			clearTimeout(Timer);
			if (!Entry?.isIntersecting) return;
			Timer = setTimeout(() => {
				Watcher.disconnect();
				void MarkRead(Props.PostId, false, Props.Version).catch(() => null);
			}, 1500);
		});
		if (Element.current) Watcher.observe(Element.current);
		return () => {
			clearTimeout(Timer);
			Watcher.disconnect();
		};
	}, [Props.PostId, Props.Version]);
	return <span ref={Element} aria-hidden className="block h-px" />;
}

export function AcknowledgeButton(Props: { Post: PostView; OnDone?: () => void; OnChanged?: (Post: PostView) => void }) {
	const T = useT();
	const { Run, IsWorking } = useAction();
	const Router = useRouter();
	const [IsDone, SetIsDone] = useState(Props.Post.IsAcknowledged);
	const { Refresh } = useUnread();
	if (IsDone) return <span className="inline-flex min-h-8 items-center gap-1.5 text-sm font-medium text-brand-ink"><Check className="size-4" aria-hidden />{T("You confirmed reading this")}</span>;
	return <Button Size="sm" Icon={<Check />} IsLoading={IsWorking} onClick={async () => {
		const Outcome = await Run(() => MarkRead(Props.Post.Id, true, Props.Post.Version), { Announce: T("You confirmed reading this") });
		if (!Outcome.Ok && Outcome.Code === "changed") {
			const Fresh = Props.OnChanged && (await ReadPost(Props.Post.Id).catch(() => null));
			if (Fresh?.Ok) Props.OnChanged!(Fresh.Data);
			else Router.refresh();
		}
		if (!Outcome.Ok) return;
		SetIsDone(true);
		void Refresh();
		Props.OnDone?.();
	}}>{T("I have read this")}</Button>;
}

export function Highlights(Props: { Items: PostView[]; HasCommunity: boolean }) {
	const T = useT();
	const ShowToast = useToast();
	const { Run } = useAction();
	const [ReadIds, SetReadIds] = useState<string[]>([]);
	const [GoneIds, SetGoneIds] = useState<string[]>([]);
	const [Fresh, SetFresh] = useState<PostView[]>([]);
	useEffect(() => SetFresh([]), [Props.Items]);
	const Items = Props.Items.map((Item) => Fresh.find((Other) => Other.Id === Item.Id) ?? Item);
	const Shown = Items.filter((Item) => !GoneIds.includes(Item.Id)).slice(0, 4);
	if (Shown.length === 0) return null;
	const IsRead = (Item: PostView) => Item.IsAcknowledged || ReadIds.includes(Item.Id);
	const Lead = Items.find((Item) => Item.Priority !== "normal" && !Item.IsAcknowledged)?.Id;
	const Bring = (Item: PostView) => SetGoneIds((Ids) => Ids.filter((Id) => Id !== Item.Id));
	const Dismiss = async (Item: PostView) => {
		SetGoneIds((Ids) => [...Ids, Item.Id]);
		const Outcome = await Run(() => ToggleDismissed(Item.Id, true));
		if (!Outcome.Ok) return Bring(Item);
		ShowToast(T("Put away. You will find it on the community page."), { Action: { Label: T("Undo"), OnSelect: async () => {
			if ((await Run(() => ToggleDismissed(Item.Id, false))).Ok) Bring(Item);
		} } });
	};
	return (
		<section aria-label={T("Important right now")} className="overflow-hidden rounded-lg border border-line bg-surface">
			<ul className="divide-y divide-line">
				{Shown.map((Item) => Item.Id === Lead && !IsRead(Item)
					? <Urgent key={`${Item.Id}-${Item.Version}`} Item={Item} IsChanged={Fresh.includes(Item)} OnChanged={(Next) => SetFresh((All) => [...All.filter((Other) => Other.Id !== Next.Id), Next])} OnRead={() => SetReadIds((Ids) => [...Ids, Item.Id])} />
					: <Line key={Item.Id} Item={Item} IsRead={IsRead(Item)} HasCommunity={Props.HasCommunity} OnDismiss={Item.Priority === "normal" || IsRead(Item) ? () => void Dismiss(Item) : undefined} />)}
			</ul>
		</section>
	);
}

function KindOf(T: Translate, Item: PostView) {
	return Item.Priority === "urgent" ? T("Urgent") : Item.Priority === "important" ? T("Important") : Item.IsOfficial ? T("Official announcement") : T("Pinned");
}

function Line(Props: { Item: PostView; IsRead: boolean; HasCommunity: boolean; OnDismiss?: () => void }) {
	const T = useT();
	const { Item } = Props;
	const Icon = Props.IsRead ? Check : Item.Priority === "urgent" ? CircleAlert : Item.IsOfficial ? Megaphone : Pin;
	const Tone = Props.IsRead || Item.Priority === "normal" ? "text-muted" : Item.Priority === "urgent" ? "text-danger" : "text-amber";
	return (
		<li className="flex items-center">
			<Link href={PostHref(Item)} className="flex min-h-11 min-w-0 flex-1 items-center gap-3 py-2 pl-4 hover:bg-hover">
				<Icon className={Cx("size-[18px] shrink-0", Tone)} aria-hidden />
				<span className="min-w-0 flex-1 truncate">
					{Props.IsRead ? <span className="sr-only">{T("Read")}: </span> : Item.Priority !== "normal" ? <span className={Cx("font-semibold", Tone)}>{KindOf(T, Item)}: </span> : <span className="sr-only">{KindOf(T, Item)}: </span>}
					<span lang={LangFor(Item, T.Language)} className={Props.IsRead ? undefined : "font-medium"}>{Item.Title || Item.Body.slice(0, 120)}</span>
					{Props.HasCommunity && <span className="text-sm text-muted max-sm:hidden"> · {Item.Community.Name}</span>}
				</span>
				{!Props.OnDismiss && <ChevronRight className="mr-3.5 size-4 shrink-0 text-muted" aria-hidden />}
			</Link>
			{Props.OnDismiss && <IconButton Label={T("Put away: {title}", { title: Item.Title || Item.Body.slice(0, 60) })} className="mr-1" onClick={Props.OnDismiss}><X /></IconButton>}
		</li>
	);
}

function Urgent(Props: { Item: PostView; IsChanged: boolean; OnChanged: (Item: PostView) => void; OnRead: () => void }) {
	const T = useT();
	const { Item } = Props;
	const Text = useRef<HTMLParagraphElement>(null);
	const [IsWhole, SetIsWhole] = useState(false);
	useEffect(() => SetIsWhole(!Text.current || Text.current.scrollHeight <= Text.current.clientHeight + 1), [Item.Body]);
	const Href = PostHref(Item);
	const IsUrgent = Item.Priority === "urgent";
	const Icon = IsUrgent ? CircleAlert : Megaphone;
	return (
		<li className={Cx("px-4 py-3", IsUrgent ? "bg-danger-soft" : "bg-amber-soft")}>
			{Item.IsOfficial && IsWhole && <ReadMarker PostId={Item.Id} Version={Item.Version} />}
			<div className="flex gap-3">
				<Icon className={Cx("mt-0.5 size-5 shrink-0", IsUrgent ? "text-danger" : "text-amber")} aria-hidden />
				<div className="min-w-0 flex-1">
					<p className="flex flex-wrap items-center gap-x-1.5 text-sm">
						<span className={Cx("font-semibold", IsUrgent ? "text-danger" : "text-amber")}>{KindOf(T, Item)}</span>
						<span className="text-ink/75"><span aria-hidden>· </span>{Item.Community.Name}<span aria-hidden> · </span><Ago Value={Item.PublishAt} Language={T.Language} /></span>
					</p>
					{Props.IsChanged && <p role="status" className="mt-1 text-sm font-medium">{T("This notice has changed. This is the new text.")}</p>}
					<h2 lang={LangFor(Item, T.Language)} className="mt-0.5 text-base leading-snug wrap-anywhere"><Link href={Href} className="hover:underline">{Item.Title || Item.Body.slice(0, 120)}</Link></h2>
					{Item.Title && Item.Body && <p ref={Text} lang={LangFor(Item, T.Language)} className="mt-1 line-clamp-2 wrap-anywhere text-ink/85 sm:line-clamp-3">{Item.Body}</p>}
					<div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1.5">{!IsWhole ? <LinkButton Size="sm" href={Href}>{T("Read all of it")}</LinkButton> : <>{Item.IsOfficial && <AcknowledgeButton Post={Item} OnDone={Props.OnRead} OnChanged={Props.OnChanged} />}<Link href={Href} className="inline-flex min-h-8 items-center text-sm font-medium hover:underline pointer-coarse:min-h-11">{T("Details")}</Link></>}</div>
				</div>
			</div>
		</li>
	);
}
