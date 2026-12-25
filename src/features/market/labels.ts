import type { Translate } from "@/i18n";
import { ListingStatuses, type ListingTypes } from "@/lib/catalog";
import { FormatPrice } from "@/ui/time";

type Type = keyof typeof ListingTypes;
type Status = keyof typeof ListingStatuses;

export function PriceText(T: Translate, Item: { Type: Type; PriceCents: number | null; PriceNote: string }) {
	const Price = Item.PriceCents === null ? null : FormatPrice(Item.PriceCents, T.Language);
	if (Item.Type === "free") return T("Free");
	if (Item.Type === "borrow") return T("Free to borrow");
	if (Item.Type === "wanted") return Price ? T("Up to {price}", { price: Price }) : T("Wanted");
	if (Item.Type === "service") return [Price, Item.PriceNote].filter(Boolean).join(" ") || T("Price by agreement");
	return Price ?? T("Price by agreement");
}

export function StatusText(T: Translate, Type: Type, Status: Status) {
	if (Type === "wanted" && Status === "sold") return T("Found it");
	if (Type === "wanted" && Status === "available") return T("Still looking");
	if (Type === "borrow" && Status === "reserved") return T("Paused");
	if (Type === "service" && Status === "reserved") return T("Fully booked");
	return T(ListingStatuses[Status]);
}

export function MakeHref(Path: string, Values: Record<string, string | undefined | null>) {
	const Query = new URLSearchParams(Object.entries(Values).filter((Entry): Entry is [string, string] => Boolean(Entry[1])));
	return Query.size > 0 ? `${Path}?${Query}` : Path;
}

export function DayToDate(Day: string) {
	return new Date(`${Day}T12:00:00Z`);
}
