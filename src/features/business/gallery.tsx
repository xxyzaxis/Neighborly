"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { useState } from "react";

import { useT } from "@/i18n/client";
import { IconButton } from "@/ui/button";
import { Cx } from "@/ui/cx";
import { Dialog } from "@/ui/dialog";
import { Picture } from "@/ui/display";

export function Gallery(Props: { Photos: { Id: string; Alt: string }[]; Name: string; IsSmall?: boolean }) {
	const T = useT();
	const [Shown, SetShown] = useState<number | null>(null);
	if (Props.Photos.length === 0) return null;
	const Total = Props.Photos.length;
	const Current = Shown === null ? null : Props.Photos[Shown]!;
	const Describe = (Position: number) => Props.Photos[Position]!.Alt || T("{name}, photo {n}", { name: Props.Name, n: Position + 1 });
	const Step = (By: number) => SetShown((Position) => ((Position ?? 0) + By + Total) % Total);
	return (
		<>
			<ul className={Cx(Props.IsSmall ? "flex flex-wrap gap-2" : "grid grid-cols-3 gap-2 sm:grid-cols-4")}>
				{Props.Photos.map((Photo, Position) => (
					<li key={Photo.Id}>
						<button type="button" aria-label={T("Open {photo}", { photo: Describe(Position) })} onClick={() => SetShown(Position)} className={Cx("block overflow-hidden rounded-md", !Props.IsSmall && "w-full")}>
							<Picture MediaId={Photo.Id} Alt="" Width={Props.IsSmall ? 160 : 480} className={Cx("bg-sunken object-cover transition-opacity hover:opacity-90", Props.IsSmall ? "size-20" : "aspect-square w-full")} />
						</button>
					</li>
				))}
			</ul>
			<Dialog IsOpen={Current !== null} OnClose={() => SetShown(null)} Title={Shown === null ? "" : T("Photo {n} of {total}", { n: Shown + 1, total: Total })} Size="lg">
				{Current && (
					<div onKeyDown={(Event) => { if (Event.key === "ArrowRight") Step(1); if (Event.key === "ArrowLeft") Step(-1); }}>
						<Picture MediaId={Current.Id} Alt={Describe(Shown!)} IsEager className="max-h-[62dvh] w-full rounded-md bg-sunken object-contain" />
						{Total > 1 && <div className="mt-3 flex justify-center gap-2"><IconButton Label={T("Previous photo")} onClick={() => Step(-1)}><ChevronLeft /></IconButton><IconButton Label={T("Next photo")} onClick={() => Step(1)}><ChevronRight /></IconButton></div>}
					</div>
				)}
			</Dialog>
		</>
	);
}
