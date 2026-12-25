import Link from "next/link";

import { SaveButton } from "@/features/feed/save-button";
import { DetectLanguage } from "@/features/feed/text";
import type { Translate } from "@/i18n";
import { ListingConditions, ListingTypes } from "@/lib/catalog";
import type { ListingCard } from "@/server/services/listings";
import { Cx } from "@/ui/cx";
import { Badge, Picture } from "@/ui/display";
import { Ago, FormatDate } from "@/ui/time";

import { ListingIcons } from "./icons";
import { DayToDate, PriceText, StatusText } from "./labels";

type Look = { T: Translate; Item: ListingCard; ShowCommunity?: boolean; IsEager?: boolean };

function Cover(Props: Look & { className?: string; Width: 480 | 960; HasLabel?: boolean }) {
	const Icon = ListingIcons[Props.Item.Category as keyof typeof ListingIcons] ?? ListingIcons.other;
	if (Props.Item.CoverId) return <Picture MediaId={Props.Item.CoverId} Alt="" Width={Props.Width} Sizes="(max-width: 640px) 50vw, 280px" IsEager={Props.IsEager} className={Cx("size-full object-cover", Props.className)} />;
	return <span aria-hidden className="flex size-full flex-col items-center justify-center gap-2 text-line-strong"><Icon className="size-9 stroke-[1.3]" />{Props.HasLabel && <span className="text-sm font-medium text-muted">{Props.T(ListingTypes[Props.Item.Type])}</span>}</span>;
}

function State(Props: Look) {
	const { T, Item } = Props;
	if (Item.OutUntil) return <Badge Tone="amber">{T("Out until {date}", { date: FormatDate(DayToDate(Item.OutUntil), T.Language, { day: "numeric", month: "short" }) })}</Badge>;
	if (Item.Status !== "available") return <Badge Tone={Item.Status === "reserved" ? "amber" : "neutral"}>{StatusText(T, Item.Type, Item.Status)}</Badge>;
	return null;
}

export function ListingTile(Props: Look) {
	const { T, Item } = Props;
	const IsClosed = ["sold", "given_away", "expired"].includes(Item.Status);
	return (
		<article className="group relative">
			<div className={Cx("relative aspect-square overflow-hidden rounded-lg bg-sunken sm:aspect-[4/3]", IsClosed && "opacity-60")}>
				<Cover {...Props} Width={480} HasLabel />
				<span className="absolute top-2 left-2 flex flex-wrap gap-1"><State {...Props} /></span>
			</div>
			<div className="mt-2 flex items-start gap-1">
				<div className="min-w-0 flex-1">
					<p className={Cx("font-semibold", Item.Type === "free" && "text-brand-ink", Item.Type === "wanted" && "text-clay")}>{PriceText(T, Item)}</p>
					<h3 lang={DetectLanguage(Item.Title, T.Language)} className="line-clamp-2 text-base font-normal tracking-normal text-pretty"><Link href={`/market/${Item.Id}`} className="after:absolute after:inset-0 after:rounded-lg group-hover:underline group-hover:underline-offset-2">{Item.Title}</Link></h3>
					<p className="mt-0.5 truncate text-sm text-muted"><Ago Value={Item.CreatedAt} Language={T.Language} /> · {Props.ShowCommunity ? Item.CommunityName : Item.Area || Item.CommunityName}</p>
				</div>
				<div className="relative z-10 -mr-1.5"><SaveButton Target={{ ListingId: Item.Id }} IsSaved={Item.IsSaved} IsIconOnly /></div>
			</div>
		</article>
	);
}

export function ListingLine(Props: Look) {
	const { T, Item } = Props;
	const Facts = [T(ListingTypes[Item.Type]), Item.Condition && T(ListingConditions[Item.Condition]), Item.Area || Item.CommunityName].filter(Boolean);
	return (
		<article className="group relative flex items-center gap-4 py-3">
			<div className="size-20 shrink-0 overflow-hidden rounded-md bg-sunken"><Cover {...Props} Width={480} /></div>
			<div className="min-w-0 flex-1">
				<h3 lang={DetectLanguage(Item.Title, T.Language)} className="truncate text-base font-medium tracking-normal"><Link href={`/market/${Item.Id}`} className="after:absolute after:inset-0 group-hover:underline group-hover:underline-offset-2">{Item.Title}</Link></h3>
				<p className="truncate text-sm text-muted">{Facts.join(" · ")}</p>
				<p className="mt-1 flex flex-wrap items-center gap-2 text-sm text-muted"><Ago Value={Item.CreatedAt} Language={T.Language} /><State {...Props} /></p>
			</div>
			<p className={Cx("max-w-28 shrink-0 text-right font-semibold sm:max-w-44", Item.Type === "free" && "text-brand-ink", Item.Type === "wanted" && "text-clay")}>{PriceText(T, Item)}</p>
			<div className="relative z-10"><SaveButton Target={{ ListingId: Item.Id }} IsSaved={Item.IsSaved} IsIconOnly /></div>
		</article>
	);
}
