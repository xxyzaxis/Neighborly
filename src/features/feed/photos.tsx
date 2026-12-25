"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { useState } from "react";

import { useT } from "@/i18n/client";
import { IconButton } from "@/ui/button";
import { Cx } from "@/ui/cx";
import { Dialog } from "@/ui/dialog";
import { Picture } from "@/ui/display";

export function Photos(Props: { Items: { Id: string; Alt: string; Width: number; Height: number }[]; IsPreview?: boolean }) {
	const T = useT();
	const [Shown, SetShown] = useState<number | null>(null);
	const { Items } = Props;
	if (Items.length === 0) return null;
	const AltOf = (Position: number) => Items[Position]!.Alt || T("Photo {n} of {total}", { n: Position + 1, total: Items.length });
	const Only = Items.length === 1 ? Items[0]! : null;
	const Move = (Step: number) => SetShown((Current) => ((Current ?? 0) + Step + Items.length) % Items.length);
	return (
		<>
			<div className={Cx("grid gap-1 overflow-hidden rounded-lg", Items.length > 1 && "grid-cols-2")}>
				{Items.slice(0, 4).map((Item, Position) => (
					<button
						key={Item.Id}
						type="button"
						disabled={Props.IsPreview}
						aria-label={T("Open photo {n}", { n: Position + 1 })}
						onClick={() => SetShown(Position)}
						style={Only ? { aspectRatio: Math.min(2, Math.max(0.8, Only.Width / Only.Height)) } : undefined}
						className={Cx("relative w-full overflow-hidden bg-sunken", Only ? "max-h-[460px]" : Items.length === 3 && Position === 0 ? "row-span-2" : "aspect-[4/3]")}
					>
						<Picture MediaId={Item.Id} Alt={AltOf(Position)} Sizes={Only ? "(max-width: 700px) 100vw, 640px" : "(max-width: 700px) 50vw, 320px"} className="absolute inset-0 size-full object-cover" />
						{Position === 3 && Items.length > 4 && <span className="absolute inset-0 flex items-center justify-center bg-ink/55 text-xl font-semibold text-canvas">+{Items.length - 4}</span>}
					</button>
				))}
			</div>
			<Dialog IsOpen={Shown !== null} OnClose={() => SetShown(null)} Size="lg" Title={T("Photo {n} of {total}", { n: (Shown ?? 0) + 1, total: Items.length })}>
				{Shown !== null && (
					<div onKeyDown={(Event) => { if (Items.length > 1 && Event.key === "ArrowRight") Move(1); if (Items.length > 1 && Event.key === "ArrowLeft") Move(-1); }}>
						<Picture MediaId={Items[Shown]!.Id} Alt={AltOf(Shown)} Width={1600} IsEager className="mx-auto max-h-[62dvh] w-auto max-w-full rounded-md" />
						{Items.length > 1 && <div className="mt-3 flex justify-center gap-2"><IconButton Label={T("Previous photo")} onClick={() => Move(-1)}><ChevronLeft /></IconButton><IconButton Label={T("Next photo")} onClick={() => Move(1)}><ChevronRight /></IconButton></div>}
					</div>
				)}
			</Dialog>
		</>
	);
}
