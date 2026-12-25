"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";

import { PlacePicker } from "@/features/account/place-picker";
import { useT } from "@/i18n/client";
import type { PlaceOption } from "@/server/services/places";
import { Cx } from "@/ui/cx";

export function PlaceSearch(Props: { Label: string; Value?: PlaceOption | null; Kind?: string; IsLabelHidden?: boolean; CanClear?: boolean }) {
	const T = useT();
	const Router = useRouter();
	const [IsLoading, Start] = useTransition();
	const Go = (Place: PlaceOption | null) => {
		if (!Place) return;
		const Query = new URLSearchParams({ place: Place.Id, ...(Props.Kind ? { kind: Props.Kind } : {}) });
		Start(() => Router.push(`/explore?${Query}`));
	};
	return <div className={Cx(IsLoading && "opacity-60")} aria-busy={IsLoading}><PlacePicker key={Props.Value?.Id ?? "none"} Label={Props.Label} IsLabelHidden={Props.IsLabelHidden} Value={Props.Value ?? null} OnChange={Go} OnEmpty={Props.CanClear && Props.Value ? () => Start(() => Router.push(Props.Kind ? `/explore?kind=${Props.Kind}` : "/explore")) : undefined} Size="lg" /><span className="sr-only" role="status">{IsLoading ? T("Loading") : ""}</span></div>;
}
