import { CalendarDays, HandHeart, Store, Tag, TriangleAlert, Users } from "lucide-react";

import { Cx } from "@/ui/cx";

import type { MapPoint } from "./map-view";

export const KindLabels: Record<MapPoint["Kind"], string> = { event: "Event", listing: "Marketplace", business: "Business", issue: "Issue report", help: "Help", community: "Community" };
export const KindTones: Record<MapPoint["Kind"], string> = { event: "bg-plum text-canvas", listing: "bg-amber text-canvas", business: "bg-sky text-canvas", issue: "bg-clay text-canvas", help: "bg-brand text-on-brand", community: "bg-brand text-on-brand" };
const Soft: Record<MapPoint["Kind"], string> = { event: "bg-plum-soft text-plum", listing: "bg-amber-soft text-amber", business: "bg-sky-soft text-sky", issue: "bg-clay-soft text-clay", help: "bg-brand-soft text-brand-ink", community: "bg-brand-soft text-brand-ink" };
export const KindIcons = { event: CalendarDays, listing: Tag, business: Store, issue: TriangleAlert, help: HandHeart, community: Users };

export function KindIcon(Props: { Kind: MapPoint["Kind"]; className?: string }) {
	const Icon = KindIcons[Props.Kind];
	return <span aria-hidden className={Cx("flex size-10 shrink-0 items-center justify-center rounded-md [&_svg]:size-[18px]", Soft[Props.Kind], Props.className)}><Icon /></span>;
}
