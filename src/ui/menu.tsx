"use client";

import Link from "next/link";
import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";

import { Cx } from "./cx";

export type MenuItem = { Label: string; Icon?: ReactNode; Href?: string; OnSelect?: () => void; IsDangerous?: boolean; IsDisabled?: boolean; IsChecked?: boolean; Hint?: string } | "divider";

export function Menu(Props: { Label: string; Trigger: ReactNode; TriggerClass?: string; Items: MenuItem[]; Align?: "start" | "end"; Width?: string; Side?: "top" | "bottom" }) {
	const Id = useId();
	const [IsOpen, SetIsOpen] = useState(false);
	const Root = useRef<HTMLDivElement>(null);
	const Trigger = useRef<HTMLButtonElement>(null);
	const Entries = () => [...(Root.current?.querySelectorAll<HTMLElement>("[role^=menuitem]:not([aria-disabled=true])") ?? [])];
	useEffect(() => {
		if (!IsOpen) return;
		Entries()[0]?.focus();
		const Outside = (Event: PointerEvent) => !Root.current?.contains(Event.target as Node) && SetIsOpen(false);
		document.addEventListener("pointerdown", Outside);
		return () => document.removeEventListener("pointerdown", Outside);
	}, [IsOpen]);
	const Close = () => {
		SetIsOpen(false);
		Trigger.current?.focus();
	};
	const OnKeyDown = (Event: KeyboardEvent) => {
		if (!IsOpen) return;
		const All = Entries();
		const Current = All.indexOf(document.activeElement as HTMLElement);
		if (Event.key === "Escape") {
			Event.stopPropagation();
			Event.preventDefault();
			Close();
		} else if (Event.key === "Tab") SetIsOpen(false);
		else if (["ArrowDown", "ArrowUp", "Home", "End"].includes(Event.key)) {
			Event.preventDefault();
			const Next = Event.key === "Home" ? 0 : Event.key === "End" ? All.length - 1 : (Current + (Event.key === "ArrowDown" ? 1 : -1) + All.length) % All.length;
			All[Next]?.focus();
		}
	};
	return (
		<div ref={Root} className="relative" onKeyDown={OnKeyDown}>
			<button ref={Trigger} type="button" aria-label={Props.Label} aria-haspopup="menu" aria-expanded={IsOpen} aria-controls={IsOpen ? Id : undefined} onClick={() => SetIsOpen(!IsOpen)} className={Props.TriggerClass ?? "inline-flex size-9 items-center justify-center rounded-md text-muted transition-colors hover:bg-hover hover:text-ink pointer-coarse:size-11 [&_svg]:size-[18px]"}>
				{Props.Trigger}
			</button>
			{IsOpen && (
				<div id={Id} role="menu" aria-label={Props.Label} className={Cx("absolute z-40 max-h-[70dvh] max-w-[calc(100vw-2rem)] animate-rise overflow-y-auto rounded-lg border border-line bg-surface p-1 shadow-float", Props.Width ?? "min-w-52", Props.Side === "top" ? "bottom-full mb-1" : "top-full mt-1", Props.Align === "start" ? "left-0" : "right-0")}>
					{Props.Items.map((Item, Position) => {
						if (Item === "divider") return <div key={Position} role="separator" className="my-1 border-t border-line" />;
						const Shared = {
							tabIndex: -1,
							role: Item.IsChecked === undefined ? "menuitem" : "menuitemradio",
							"aria-checked": Item.IsChecked,
							"aria-disabled": Item.IsDisabled,
							className: Cx("flex min-h-9 w-full items-center gap-2.5 rounded-sm px-2.5 py-1.5 text-left text-sm outline-none hover:bg-hover focus:bg-hover focus-visible:outline-none pointer-coarse:min-h-11 [&_svg]:size-4 [&_svg]:shrink-0", Item.IsDangerous && "text-danger", Item.IsDisabled && "opacity-50", Item.IsChecked && "font-medium text-brand-ink"),
						};
						const Content = (
							<>
								{Item.Icon}
								<span className="min-w-0 flex-1 truncate">
									{Item.Label}
									{Item.Hint && <span className="block truncate text-xs font-normal text-muted">{Item.Hint}</span>}
								</span>
							</>
						);
						if (Item.Href) return <Link key={Position} href={Item.Href} {...Shared} onClick={() => SetIsOpen(false)}>{Content}</Link>;
						return (
							<button key={Position} type="button" {...Shared} onClick={() => {
								if (Item.IsDisabled) return;
								Close();
								Item.OnSelect?.();
							}}>
								{Content}
							</button>
						);
					})}
				</div>
			)}
		</div>
	);
}
