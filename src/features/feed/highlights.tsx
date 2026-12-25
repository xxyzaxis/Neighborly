"use client";

import { Check, CircleAlert, Megaphone, Pin } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";

import { useT } from "@/i18n/client";
import { Button } from "@/ui/button";
import { Cx } from "@/ui/cx";
import { Ago } from "@/ui/time";
import { useAction } from "@/ui/toast";

import { MarkRead } from "./actions";
import { PostHref, type PostView } from "./types";

export function ReadMarker(Props: { PostId: string }) {
	const Element = useRef<HTMLSpanElement>(null);
	useEffect(() => {
		let Timer: ReturnType<typeof setTimeout> | undefined;
		const Watcher = new IntersectionObserver(([Entry]) => {
			clearTimeout(Timer);
			if (!Entry?.isIntersecting) return;
			Timer = setTimeout(() => {
				Watcher.disconnect();
				void MarkRead(Props.PostId, false).catch(() => null);
			}, 1500);
		});
		if (Element.current) Watcher.observe(Element.current);
		return () => {
			clearTimeout(Timer);
			Watcher.disconnect();
		};
	}, [Props.PostId]);
	return <span ref={Element} aria-hidden className="block h-px" />;
}

export function AcknowledgeButton(Props: { Post: PostView; OnDone?: () => void }) {
	const T = useT();
	const { Run, IsWorking } = useAction();
	const [IsDone, SetIsDone] = useState(Props.Post.IsAcknowledged);
	if (IsDone) return <span className="inline-flex min-h-8 items-center gap-1.5 text-sm font-medium text-brand-ink"><Check className="size-4" aria-hidden />{T("You confirmed reading this")}</span>;
	return <Button Size="sm" Icon={<Check />} IsLoading={IsWorking} onClick={async () => {
		const Outcome = await Run(() => MarkRead(Props.Post.Id, true));
		if (!Outcome.Ok) return;
		SetIsDone(true);
		Props.OnDone?.();
	}}>{T("I have read this")}</Button>;
}

export function Highlights(Props: { Items: PostView[]; HasCommunity: boolean }) {
	const T = useT();
	if (Props.Items.length === 0) return null;
	return (
		<section aria-label={T("Important right now")} className="overflow-hidden rounded-lg border border-line bg-surface">
			<ul className="divide-y divide-line">
				{Props.Items.map((Item) => <Highlight key={Item.Id} Item={Item} HasCommunity={Props.HasCommunity} />)}
			</ul>
		</section>
	);
}

function Highlight(Props: { Item: PostView; HasCommunity: boolean }) {
	const T = useT();
	const { Item } = Props;
	const [IsRead, SetIsRead] = useState(Item.IsAcknowledged);
	const Href = PostHref(Item);
	const Tone = IsRead ? "neutral" : Item.Priority === "urgent" ? "danger" : Item.Priority === "important" ? "amber" : "neutral";
	const Icon = Item.Priority === "urgent" ? CircleAlert : Item.IsOfficial ? Megaphone : Pin;
	const Kind = Item.Priority === "urgent" ? T("Urgent") : Item.Priority === "important" ? T("Important") : Item.IsOfficial ? T("Official announcement") : T("Pinned");
	return (
		<li className={Cx("px-4 py-3.5", Tone === "danger" && "bg-danger-soft", Tone === "amber" && "bg-amber-soft")}>
			{Item.IsOfficial && <ReadMarker PostId={Item.Id} />}
			<div className="flex gap-3">
				<Icon className={Cx("mt-0.5 size-5 shrink-0", Tone === "danger" ? "text-danger" : Tone === "amber" ? "text-amber" : "text-brand")} aria-hidden />
				<div className="min-w-0 flex-1">
					<p className="flex flex-wrap items-center gap-x-1.5 text-sm">
						<span className={Cx("font-semibold", Tone === "danger" ? "text-danger" : Tone === "amber" ? "text-amber" : "text-brand-ink")}>{Kind}</span>
						<span className="text-ink/75"><span aria-hidden>· </span>{Item.IsOfficial || Props.HasCommunity ? Item.Community.Name : (Item.Author?.Name ?? T("Former member"))}<span aria-hidden> · </span><Ago Value={Item.PublishAt} Language={T.Language} /></span>
					</p>
					<h2 className="mt-0.5 text-base leading-snug"><Link href={Href} className="hover:underline">{Item.Title || Item.Body.slice(0, 120)}</Link></h2>
					{!IsRead && Item.Title && Item.Body && <p className={Cx("mt-1 wrap-anywhere text-ink/85", Item.Priority === "urgent" ? "line-clamp-3" : Item.Priority === "important" ? "line-clamp-2" : "line-clamp-2 max-sm:hidden")}>{Item.Body}</p>}
					{Item.IsOfficial && Item.Priority !== "normal" && !IsRead && <div className="mt-2.5 flex flex-wrap items-center gap-3"><AcknowledgeButton Post={Item} OnDone={() => SetIsRead(true)} /><Link href={Href} className="inline-flex min-h-8 items-center text-sm font-medium hover:underline">{T("Details")}</Link></div>}
				</div>
			</div>
		</li>
	);
}
