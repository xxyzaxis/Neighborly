"use client";

import { CircleAlert, CircleCheck, X } from "lucide-react";
import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from "react";

import { useT } from "@/i18n/client";
import type { Result } from "@/server/errors";

type Toast = { Id: number; Text: string; Kind: "success" | "error"; Action?: { Label: string; OnSelect: () => void } };
type Show = (Text: string, Options?: { Kind?: Toast["Kind"]; Action?: Toast["Action"] }) => void;
const Context = createContext<Show>(() => {});

export function Announce(Text: string) {
	setTimeout(() => {
		const Region = [...document.querySelectorAll<HTMLElement>("dialog[open] [data-live-region]")].at(-1) ?? document.querySelector<HTMLElement>("body > [data-live-region]");
		if (!Region) return;
		Region.textContent = "";
		setTimeout(() => {
			Region.textContent = Text;
		}, 80);
	}, 150);
}

function KeepFocus() {
	const Origin = document.activeElement;
	if (!(Origin instanceof HTMLElement) || Origin === document.body) return () => {};
	const Path: HTMLElement[] = [];
	for (let Current: HTMLElement | null = Origin; Current && Current !== document.body; Current = Current.parentElement) Path.push(Current);
	const Restore = () => {
		if (document.activeElement && document.activeElement !== document.body) return;
		const Target = Path.find((Item) => Item.isConnected && Item.checkVisibility());
		if (!Target) return;
		if (Target !== Origin && !Target.hasAttribute("tabindex")) {
			Target.tabIndex = -1;
			Target.dataset.holdsFocus = "";
		}
		Target.focus({ preventScroll: true });
	};
	return () => [60, 400, 1200].forEach((Delay) => setTimeout(Restore, Delay));
}

export function FocusProblem(Scope: ParentNode) {
	setTimeout(() => {
		const Target = [...Scope.querySelectorAll<HTMLElement>("[aria-invalid=true], [data-problem]")].find((Item) => Item.checkVisibility());
		if (!Target) return;
		const Field = Target.matches("input, textarea, select, button, [tabindex]") ? Target : Target.querySelector<HTMLElement>("input, textarea, select, button, [tabindex]");
		Field?.focus();
		Field?.scrollIntoView({ block: "nearest" });
	}, 50);
}

export function ToastProvider(Props: { children: ReactNode }) {
	const T = useT();
	const [Toasts, SetToasts] = useState<Toast[]>([]);
	const NextId = useRef(1);
	const Dismiss = (Id: number) => SetToasts((All) => All.filter((Item) => Item.Id !== Id));
	const ShowToast = useCallback<Show>((Text, Options) => {
		Announce(Text);
		const Id = NextId.current++;
		SetToasts((All) => [...All.slice(-2), { Id, Text, Kind: Options?.Kind ?? "success", Action: Options?.Action }]);
		setTimeout(() => Dismiss(Id), Options?.Action || Options?.Kind === "error" ? 8000 : 4500);
	}, []);
	return (
		<Context value={ShowToast}>
			{Props.children}
			<div popover="manual" ref={(Element) => { if (Element && Toasts.length > 0 && !Element.matches(":popover-open")) Element.showPopover(); }} className="pointer-events-none fixed inset-x-0 top-auto bottom-[calc(var(--bottom-bar)+1rem)] m-auto mb-0 flex w-full max-w-md flex-col gap-2 overflow-visible bg-transparent px-4 lg:bottom-6">
				{Toasts.map((Item) => (
					<div key={Item.Id} className="pointer-events-auto flex animate-rise items-center gap-3 rounded-md bg-ink py-2 pr-2 pl-3.5 text-sm text-canvas shadow-float">
						{Item.Kind === "error" ? <CircleAlert className="size-4 shrink-0" aria-hidden /> : <CircleCheck className="size-4 shrink-0" aria-hidden />}
						<span className="min-w-0 flex-1 py-1">{Item.Text}</span>
						{Item.Action && <button type="button" className="min-h-8 rounded-sm px-2 font-semibold underline underline-offset-2" onClick={() => { Item.Action!.OnSelect(); Dismiss(Item.Id); }}>{Item.Action.Label}</button>}
						<button type="button" aria-label={T("Dismiss")} className="flex size-8 items-center justify-center rounded-sm opacity-75 hover:opacity-100" onClick={() => Dismiss(Item.Id)}><X className="size-4" /></button>
					</div>
				))}
			</div>
			<div role="status" aria-live="polite" data-live-region className="sr-only" />
		</Context>
	);
}

export function useToast() {
	return useContext(Context);
}

export function useAction() {
	const T = useT();
	const ShowToast = useToast();
	const [IsWorking, SetIsWorking] = useState(false);
	const [Failure, SetFailure] = useState<{ Error: string; Field?: string } | null>(null);
	const Run = async <Data,>(Work: () => Promise<Result<Data>>, Options?: { Success?: string; Announce?: string; IsInline?: boolean }): Promise<Result<Data>> => {
		const Scope = document.activeElement?.closest("form, dialog[open]") ?? document;
		const Restore = KeepFocus();
		SetIsWorking(true);
		SetFailure(null);
		const Outcome = await Work().catch((Caught): Result<Data> => {
			if (typeof Caught?.digest === "string" && Caught.digest.startsWith("NEXT_")) throw Caught;
			return { Ok: false, Error: T("Could not reach Neighborly. Check your connection and try again."), Code: "network" };
		});
		SetIsWorking(false);
		if (!Outcome.Ok) {
			SetFailure({ Error: Outcome.Error, Field: Outcome.Field });
			if (!Options?.IsInline) ShowToast(Outcome.Error, { Kind: "error" });
			if (Outcome.Field || Options?.IsInline) FocusProblem(Scope);
		} else if (Options?.Success) ShowToast(Options.Success);
		else if (Options?.Announce) Announce(Options.Announce);
		Restore();
		return Outcome;
	};
	return { Run, IsWorking, Failure, ErrorFor: (Name: string) => (Failure?.Field === Name ? Failure.Error : null) };
}
