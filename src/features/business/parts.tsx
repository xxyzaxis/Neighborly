import { Baby, Dumbbell, Info, GraduationCap, PawPrint, Plug, Scissors, ShoppingBasket, Star, Stethoscope, Store, UtensilsCrossed, Wrench, Droplets } from "lucide-react";
import Link from "next/link";

import { LangOf } from "@/features/feed/text";
import type { Translate } from "@/i18n";
import { BusinessCategories } from "@/lib/catalog";
import { ClaimsOfficial } from "@/lib/official";
import { AddDays, DayAsDate } from "@/lib/zoned";
import type { BusinessRow } from "@/server/services/businesses";
import { Cx } from "@/ui/cx";
import { Badge, Picture, VerifiedMark } from "@/ui/display";
import { FormatClock, FormatDate, FormatPrice } from "@/ui/time";

import { DayNames, OpenStatus, type HourException, type Hours } from "./hours";

export type CategoryKey = keyof typeof BusinessCategories;
export const CategoryIcons = { food: UtensilsCrossed, grocery: ShoppingBasket, repair: Wrench, plumbing: Droplets, electrical: Plug, hair: Scissors, fitness: Dumbbell, pets: PawPrint, health: Stethoscope, education: GraduationCap, childcare: Baby, other: Store } as const;
const Tones = ["bg-brand-soft text-brand-ink", "bg-clay-soft text-clay", "bg-sky-soft text-sky", "bg-plum-soft text-plum", "bg-amber-soft text-amber"];

export function CategoryLabel(Category: string) {
	return BusinessCategories[Category as CategoryKey] ?? "Other services";
}

export function BusinessImage(Props: { MediaId: string | null; Category: string; className?: string; Width?: 160 | 480 }) {
	if (Props.MediaId) return <Picture MediaId={Props.MediaId} Alt="" Width={Props.Width ?? 480} className={Cx("shrink-0 bg-sunken object-cover", Props.className)} />;
	const Icon = CategoryIcons[Props.Category as CategoryKey] ?? Store;
	return <span aria-hidden className={Cx("flex shrink-0 items-center justify-center [&_svg]:size-6", Tones[Object.keys(CategoryIcons).indexOf(Props.Category) % Tones.length] ?? Tones[0], Props.className)}><Icon strokeWidth={1.6} /></span>;
}

export function Stars(Props: { Rating: number; Label: string; Size?: "sm" | "md" }) {
	return (
		<span role="img" aria-label={Props.Label} className="inline-flex gap-0.5">
			{[1, 2, 3, 4, 5].map((Step) => <Star key={Step} className={Cx(Props.Size === "md" ? "size-5" : "size-4", Step <= Math.round(Props.Rating) ? "fill-amber text-amber" : "text-line-strong/50")} />)}
		</span>
	);
}

