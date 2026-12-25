"use client";

import { ChevronLeft, ChevronRight, X } from "lucide-react";
import { useRef, useState, type KeyboardEvent } from "react";

import { useT } from "@/i18n/client";
import { Cx } from "@/ui/cx";
import { MediaUrl, Picture } from "@/ui/display";

export function Gallery(Props: { Images: { Id: string; Width: number | null; Height: number | null; Alt?: string }[]; Title: string; Shape?: "wide" | "tall" }) {
	const T = useT();
	const Track = useRef<HTMLUListElement>(null);
	const Full = useRef<HTMLDialogElement>(null);
	const [Current, SetCurrent] = useState(0);
	const [IsFull, SetIsFull] = useState(false);
	const Count = Props.Images.length;
	const Go = (Next: number) => {
		const Target = Math.max(0, Math.min(Count - 1, Next));
		SetCurrent(Target);
		Track.current?.scrollTo({ left: Target * Track.current.clientWidth, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
	};
	const OnKeyDown = (Event: KeyboardEvent) => {
		if (Event.key !== "ArrowLeft" && Event.key !== "ArrowRight") return;
		Event.preventDefault();
		Go(Current + (Event.key === "ArrowRight" ? 1 : -1));
	};
	const Describe = (Position: number) => Props.Images[Position]?.Alt || (Count > 1 ? T("{title}, photo {n} of {total}", { title: Props.Title, n: Position + 1, total: Count }) : Props.Title);
	const Arrows = Count > 1 && (
		<>
			<button type="button" aria-label={T("Previous photo")} disabled={Current === 0} onClick={() => Go(Current - 1)} className="absolute top-1/2 left-3 hidden size-10 -translate-y-1/2 items-center justify-center rounded-full bg-surface/95 text-ink shadow-float disabled:hidden sm:flex"><ChevronLeft className="size-5" /></button>
			<button type="button" aria-label={T("Next photo")} disabled={Current === Count - 1} onClick={() => Go(Current + 1)} className="absolute top-1/2 right-3 hidden size-10 -translate-y-1/2 items-center justify-center rounded-full bg-surface/95 text-ink shadow-float disabled:hidden sm:flex"><ChevronRight className="size-5" /></button>
		</>
	);
	return (
		<div role="group" aria-roledescription={T("photo gallery")} aria-label={Props.Title} onKeyDown={OnKeyDown}>
			<div className="relative">
				<ul ref={Track} onScroll={(Event) => SetCurrent(Math.round(Event.currentTarget.scrollLeft / Math.max(1, Event.currentTarget.clientWidth)))} className={Cx("flex snap-x snap-mandatory overflow-x-auto overscroll-x-contain rounded-lg bg-sunken [scrollbar-width:none]", Props.Shape === "tall" ? "aspect-[4/5]" : "aspect-[4/3]")}>
					{Props.Images.map((Image, Position) => (
						<li key={Image.Id} className="size-full shrink-0 snap-center">
							<button type="button" tabIndex={Position === Current ? 0 : -1} aria-label={T("Open photo {n} full size", { n: Position + 1 })} onClick={() => { SetIsFull(true); Full.current?.showModal(); }} className="size-full cursor-zoom-in focus-visible:outline-offset-[-4px]">
								<Picture MediaId={Image.Id} Alt={Describe(Position)} Width={960} Sizes="(max-width: 1024px) 100vw, 680px" IsEager={Position === 0} className={Cx("size-full", (Image.Height ?? 1) > (Image.Width ?? 1) && Props.Shape !== "tall" ? "object-contain" : "object-cover")} />
							</button>
						</li>
					))}
				</ul>
				{Arrows}
				{Count > 1 && <span aria-live="polite" className="absolute right-3 bottom-3 rounded-sm bg-ink/75 px-2 py-0.5 text-xs font-medium text-canvas tabular-nums">{Current + 1} / {Count}</span>}
			</div>
			{Count > 1 && (
				<ul className="mt-2 hidden gap-2 overflow-x-auto p-0.5 sm:flex">
					{Props.Images.map((Image, Position) => (
						<li key={Image.Id}>
							<button type="button" aria-label={T("Show photo {n}", { n: Position + 1 })} aria-current={Position === Current} onClick={() => Go(Position)} className={Cx("block size-16 overflow-hidden rounded-md border-2 transition-opacity", Position === Current ? "border-brand" : "border-transparent opacity-70 hover:opacity-100")}><img src={MediaUrl(Image.Id, 160)} alt="" className="size-full object-cover" /></button>
						</li>
					))}
				</ul>
			)}
			<dialog ref={Full} aria-label={Props.Title} onClose={() => SetIsFull(false)} onClick={(Event) => Event.target === Event.currentTarget && Full.current?.close()} className="m-0 size-full max-h-none max-w-none bg-transparent p-0 backdrop:bg-black/90">
				{IsFull && Props.Images[Current] && (
					<div className="relative flex size-full items-center justify-center p-4 sm:p-10" onClick={(Event) => Event.target === Event.currentTarget && Full.current?.close()}>
						<img src={MediaUrl(Props.Images[Current].Id, 1600)} alt={Describe(Current)} className="max-h-full max-w-full rounded-md object-contain" />
						<button type="button" autoFocus aria-label={T("Close")} onClick={() => Full.current?.close()} className="absolute top-[max(1rem,env(safe-area-inset-top))] right-4 flex size-11 items-center justify-center rounded-full bg-surface text-ink"><X className="size-5" /></button>
						{Current > 0 && <button type="button" aria-label={T("Previous photo")} onClick={() => Go(Current - 1)} className="absolute top-1/2 left-4 flex size-11 -translate-y-1/2 items-center justify-center rounded-full bg-surface text-ink"><ChevronLeft className="size-5" /></button>}
						{Current < Count - 1 && <button type="button" aria-label={T("Next photo")} onClick={() => Go(Current + 1)} className="absolute top-1/2 right-4 flex size-11 -translate-y-1/2 items-center justify-center rounded-full bg-surface text-ink"><ChevronRight className="size-5" /></button>}
					</div>
				)}
			</dialog>
		</div>
	);
}
