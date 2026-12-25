"use client";

import { useEffect, useRef, useState } from "react";

import { useT } from "@/i18n/client";
import { Cx } from "@/ui/cx";
import { Locale } from "@/ui/time";

export type Column = { Label: string; Short: string; Value: number; Text: string; Parts?: { Label: string; Text: string }[] };

function NiceStep(Highest: number) {
	const Rough = Math.max(Highest, 3) / 3;
	const Magnitude = 10 ** Math.floor(Math.log10(Rough));
	return ([1, 2, 5, 10].find((Factor) => Factor * Magnitude >= Rough) ?? 10) * Magnitude;
}

export function ColumnChart(Props: { Title: string; Summary?: string; Data: Column[]; ValueLabel: string; IsMoney?: boolean; TickDivisor?: number }) {
	const T = useT();
	const Frame = useRef<HTMLDivElement>(null);
	const [Width, SetWidth] = useState(640);
	const [Active, SetActive] = useState<number | null>(null);
	useEffect(() => {
		const Watcher = new ResizeObserver(([Entry]) => SetWidth(Math.max(240, Entry!.contentRect.width)));
		Watcher.observe(Frame.current!);
		return () => Watcher.disconnect();
	}, []);
	const Divisor = Props.TickDivisor ?? 1;
	const Step = NiceStep(Math.max(...Props.Data.map((Item) => Item.Value)) / Divisor);
	const Ceiling = Math.max(Step, Math.ceil(Math.max(...Props.Data.map((Item) => Item.Value)) / Divisor / Step) * Step);
	const Ticks = Array.from({ length: Math.round(Ceiling / Step) + 1 }, (_Unused, Position) => Position * Step);
	const Box = { Left: Props.IsMoney ? 56 : 44, Top: 20, Height: 136 };
	const Slot = (Width - Box.Left) / Props.Data.length;
	const Thick = Math.min(24, Math.max(4, Slot - 4));
	const Y = (Value: number) => Box.Top + Box.Height * (1 - Value / Divisor / Ceiling);
	const Every = Math.ceil(52 / Slot);
	const Current = Active === null ? null : Props.Data[Active];
	const Last = Props.Data.length - 1;
	const Tick = (Value: number) => new Intl.NumberFormat(Locale(T.Language), { ...(Props.IsMoney ? { style: "currency", currency: "EUR" } : {}), maximumFractionDigits: 0, notation: Value >= 10_000 ? "compact" : "standard" }).format(Value);
	return (
		<figure>
			<figcaption className="mb-1">
				<span className="block font-medium">{Props.Title}</span>
				{Props.Summary && <span className="block text-sm text-muted">{Props.Summary}</span>}
			</figcaption>
			<div
				ref={Frame}
				role="group"
				tabIndex={0}
				aria-label={T("{title}. Use the arrow keys to read each value.", { title: Props.Title })}
				className="relative rounded-md"
				onPointerLeave={() => SetActive(null)}
				onBlur={() => SetActive(null)}
				onFocus={(Event) => Event.currentTarget.matches(":focus-visible") && SetActive(Last)}
				onKeyDown={(Event) => {
					const Next = { ArrowLeft: Math.max(0, (Active ?? Last + 1) - 1), ArrowRight: Math.min(Last, (Active ?? -1) + 1), Home: 0, End: Last }[Event.key];
					if (Next === undefined) return;
					Event.preventDefault();
					SetActive(Next);
				}}
			>
				<svg width={Width} height={Box.Top + Box.Height + 24} aria-hidden className="block max-w-full">
					{Ticks.map((Value) => (
						<g key={Value}>
							<line x1={Box.Left} x2={Width} y1={Y(Value * Divisor)} y2={Y(Value * Divisor)} className="stroke-line" />
							<text x={Box.Left - 8} y={Y(Value * Divisor) + 4} textAnchor="end" className="fill-muted text-[11px] tabular-nums">{Tick(Value)}</text>
						</g>
					))}
					{Props.Data.map((Item, Position) => {
						const X = Box.Left + Slot * Position + (Slot - Thick) / 2;
						const Top = Y(Item.Value);
						const Tall = Box.Top + Box.Height - Top;
						const Radius = Math.min(4, Tall, Thick / 2);
						return (
							<g key={Item.Label} onPointerEnter={() => SetActive(Position)} onPointerDown={() => SetActive(Position)}>
								<rect x={Box.Left + Slot * Position} y={0} width={Slot} height={Box.Top + Box.Height + 24} fill="transparent" />
								{Tall > 0 && <path d={`M${X},${Top + Tall}V${Top + Radius}Q${X},${Top} ${X + Radius},${Top}H${X + Thick - Radius}Q${X + Thick},${Top} ${X + Thick},${Top + Radius}V${Top + Tall}Z`} className={Cx("fill-brand transition-opacity", Active !== null && Active !== Position && "opacity-45")} />}
								{Position === Last && Active === null && Item.Value > 0 && <text x={X + Thick / 2} y={Top - 6} textAnchor="middle" className="fill-ink text-xs font-medium">{Item.Text}</text>}
								{(Last - Position) % Every === 0 && <text x={X + Thick / 2 + 18 > Width ? Width : X + Thick / 2} y={Box.Top + Box.Height + 17} textAnchor={X + Thick / 2 + 18 > Width ? "end" : "middle"} className="fill-muted text-[11px]">{Item.Short}</text>}
							</g>
						);
					})}
				</svg>
				{Current && (
					<div className="pointer-events-none absolute top-0 z-10 w-max max-w-60 rounded-md border border-line bg-surface px-3 py-2 text-sm shadow-float" style={Active! > Last / 2 ? { right: Math.max(0, Width - Box.Left - Slot * Active! + 6) } : { left: Math.min(Width - 160, Box.Left + Slot * (Active! + 1) + 6) }}>
						<p className="font-semibold">{Current.Text}</p>
						<p className="text-muted">{Current.Label}</p>
						{Current.Parts && <dl className="mt-1.5 space-y-0.5 border-t border-line pt-1.5">{Current.Parts.map((Part) => <div key={Part.Label} className="flex justify-between gap-4"><dt className="text-muted">{Part.Label}</dt><dd className="tabular-nums">{Part.Text}</dd></div>)}</dl>}
					</div>
				)}
				<span role="status" className="sr-only">{Current ? `${Current.Label}: ${Current.Text}` : ""}</span>
			</div>
			<details className="text-sm">
				<summary className="inline-flex min-h-8 items-center rounded-sm text-muted hover:text-ink pointer-coarse:min-h-11">{T("Show as a table")}</summary>
				<div className="overflow-x-auto">
					<table className="mt-1 w-full">
						<thead><tr className="border-b border-line text-left text-muted"><th scope="col" className="py-1.5 pr-4 font-medium">{T("Period")}</th><th scope="col" className="py-1.5 pr-4 text-right font-medium">{Props.ValueLabel}</th>{Props.Data[0]?.Parts?.map((Part) => <th key={Part.Label} scope="col" className="py-1.5 pl-4 text-right font-medium">{Part.Label}</th>)}</tr></thead>
						<tbody className="divide-y divide-line">{Props.Data.map((Item) => <tr key={Item.Label}><th scope="row" className="py-1.5 pr-4 text-left font-normal whitespace-nowrap">{Item.Label}</th><td className="py-1.5 pr-4 text-right tabular-nums">{Item.Text}</td>{Item.Parts?.map((Part) => <td key={Part.Label} className="py-1.5 pl-4 text-right tabular-nums">{Part.Text}</td>)}</tr>)}</tbody>
					</table>
				</div>
			</details>
		</figure>
	);
}

export function BarList(Props: { Label: string; Rows: { Label: string; Hint?: string; Value: number; Text: string }[] }) {
	const Highest = Math.max(1, ...Props.Rows.map((Row) => Row.Value));
	return (
		<ul aria-label={Props.Label} className="space-y-3">
			{Props.Rows.map((Row) => (
				<li key={Row.Label}>
					<div className="mb-1 flex items-baseline justify-between gap-4 text-sm"><span>{Row.Label}{Row.Hint && <span className="text-muted"> · {Row.Hint}</span>}</span><span className="font-medium tabular-nums">{Row.Text}</span></div>
					<svg width="100%" height="10" aria-hidden className="block"><rect width="100%" height="10" rx="2" className="fill-sunken" /><rect width={`${(Row.Value / Highest) * 100}%`} height="10" rx="3" className="fill-brand" /></svg>
				</li>
			))}
		</ul>
	);
}
