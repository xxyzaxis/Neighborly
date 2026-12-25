import type { Translate } from "@/i18n";
import type { ListingTypes } from "@/lib/catalog";
import { FormatPrice } from "@/ui/time";

export function PriceLabel(T: Translate, Item: { Type: keyof typeof ListingTypes; PriceCents: number | null; Currency?: string }) {
	const Price = Item.PriceCents === null ? null : FormatPrice(Item.PriceCents, T.Language, Item.Currency);
	if (Item.Type === "free") return T("Free");
	if (Item.Type === "borrow") return T("Free to borrow");
	if (Item.Type === "wanted") return Price ? T("Looking for, up to {price}", { price: Price }) : T("Looking for");
	return Price ?? T("Price by agreement");
}
