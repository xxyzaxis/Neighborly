"use client";

import { Search } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";

import { PlacePicker } from "@/features/account/place-picker";
import { useT } from "@/i18n/client";
import { CommunityKinds } from "@/lib/catalog";
import type { PlaceOption } from "@/server/services/places";
import { Field, Input, Select } from "@/ui/form";

export function CommunitySearch(Props: { Query: string; Kind: string; Place: PlaceOption | null }) {
	const T = useT();
	const Router = useRouter();
	const [IsPending, Start] = useTransition();
	const [Query, SetQuery] = useState(Props.Query);
	const [Place, SetPlace] = useState(Props.Place);
	const Timer = useRef<ReturnType<typeof setTimeout>>(undefined);
	useEffect(() => () => clearTimeout(Timer.current), []);
	const Go = (Next: { Query: string; Kind: string; PlaceId: string | null }, Delay = 0) => {
		clearTimeout(Timer.current);
		Timer.current = setTimeout(() => {
			const Search = new URLSearchParams();
			if (Next.Query.trim()) Search.set("q", Next.Query.trim());
			if (Next.Kind) Search.set("kind", Next.Kind);
			if (Next.PlaceId) Search.set("place", Next.PlaceId);
			Start(() => Router.replace(`/communities?${Search}#find`, { scroll: false }));
		}, Delay);
	};
	return (
		<form role="search" aria-busy={IsPending} onSubmit={(Event) => { Event.preventDefault(); Go({ Query, Kind: Props.Kind, PlaceId: Place?.Id ?? null }); }} className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_10rem]">
			<Field Label={T("Name")}>
				<span className="relative">
					<Search className="pointer-events-none absolute top-1/2 left-3.5 size-[18px] -translate-y-1/2 text-muted" aria-hidden />
					<Input type="search" value={Query} placeholder={T("Street, building, or interest")} className="pl-10" onChange={(Event) => { SetQuery(Event.target.value); Go({ Query: Event.target.value, Kind: Props.Kind, PlaceId: Place?.Id ?? null }, 300); }} />
				</span>
			</Field>
			<PlacePicker Label={T("Near")} Value={Place} OnChange={(Next) => { SetPlace(Next); if (Next) Go({ Query, Kind: Props.Kind, PlaceId: Next.Id }); }} />
			<Field Label={T("Kind")}>
				<Select value={Props.Kind} onChange={(Event) => Go({ Query, Kind: Event.target.value, PlaceId: Place?.Id ?? null })}>
					<option value="">{T("All kinds")}</option>
					{Object.entries(CommunityKinds).map(([Key, Label]) => <option key={Key} value={Key}>{T(Label)}</option>)}
				</Select>
			</Field>
		</form>
	);
}
