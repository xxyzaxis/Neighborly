"use client";

import { useState } from "react";

import { useT } from "@/i18n/client";
import { Cx } from "@/ui/cx";
import { FormatDate } from "@/ui/time";

type Day = { Day: string; Views: number; Contacts: number; Clicks: number };

export function ViewsChart(Props: { Days: Day[] }) {
	const T = useT();
	const [Shown, SetShown] = useState<number | null>(null);
	const Highest = Math.max(4, ...Props.Days.map((Item) => Item.Views));
	const Name = (Item: Day) => FormatDate(new Date(`${Item.Day}T12:00:00Z`), T.Language, { day: "numeric", month: "short" });
	const Current = Shown === null ? null : Props.Days[Shown]!;
	return (
		<figure>
			<figcaption className="mb-3 flex flex-wrap items-baseline justify-between gap-2"><span className="font-medium">{T("Page views per day")}</span><span aria-live="polite" className="min-h-5 text-sm text-muted tabular-nums">{Current ? `${Name(Current)}: ${T.Count(Current.Views, "{n} view", "{n} views")}` : T("Last 30 days")}</span></figcaption>
			<div className="flex h-40 items-end border-b border-line" onPointerLeave={() => SetShown(null)}>
				{Props.Days.map((Item, Position) => (
					<div key={Item.Day} onPointerEnter={() => SetShown(Position)} onPointerDown={() => SetShown(Position)} className="flex h-full min-w-0 flex-1 items-end px-px">
						<span className={Cx("w-full rounded-t-[3px] bg-brand transition-opacity", Shown !== null && Shown !== Position && "opacity-45")} style={{ height: `${(Item.Views / Highest) * 100}%` }} />
					</div>
				))}
			</div>
			<div aria-hidden className="mt-1 flex justify-between text-xs text-muted"><span>{Name(Props.Days[0]!)}</span><span>{T("Most in a day: {n}", { n: Math.max(...Props.Days.map((Item) => Item.Views)) })}</span><span>{Name(Props.Days.at(-1)!)}</span></div>
			<details className="mt-2">
				<summary className="min-h-9 text-sm font-medium text-muted hover:text-ink pointer-coarse:min-h-11">{T("Show as a table")}</summary>
				<div className="max-h-72 overflow-y-auto">
					<table className="w-full text-sm tabular-nums">
						<thead className="sticky top-0 bg-canvas text-left text-muted"><tr><th className="py-1.5 font-medium">{T("Day")}</th><th className="text-right font-medium">{T("Views")}</th><th className="text-right font-medium">{T("Calls and emails")}</th><th className="text-right font-medium">{T("Website visits")}</th></tr></thead>
						<tbody className="divide-y divide-line">{Props.Days.map((Item) => <tr key={Item.Day}><td className="py-1.5">{Name(Item)}</td><td className="text-right">{Item.Views}</td><td className="text-right">{Item.Contacts}</td><td className="text-right">{Item.Clicks}</td></tr>)}</tbody>
					</table>
				</div>
			</details>
		</figure>
	);
}
