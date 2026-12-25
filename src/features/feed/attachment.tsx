"use client";

import { ChevronRight, HandHeart, MapPin, PawPrint, Tag, TriangleAlert } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

import { useT } from "@/i18n/client";
import { HelpCategories, HelpStatuses, IssueStatuses, ListingStatuses, ListingTypes } from "@/lib/catalog";
import { Cx } from "@/ui/cx";
import { Badge, Picture } from "@/ui/display";
import { FormatDate, FormatPrice } from "@/ui/time";

import type { Attachment } from "./types";

export function DateBlock(Props: { Value: Date; Language: "en" | "sk"; className?: string }) {
	return (
		<span aria-hidden className={Cx("flex size-12 shrink-0 flex-col items-center justify-center rounded-md bg-brand-soft text-brand-ink", Props.className)}>
			<span className="text-[11px] leading-none font-medium">{FormatDate(Props.Value, Props.Language, { month: "short" })}</span>
			<span className="mt-0.5 text-lg leading-none font-semibold tabular-nums">{FormatDate(Props.Value, Props.Language, { day: "numeric" }).replace(/\D/g, "")}</span>
		</span>
	);
}

export function AttachmentCard(Props: { Item: Exclude<Attachment, { Kind: "poll" }>; Href: string; Text?: string }) {
	const T = useT();
	const { Item } = Props;
	let Lead: ReactNode;
	let Facts: ReactNode;
	let State: ReactNode = null;
	const IconBox = (Icon: typeof Tag, Tone: string) => <span aria-hidden className={Cx("flex size-12 shrink-0 items-center justify-center rounded-md", Tone)}><Icon className="size-5" /></span>;
	const Image = (MediaId: string) => <Picture MediaId={MediaId} Alt="" Width={160} className="size-16 shrink-0 rounded-md bg-sunken object-cover" />;
	if (Item.Kind === "event") {
		Lead = <DateBlock Value={Item.StartsAt} Language={T.Language} />;
		Facts = [FormatDate(Item.StartsAt, T.Language, { weekday: "short", hour: "numeric", minute: "2-digit" }), Item.Venue, Item.Going > 0 && T.Count(Item.Going, "{n} going", "{n} are going")].filter(Boolean).join(" · ");
		State = Item.IsCancelled ? <Badge Tone="danger">{T("Cancelled")}</Badge> : Item.EndsAt < new Date() ? <Badge>{T("Ended")}</Badge> : null;
	} else if (Item.Kind === "listing") {
		Lead = Item.MediaId ? Image(Item.MediaId) : IconBox(Tag, "bg-clay-soft text-clay");
		Facts = [Item.Type === "free" ? T("Free") : Item.PriceCents !== null ? FormatPrice(Item.PriceCents, T.Language, Item.Currency) : T(ListingTypes[Item.Type]), Item.Area].filter(Boolean).join(" · ");
		State = Item.Status === "available" ? (Item.Type === "sale" || Item.Type === "free" ? null : <Badge Tone="clay">{T(ListingTypes[Item.Type])}</Badge>) : <Badge>{T(ListingStatuses[Item.Status])}</Badge>;
	} else if (Item.Kind === "help") {
		Lead = IconBox(HandHeart, "bg-plum-soft text-plum");
		Facts = [Item.Direction === "offer" ? T("Offering help") : T("Asking for help"), T(HelpCategories[Item.Category] ?? HelpCategories.other), Item.Timing].filter(Boolean).join(" · ");
		State = <Badge Tone={Item.Status === "open" || Item.Status === "responses" ? "plum" : "neutral"}>{T(HelpStatuses[Item.Status])}</Badge>;
	} else if (Item.Kind === "issue") {
		Lead = IconBox(TriangleAlert, "bg-amber-soft text-amber");
		Facts = Item.Location || T("Issue report");
		State = <Badge Tone={Item.Status === "resolved" ? "brand" : Item.Status === "declined" ? "neutral" : "amber"}>{T(IssueStatuses[Item.Status])}</Badge>;
	} else {
		Lead = IconBox(PawPrint, "bg-sky-soft text-sky");
		Facts = Item.Area;
		State = <Badge Tone={Item.IsResolved ? "brand" : "sky"}>{Item.IsResolved ? T("Returned") : Item.IsLost ? T("Lost") : T("Found")}</Badge>;
	}
	return (
		<Link href={Props.Href} className="group flex items-center gap-3 rounded-lg border border-line bg-surface p-2.5 pr-3 transition-colors hover:border-line-strong/60 hover:bg-hover">
			{Lead}
			<span className="min-w-0 flex-1">
				<span className="line-clamp-2 leading-snug font-semibold wrap-anywhere">{Item.Title}</span>
				{Facts && <span className="mt-0.5 flex items-center gap-1 truncate text-sm text-muted">{Item.Kind === "lost" && <MapPin className="size-3.5 shrink-0" aria-hidden />}<span className="truncate">{Facts}</span></span>}
				{Props.Text && (Item.Kind === "help" || Item.Kind === "issue" || Item.Kind === "lost") && <span className="mt-1 line-clamp-2 text-sm wrap-anywhere">{Props.Text}</span>}
				{State && <span className="mt-1.5 flex max-w-full overflow-hidden">{State}</span>}
			</span>
			<ChevronRight className="size-4 shrink-0 text-muted" aria-hidden />
		</Link>
	);
}