export function RatingText(Props: { Sum: number; Count: number; T: Translate; className?: string }) {
	const { T } = Props;
	if (Props.Count === 0) return <span className={Cx("text-muted", Props.className)}>{T("No reviews yet")}</span>;
	const Average = (Props.Sum / Props.Count).toLocaleString(T.Language === "sk" ? "sk-SK" : "en-US", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
	return (
		<span className={Cx("inline-flex items-center gap-1 whitespace-nowrap", Props.className)}>
			<Star className="size-3.5 fill-amber text-amber" aria-hidden />
			<span className="font-medium text-ink"><span className="sr-only">{T("Rating")} </span>{Average}</span>
			<span className="text-muted"><span aria-hidden>({Props.Count})</span><span className="sr-only">{T.Count(Props.Count, "{n} review", "{n} reviews")}</span></span>
		</span>
	);
}

export function OpenText(Props: { Hours: Hours; Exceptions: HourException[]; T: Translate; className?: string }) {
	const { T } = Props;
	const Status = OpenStatus(Props.Hours, new Date(), undefined, Props.Exceptions);
	if (!Status.IsKnown) return null;
	if (Status.IsOpen) return <span className={Cx("font-medium text-brand-ink", Props.className)}>{Status.Until === "24:00" || Status.Until === "00:00" ? T("Open until midnight") : T("Open until {time}", { time: FormatClock(Status.Until!, T.Language) })}</span>;
	const Next = !Status.NextTime ? "" : Status.NextDate === Status.Date ? T("opens at {time}", { time: FormatClock(Status.NextTime, T.Language) }) : Status.NextDate === AddDays(Status.Date, 1) ?  T("opens tomorrow at {time}", { time: FormatClock(Status.NextTime, T.Language) }) : Status.NextDate! > AddDays(Status.Date, 6) ? T("opens on {date}", { date: FormatDate(DayAsDate(Status.NextDate!), T.Language, { day: "numeric", month: "long" }) }) : T(`opens ${DayNames[Status.NextDay!]} at {time}`, { time: FormatClock(Status.NextTime, T.Language) });
	return <span className={Cx("text-muted", Props.className)}>{Next ? `${T("Closed")}, ${Next}` : T("Closed")}</span>;
}

export function FormatDistance(Km: number, T: Translate) {
	if (Km < 1) return T("{n} m away", { n: Math.max(50, Math.round((Km * 1000) / 50) * 50) });
	return T("{n} km away", { n: Km.toLocaleString(T.Language === "sk" ? "sk-SK" : "en-US", { maximumFractionDigits: Km < 10 ? 1 : 0 }) });
}

export function PriceLabelText(Label: string, T: Translate) {
	const Amount = /^(?:€\s*)?(\d{1,6})(?:[.,](\d{1,2}))?(?:\s*(?:€|eur|euro?s?))?$/i.exec(Label.trim());
	return Amount ? FormatPrice(Number(Amount[1]) * 100 + Number((Amount[2] ?? "").padEnd(2, "0")), T.Language) : Label;
}

export function OfficialNote(Props: { Texts: string[]; T: Translate; className?: string }) {
	return ClaimsOfficial(...Props.Texts) ? <Badge className={Props.className}><Info aria-hidden />{Props.T("Not an official notice")}</Badge> : null;
}

export function BusinessItem(Props: { Item: BusinessRow; T: Translate; IsFeatured?: boolean }) {
	const { Item, T } = Props;
	const Place = Item.Address || Item.ServiceArea;
	return (
		<article className="group relative flex gap-4 py-4">
			<BusinessImage MediaId={Item.CoverId ?? Item.LogoId} Category={Item.Category} className="h-[min(5rem,22vw)] w-[min(6rem,26vw)] rounded-md sm:h-24 sm:w-36" />
			<div className="min-w-0 flex-1">
				<div className="flex items-start gap-2">
					<h2 className="min-w-0 flex-1 text-base wrap-anywhere sm:text-lg"><Link href={`/directory/${Item.Slug}`} className="after:absolute after:inset-0 group-hover:underline group-hover:underline-offset-2">{Item.Name}</Link>{Item.IsVerified && <> <VerifiedMark Label={T("Verified business")} /></>}</h2>
					{Props.IsFeatured && <Badge Tone="amber">{T("Sponsored")}</Badge>}
				</div>
				<p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-sm"><RatingText Sum={Item.RatingSum} Count={Item.RatingCount} T={T} /><span className="min-w-0 wrap-anywhere text-muted">{T(CategoryLabel(Item.Category))}</span></p>
				<p className="mt-0.5 flex flex-wrap gap-x-2 text-sm"><OpenText Hours={Item.Hours} Exceptions={Item.HourExceptions} T={T} /><span className="min-w-0 truncate text-muted">{[Place, Item.Km !== null ? FormatDistance(Item.Km, T) : null].filter(Boolean).join(", ")}</span></p>
				<OfficialNote Texts={[Item.Description]} T={T} className="mt-1.5 max-sm:hidden" />
				{Item.Description && <p lang={LangOf(Item.Description, T.Language)} className="mt-1.5 line-clamp-1 text-sm text-muted max-sm:hidden">{Item.Description}</p>}
			</div>
		</article>
	);
}
