"use client";

import { ChevronDown, Map as MapIcon } from "lucide-react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";

import { LangOf } from "@/features/feed/text";
import { useT } from "@/i18n/client";
import { Cx } from "@/ui/cx";

import { KindIcon, KindLabels } from "./kinds";

export type MapPoint = { Id: string; Kind: "event" | "listing" | "business" | "issue" | "help" | "community"; Lat: number; Lng: number; Title: string; Subtitle?: string; Href: string; MediaId?: string | null; IsApproximate?: boolean };
export type MapViewProps = { Points: MapPoint[]; Center?: { Lat: number; Lng: number; Zoom?: number }; className?: string; OnPick?: (Position: { Lat: number; Lng: number }) => void; Picked?: { Lat: number; Lng: number } | null; IsFull?: boolean };

const Canvas = dynamic(() => import("./map-canvas"), { ssr: false, loading: () => <Waiting /> });

function Waiting() {
	const T = useT();
	return <div role="status" className="flex h-full items-center justify-center gap-2 text-sm text-muted"><MapIcon className="size-4" aria-hidden />{T("Loading the map")}</div>;
}

export function MapView(Props: MapViewProps) {
	const T = useT();
	const Frame = useRef<HTMLDivElement>(null);
	const [IsShown, SetIsShown] = useState(false);
	useEffect(() => {
		const Watcher = new IntersectionObserver((Entries) => Entries.some((Entry) => Entry.isIntersecting) && SetIsShown(true), { rootMargin: "200px" });
		Watcher.observe(Frame.current!);
		return () => Watcher.disconnect();
	}, []);
	return (
		<div>
			<div ref={Frame} className={Cx("relative isolate overflow-hidden rounded-lg border border-line bg-sunken", Props.className ?? "h-72")}>{IsShown ? <Canvas {...Props} /> : <Waiting />}</div>
			{!Props.IsFull && Props.Points.length > 1 && (
				<details className="group mt-1">
					<summary className="inline-flex min-h-9 list-none items-center gap-1 rounded-sm text-sm font-medium text-muted hover:text-ink pointer-coarse:min-h-11 [&::-webkit-details-marker]:hidden">
						{T("Show as a list")}
						<ChevronDown className="size-4 transition-transform group-open:rotate-180" aria-hidden />
					</summary>
					<ul className="divide-y divide-line">
						{Props.Points.map((Point) => (
							<li key={Point.Id}>
								<Link href={Point.Href} className="flex min-h-12 items-center gap-3 py-2 hover:text-brand-ink">
									<KindIcon Kind={Point.Kind} />
									<span className="min-w-0"><span lang={LangOf(Point.Title, T.Language)} className="block truncate font-medium">{Point.Title}</span><span className="block truncate text-sm text-muted">{Point.Subtitle || T(KindLabels[Point.Kind])}</span></span>
								</Link>
							</li>
						))}
					</ul>
				</details>
			)}
		</div>
	);
}
