"use client";

import { X } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode } from "react";

import { useT } from "@/i18n/client";
import { IconButton } from "@/ui/button";
import { useAction } from "@/ui/toast";

import { HideNews, HideSponsorship, RecordImpression, RecordNewsView, RecordSponsoredClick } from "./actions";

export function SponsoredFrame(Props: { Id: string; NewsFrom?: { Id: string; Name: string }; Href: string; Why: string; children: ReactNode }) {
	const T = useT();
	const Label = Props.NewsFrom ? T("From a local business") : T("Sponsored");
	const Frame = useRef<HTMLElement>(null);
	const [IsHidden, SetIsHidden] = useState(false);
	const { Run } = useAction();
	useEffect(() => {
		if (!Frame.current) return;
		const Watcher = new IntersectionObserver((Entries) => {
			if (!Entries.some((Entry) => Entry.isIntersecting)) return;
			Watcher.disconnect();
			void (Props.NewsFrom ? RecordNewsView(Props.Id) : RecordImpression(Props.Id));
		}, { threshold: 0.5 });
		Watcher.observe(Frame.current);
		return () => Watcher.disconnect();
	}, [Props.Id]);
	if (IsHidden) return null;
	return (
		<aside ref={Frame} aria-label={Label} className="rounded-lg border border-line bg-surface">
			<div className="flex items-center justify-between py-1 pr-1.5 pl-4">
				<details className="relative text-xs text-muted">
					<summary className="flex min-h-9 list-none items-center gap-1.5 pointer-coarse:min-h-11 [&::-webkit-details-marker]:hidden"><span className="font-semibold">{Label}</span><span className="underline underline-offset-2">{T("Why am I seeing this?")}</span></summary>
					<p className="pb-2 text-sm">{Props.Why}</p>
				</details>
				<IconButton Label={T("Hide this")} className="self-start" onClick={async () => {
					const Outcome = Props.NewsFrom ? await Run(() => HideNews(Props.NewsFrom!.Id), { Success: T("Hidden. You will not see news from {name} here again.", { name: Props.NewsFrom.Name }) }) : await Run(() => HideSponsorship(Props.Id), { Success: T("Hidden. You will not see this one again.") });
					if (Outcome.Ok) SetIsHidden(true);
				}}><X /></IconButton>
			</div>
			<Link href={Props.Href} rel="sponsored" onClick={() => void (!Props.NewsFrom && RecordSponsoredClick(Props.Id))} className="flex gap-3 rounded-b-lg px-4 pb-4 hover:bg-hover">{Props.children}</Link>
		</aside>
	);
}
