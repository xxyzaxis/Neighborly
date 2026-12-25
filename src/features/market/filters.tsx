"use client";

import { LayoutGrid, List, Search, SlidersHorizontal, X } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useState, useTransition, type FormEvent } from "react";

import { useT } from "@/i18n/client";
import { ListingCategories, ListingConditions } from "@/lib/catalog";
import { Button } from "@/ui/button";
import { Cx } from "@/ui/cx";
import { Dialog } from "@/ui/dialog";
import { Checkbox, Field, Input, Select } from "@/ui/form";

export function useFilters() {
	const Router = useRouter();
	const Path = usePathname();
	const Current = useSearchParams();
	const [IsPending, StartTransition] = useTransition();
	const Change = (Values: Record<string, string | null>) => {
		const Next = new URLSearchParams(Current);
		for (const [Name, Value] of Object.entries({ page: null, ...Values })) {
			if (Value) Next.set(Name, Value);
			else Next.delete(Name);
		}
		StartTransition(() => Router.replace(Next.size > 0 ? `${Path}?${Next}` : Path, { scroll: false }));
	};
	return { Current, Change, IsPending };
}

export function SearchBox(Props: { Label: string; className?: string }) {
	const T = useT();
	const { Current, Change } = useFilters();
	const Submit = (Event: FormEvent<HTMLFormElement>) => {
		Event.preventDefault();
		Change({ q: String(new FormData(Event.currentTarget).get("q")).trim() || null });
	};
	return (
		<form role="search" key={Current.get("q")} onSubmit={Submit} className={Cx("relative", Props.className)}>
			<Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted" aria-hidden />
			<Input name="q" type="search" enterKeyHint="search" maxLength={80} defaultValue={Current.get("q") ?? ""} aria-label={Props.Label} placeholder={Props.Label} className="pr-10 pl-9 [&::-webkit-search-cancel-button]:hidden" />
			{Current.get("q") && <button type="button" aria-label={T("Clear search")} onClick={() => Change({ q: null })} className="absolute top-1/2 right-1 flex size-8 -translate-y-1/2 items-center justify-center rounded-sm text-muted hover:text-ink"><X className="size-4" /></button>}
		</form>
	);
}

function Fields(Props: { HasOthers: boolean }) {
	const T = useT();
	const { Current, Change } = useFilters();
	const Commit = (Name: string, Value: string) => {
		const Clean = Value.replace(",", ".").replace(/[^\d.]/g, "");
		if (Clean !== (Current.get(Name) ?? "")) Change({ [Name]: Clean || null });
	};
	const Category = Current.get("category");
	return (
		<div className="space-y-6">
			<fieldset>
				<legend className="mb-1 text-sm font-semibold">{T("Category")}</legend>
				<ul className="-mx-2">
					{[["", T("Everything")] as const, ...Object.entries(ListingCategories).map(([Key, Label]) => [Key, T(Label)] as const)].map(([Key, Label]) => (
						<li key={Key}><button type="button" aria-pressed={(Category ?? "") === Key} onClick={() => Change({ category: Key || null })} className={Cx("flex min-h-8 w-full items-center rounded-sm px-2 text-left text-sm transition-colors pointer-coarse:min-h-11", (Category ?? "") === Key ? "bg-brand-soft font-medium text-brand-ink" : "text-muted hover:bg-hover hover:text-ink")}>{Label}</button></li>
					))}
				</ul>
			</fieldset>
			<fieldset>
				<legend className="mb-2 text-sm font-semibold">{T("Price in euros")}</legend>
				<div className="flex items-center gap-2" key={`${Current.get("min")}-${Current.get("max")}`}>
					<Input inputMode="decimal" aria-label={T("Lowest price")} placeholder={T("From")} defaultValue={Current.get("min") ?? ""} onBlur={(Event) => Commit("min", Event.target.value)} onKeyDown={(Event) => Event.key === "Enter" && Commit("min", Event.currentTarget.value)} />
					<span aria-hidden className="text-muted">–</span>
					<Input inputMode="decimal" aria-label={T("Highest price")} placeholder={T("To")} defaultValue={Current.get("max") ?? ""} onBlur={(Event) => Commit("max", Event.target.value)} onKeyDown={(Event) => Event.key === "Enter" && Commit("max", Event.currentTarget.value)} />
				</div>
			</fieldset>
			<Field Label={T("Condition")}>
				<Select value={Current.get("condition") ?? ""} onChange={(Event) => Change({ condition: Event.target.value || null })}>
					<option value="">{T("Any condition")}</option>
					{Object.entries(ListingConditions).map(([Key, Label]) => <option key={Key} value={Key}>{T(Label)}</option>)}
				</Select>
			</Field>
			<div>
				<Checkbox Label={T("Only saved")} checked={Current.get("saved") === "1"} onChange={(Event) => Change({ saved: Event.target.checked ? "1" : null })} />
				{Props.HasOthers && <Checkbox Label={T("Include my other communities")} checked={Current.get("near") === "1"} onChange={(Event) => Change({ near: Event.target.checked ? "1" : null })} />}
			</div>
		</div>
	);
}

