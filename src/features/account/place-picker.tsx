"use client";

import { LocateFixed, MapPin, Search } from "lucide-react";
import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";

import { useT } from "@/i18n/client";
import type { Result } from "@/server/errors";
import type { PlaceOption } from "@/server/services/places";
import { Button } from "@/ui/button";
import { Cx } from "@/ui/cx";
import { useAction } from "@/ui/toast";

import { FindPlaces, LocateMe } from "./actions";

export function DescribePlace(Place: PlaceOption) {
	return [Place.PostalCode, Place.Region && Place.Region !== Place.Name ? Place.Region : ""].filter(Boolean).join(", ");
}

export function PlacePicker(Props: { Label: string; Hint?: string; Value: PlaceOption | null; OnChange: (Place: PlaceOption | null) => void; CanLocate?: boolean; HasAutoFocus?: boolean; IsLabelHidden?: boolean; Error?: string | null; Size?: "md" | "lg"; OnEmpty?: () => void }) {
	const T = useT();
	const Id = useId();
	const { Run, IsWorking } = useAction();
	const [Text, SetText] = useState(Props.Value?.Name ?? "");
	const [Options, SetOptions] = useState<PlaceOption[] | null>(null);
	const [IsOpen, SetIsOpen] = useState(false);
	const [Current, SetCurrent] = useState(0);
	const [Problem, SetProblem] = useState<string | null>(null);
	const [IsLeft, SetIsLeft] = useState(false);
	const Latest = useRef(0);
	const Timer = useRef<ReturnType<typeof setTimeout>>(undefined);
	useEffect(() => () => clearTimeout(Timer.current), []);
	const Type = (Value: string) => {
		SetText(Value);
		SetProblem(null);
		if (Props.Value) Props.OnChange(null);
		clearTimeout(Timer.current);
		const Ticket = ++Latest.current;
		if (Value.trim().length < 2) {
			SetOptions(null);
			SetIsOpen(false);
			if (Value.trim().length === 0) Props.OnEmpty?.();
			return;
		}
		Timer.current = setTimeout(async () => {
			const Outcome = await FindPlaces(Value).catch(() => null);
			if (Ticket !== Latest.current) return;
			if (!Outcome?.Ok) {
				SetProblem(Outcome?.Error ?? T("Could not reach Neighborly. Check your connection and try again."));
				return;
			}
			SetOptions(Outcome.Data);
			SetCurrent(0);
			SetIsOpen(true);
		}, 160);
	};
	const Choose = (Place: PlaceOption) => {
		Latest.current++;
		SetText(Place.Name);
		SetIsOpen(false);
		SetProblem(null);
		Props.OnChange(Place);
	};
	const Leave = () => {
		SetIsOpen(false);
		if (Props.Value || Text.trim().length === 0) return;
		const Fold = (Value: string) => Value.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();
		const Same = Options?.filter((Place) => Fold(Place.Name) === Fold(Text)) ?? [];
		if (Props.CanLocate && Options && (Options.length === 1 || Same.length === 1)) Choose(Same[0] ?? Options[0]!);
		else SetIsLeft(true);
	};
	const OnKeyDown = (Event: KeyboardEvent) => {
		if (!IsOpen && Options && !Props.Value && Event.key === "ArrowDown") {
			Event.preventDefault();
			SetIsOpen(true);
			return;
		}
		if (IsOpen && Event.key === "Escape") {
			Event.stopPropagation();
			Event.preventDefault();
			SetIsOpen(false);
			SetIsLeft(true);
			return;
		}
		if (!IsOpen || !Options?.length) return;
		if (Event.key === "ArrowDown" || Event.key === "ArrowUp") {
			Event.preventDefault();
			SetCurrent((Current + (Event.key === "ArrowDown" ? 1 : -1) + Options.length) % Options.length);
		} else if (Event.key === "Enter") {
			Event.preventDefault();
			Choose(Options[Current]!);
		}
	};
	const Locate = () => {
		SetProblem(null);
		if (!navigator.geolocation) {
			SetProblem(T("This device does not share its location. Search by name instead."));
			return;
		}
		void Run(() => new Promise<Result<null>>((Resolve) => {
			navigator.geolocation.getCurrentPosition(
				(Found) => LocateMe({ Lat: Math.round(Found.coords.latitude * 100) / 100, Lng: Math.round(Found.coords.longitude * 100) / 100 }).then((Outcome) => {
					if (Outcome.Ok) Choose(Outcome.Data);
					else SetProblem(Outcome.Error);
					Resolve({ Ok: true, Data: null });
				}, () => {
					SetProblem(T("Could not reach Neighborly. Check your connection and try again."));
					Resolve({ Ok: true, Data: null });
				}),
				(Failure) => {
					SetProblem(Failure.code === 1 ? T("Location is turned off for Neighborly. That is fine, search by name instead.") : T("We could not find your location. Search by name instead."));
					Resolve({ Ok: true, Data: null });
				},
				{ enableHighAccuracy: false, timeout: 10_000, maximumAge: 600_000 },
			);
		}));
	};
	return (
		<div>
			<label htmlFor={Id} className={Cx("mb-1.5 block text-sm font-medium", Props.IsLabelHidden && "sr-only")}>{Props.Label}</label>
			<div className="relative">
				<Search aria-hidden className={Cx("pointer-events-none absolute top-1/2 left-3.5 size-[18px] -translate-y-1/2", Props.Value ? "text-brand" : "text-muted")} />
				<input
					id={Id}
					role="combobox"
					aria-expanded={IsOpen}
					aria-controls={`${Id}-list`}
					aria-autocomplete="list"
					aria-activedescendant={IsOpen && Options?.length ? `${Id}-${Current}` : undefined}
					aria-invalid={Boolean(Props.Error) || undefined}
					aria-describedby={Problem || Props.Error ? `${Id}-problem` : Props.Hint || (IsLeft && !Props.Value) ? `${Id}-hint` : undefined}
					autoComplete="off"
					autoFocus={Props.HasAutoFocus}
					spellCheck={false}
					enterKeyHint="search"
					value={Text}
					placeholder={T("City, postal code, or neighborhood")}
					onChange={(Event) => Type(Event.target.value)}
					onFocus={() => {
						SetIsLeft(false);
						if (Options && !Props.Value) SetIsOpen(true);
					}}
					onClick={() => {
						if (Options && !Props.Value) SetIsOpen(true);
					}}
					onBlur={Leave}
					onKeyDown={OnKeyDown}
					className={Cx("w-full rounded-md border border-line-strong/55 bg-surface pr-3 pl-10 text-ellipsis placeholder:text-muted/80 hover:border-line-strong focus-visible:outline-offset-0 aria-invalid:border-danger", Props.Size === "lg" ? "h-12 text-base" : "h-10 pointer-coarse:h-11")}
				/>
				{IsOpen && Options && (
					<ul id={`${Id}-list`} role="listbox" aria-label={Props.Label} className="absolute inset-x-0 top-full z-30 mt-1 max-h-80 animate-rise overflow-y-auto rounded-lg border border-line bg-surface p-1 shadow-float">
						{Options.length === 0 && <li className="px-3 py-3 text-sm text-muted">{T("No place matches. Try the nearest town or a postal code.")}</li>}
						{Options.map((Place, Position) => (
							<li key={`${Place.Id}-${Place.Name}`} id={`${Id}-${Position}`} role="option" aria-selected={Position === Current} onPointerDown={(Event) => { Event.preventDefault(); Choose(Place); }} onPointerMove={() => SetCurrent(Position)} className={Cx("flex min-h-11 cursor-pointer items-center gap-3 rounded-sm px-3 py-1.5", Position === Current && "bg-hover")}>
								<MapPin aria-hidden className="size-4 shrink-0 text-muted" />
								<span className="min-w-0"><span className="block truncate font-medium">{Place.Name}</span>{DescribePlace(Place) && <span className="block truncate text-sm text-muted">{DescribePlace(Place)}</span>}</span>
							</li>
						))}
					</ul>
				)}
			</div>
			{Problem || Props.Error ? <p id={`${Id}-problem`} role="alert" className="mt-1.5 text-sm text-danger">{Problem ?? Props.Error}</p> : IsLeft && !Props.Value ? <p id={`${Id}-hint`} role="status" className="mt-1.5 text-sm text-clay">{T("Choose a place from the list.")}</p> : Props.Hint && <p id={`${Id}-hint`} className="mt-1.5 text-sm text-muted">{Props.Hint}</p>}
			{Props.CanLocate && (
				<div className="mt-3">
					<Button Kind="ghost" className="-ml-4" Icon={<LocateFixed />} IsLoading={IsWorking} onClick={Locate}>{T("Use my current location")}</Button>
					<p className="text-sm text-muted">{T("Used once to find the nearest town. We do not store where you are.")}</p>
				</div>
			)}
		</div>
	);
}
