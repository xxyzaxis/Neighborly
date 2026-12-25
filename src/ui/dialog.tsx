"use client";

import { X } from "lucide-react";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";

import { useT } from "@/i18n/client";

import { Button, IconButton } from "./button";
import { Cx } from "./cx";

export function Dialog(Props: { IsOpen: boolean; OnClose: () => void; Title: string; Description?: string; children: ReactNode; Footer?: ReactNode; Size?: "sm" | "md" | "lg" }) {
	const T = useT();
	const Id = useId();
	const Element = useRef<HTMLDialogElement>(null);
	useEffect(() => {
		const Target = Element.current;
		if (!Target) return;
		if (Props.IsOpen && !Target.open) Target.showModal();
		if (!Props.IsOpen && Target.open) Target.close();
		document.documentElement.style.overflow = Props.IsOpen ? "hidden" : "";
		return () => {
			document.documentElement.style.overflow = "";
		};
	}, [Props.IsOpen]);
	return (
		<dialog
			ref={Element}
			aria-labelledby={`${Id}-title`}
			aria-describedby={Props.Description ? `${Id}-description` : undefined}
			onCancel={(Event) => {
				if (Event.target !== Element.current) return;
				Event.preventDefault();
				Props.OnClose();
			}}
			onMouseDown={(Event) => Event.target === Element.current && Props.OnClose()}
			className={Cx(
				"m-0 mt-auto w-full max-w-none overflow-hidden rounded-t-lg border border-line bg-surface p-0 shadow-float open:animate-sheet sm:m-auto sm:rounded-lg sm:open:animate-rise",
				Props.Size === "sm" ? "sm:max-w-sm" : Props.Size === "lg" ? "sm:max-w-2xl" : "sm:max-w-lg",
			)}
		>
			<div role="status" aria-live="polite" data-live-region className="sr-only" />
			{Props.IsOpen && (
				<div className="flex max-h-[92dvh] flex-col sm:max-h-[85dvh]">
					<header className="flex items-start gap-3 border-b border-line px-5 py-3.5">
						<div className="min-w-0 flex-1 pt-1.5">
							<h2 id={`${Id}-title`} className="text-lg">{Props.Title}</h2>
							{Props.Description && <p id={`${Id}-description`} className="mt-1 text-sm text-muted">{Props.Description}</p>}
						</div>
						<IconButton Label={T("Close")} onClick={Props.OnClose} className="-mr-2"><X /></IconButton>
					</header>
					<div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-5">{Props.children}</div>
					{Props.Footer && <footer className="flex justify-end gap-2 border-t border-line px-5 py-3.5 pb-[max(0.875rem,env(safe-area-inset-bottom))]">{Props.Footer}</footer>}
				</div>
			)}
		</dialog>
	);
}

export function ConfirmDialog(Props: { IsOpen: boolean; OnClose: () => void; Title: string; Description: string; ConfirmLabel: string; CancelLabel?: string; IsDangerous?: boolean; OnConfirm: () => Promise<unknown> | void }) {
	const T = useT();
	const [IsWorking, SetIsWorking] = useState(false);
	return (
		<Dialog
			Size="sm"
			IsOpen={Props.IsOpen}
			OnClose={Props.OnClose}
			Title={Props.Title}
			Footer={
				<>
					<Button onClick={Props.OnClose}>{Props.CancelLabel ?? T("Cancel")}</Button>
					<Button
						Kind={Props.IsDangerous ? "danger" : "primary"}
						IsLoading={IsWorking}
						onClick={async () => {
							SetIsWorking(true);
							await Props.OnConfirm();
							SetIsWorking(false);
							Props.OnClose();
						}}
					>
						{Props.ConfirmLabel}
					</Button>
				</>
			}
		>
			<p className="text-muted">{Props.Description}</p>
		</Dialog>
	);
}