function Active(Current: { get: (Name: string) => string | null }) {
	return ["category", "min", "max", "condition", "saved", "near"].filter((Name) => Current.get(Name));
}

export function FilterRail(Props: { HasOthers: boolean }) {
	const T = useT();
	const { Current, Change } = useFilters();
	const Chosen = Active(Current);
	return (
		<aside aria-label={T("Filters")} className="hidden w-48 shrink-0 lg:block">
			<Fields HasOthers={Props.HasOthers} />
			{Chosen.length > 0 && <Button Kind="ghost" Size="sm" className="mt-3 -ml-3" onClick={() => Change(Object.fromEntries(Chosen.map((Name) => [Name, null])))}>{T("Clear filters")}</Button>}
		</aside>
	);
}

export function MarketToolbar(Props: { Total: number; HasOthers: boolean }) {
	const T = useT();
	const { Current, Change, IsPending } = useFilters();
	const [IsOpen, SetIsOpen] = useState(false);
	const IsList = Current.get("view") === "list";
	const Chosen = Active(Current);
	return (
		<div className="flex flex-wrap items-center gap-2 py-2 sm:py-3">
			<p role="status" className={Cx("min-w-0 flex-1 whitespace-nowrap text-sm text-muted transition-opacity max-[379px]:basis-full", IsPending && "opacity-50")}>{T.Count(Props.Total, "{n} listing", "{n} listings")}</p>
			<Button Size="sm" Icon={<SlidersHorizontal />} className="lg:hidden" onClick={() => SetIsOpen(true)}>{Chosen.length > 0 ? T("Filters ({n})", { n: Chosen.length }) : T("Filters")}</Button>
			<Select aria-label={T("Sort by")} value={Current.get("sort") ?? ""} onChange={(Event) => Change({ sort: Event.target.value || null })} className="w-36 text-sm [&_select]:h-8 pointer-coarse:[&_select]:h-11">
				<option value="">{T("Newest")}</option>
				<option value="price_low">{T("Lowest price")}</option>
				<option value="price_high">{T("Highest price")}</option>
			</Select>
			<div role="group" aria-label={T("View")} className="hidden rounded-md border border-line bg-surface p-0.5 sm:flex">
				{[{ Label: T("Grid"), Icon: LayoutGrid, Value: null }, { Label: T("List"), Icon: List, Value: "list" }].map((Option) => (
					<button key={Option.Label} type="button" aria-label={Option.Label} title={Option.Label} aria-pressed={IsList === Boolean(Option.Value)} onClick={() => Change({ view: Option.Value })} className={Cx("flex size-[26px] items-center justify-center rounded-sm pointer-coarse:size-10", IsList === Boolean(Option.Value) ? "bg-brand-soft text-brand-ink" : "text-muted hover:text-ink")}><Option.Icon className="size-4" /></button>
				))}
			</div>
			<Dialog
				IsOpen={IsOpen}
				OnClose={() => SetIsOpen(false)}
				Title={T("Filters")}
				Footer={
					<>
						{Chosen.length > 0 && <Button onClick={() => Change(Object.fromEntries(Chosen.map((Name) => [Name, null])))}>{T("Clear filters")}</Button>}
						<Button Kind="primary" onClick={() => SetIsOpen(false)}>{T.Count(Props.Total, "Show {n} listing", "Show {n} listings")}</Button>
					</>
				}
			>
				<Fields HasOthers={Props.HasOthers} />
			</Dialog>
		</div>
	);
}
