"use client";

import { useEffect, useId, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";

import { useT } from "@/i18n/client";
import { Cx } from "@/ui/cx";
import { FormatDate } from "@/ui/time";

type Point = { Week: string; Value: number; Parts?: { Label: string; Value: number }[] };

export function WeekChart(Props: { Title: string; Summary: string; ValueLabel: string; Points: Point[]; Kind: "columns" | "line" }) {
	const T = useT();
	const Id = useId();
	const Frame = useRef<HTMLDivElement>(null);
	const [Width, SetWidth] = useState(600);
	const [Active, SetActive] = useState<number | null>(null);
	useEffect(() => {
		const Watcher = new ResizeObserver(([Entry]) => SetWidth(Math.max(220, Math.round(Entry!.contentRect.width))));
		Watcher.observe(Frame.current!);
		return () => Watcher.disconnect();
	}, []);
	const Last = Props.Points.length - 1;
	const Highest = Math.max(1, ...Props.Points.map((Item) => Item.Value));
	const Rough = Math.max(Highest, 4) / 4;
	const Power = 10 ** Math.floor(Math.log10(Rough));
	const Step = Math.max(1, ([1, 2, 5, 10].find((Factor) => Factor * Power >= Rough) ?? 10) * Power);
	const Ceiling = Math.ceil(Highest / Step) * Step;
	const Ticks = Array.from({ length: Math.round(Ceiling / Step) + 1 }, (_Unused, Position) => Position * Step);
	const Box = { Left: 34, Right: 12, Top: 22, Height: 148 };
	const Floor = Box.Top + Box.Height;
	const Slot = (Width - Box.Left - Box.Right) / Props.Points.length;
	const Thick = Math.min(24, Math.max(3, Slot - Math.max(2, Slot * 0.3)));
	const X = (Position: number) => Box.Left + Slot * (Position + 0.5);
	const Y = (Value: number) => Floor - (Value / Ceiling) * Box.Height;
	const Every = Math.max(1, Math.ceil(58 / Slot));
	const Name = (Week: string, IsLong = false) => {
		const Text = FormatDate(new Date(`${Week}T12:00:00Z`), T.Language, { day: "numeric", month: "short" });
		return IsLong ? T("Week of {date}", { date: Text }) : Text;
	};
	const Current = Active === null ? null : Props.Points[Active]!;
	const Shown = Active ?? Last;
	const OnKeyDown = (Event: KeyboardEvent) => {
		const Next = { ArrowLeft: Math.max(0, (Active ?? Last + 1) - 1), ArrowRight: Math.min(Last, (Active ?? Last - 1) + 1), Home: 0, End: Last }[Event.key];
		if (Next === undefined) return;
		Event.preventDefault();
		SetActive(Next);
	};
	const OnPoint = (Event: PointerEvent<HTMLDivElement>) => {
		const Offset = Event.clientX - Event.currentTarget.getBoundingClientRect().left - Box.Left;
		SetActive(Math.min(Last, Math.max(0, Math.floor(Offset / Slot))));
	};
	const Line = Props.Points.map((Item, Position) => `${Position === 0 ? "M" : "L"}${X(Position).toFixed(1)} ${Y(Item.Value).toFixed(1)}`).join("");
	return (
		<figure className="min-w-0">
			<figcaption id={Id}><span className="block font-semibold">{Props.Title}</span><span className="block text-sm text-muted">{Props.Summary}</span></figcaption>
			<div ref={Frame} role="group" tabIndex={0} aria-labelledby={Id} aria-describedby={`${Id}-hint`} className="relative mt-2 min-w-0 touch-pan-y overflow-hidden rounded-md" onPointerMove={OnPoint} onPointerDown={OnPoint} onPointerLeave={() => SetActive(null)} onBlur={() => SetActive(null)} onKeyDown={OnKeyDown}>
				<span id={`${Id}-hint`} className="sr-only">{T("Use the arrow keys to read each week.")}</span>
				<svg width={Width} height={Floor + 26} aria-hidden className="block max-w-full">
					{Ticks.map((Value) => <g key={Value}><line x1={Box.Left} x2={Width} y1={Y(Value)} y2={Y(Value)} className="stroke-line" shapeRendering="crispEdges" /><text x={Box.Left - 8} y={Y(Value) + 4} textAnchor="end" className="fill-muted text-[11px] tabular-nums">{Value.toLocaleString(T.Language)}</text></g>)}
					{Props.Points.map((Item, Position) => (Last - Position) % Every === 0 && <text key={Item.Week} x={X(Position)} y={Floor + 18} textAnchor={Position === Last ? "end" : "middle"} dx={Position === Last ? Slot / 2 : 0} className="fill-muted text-[11px]">{Name(Item.Week)}</text>)}
					{Props.Kind === "columns"
						? Props.Points.map((Item, Position) => {
								const Tall = Floor - Y(Item.Value);
								const Round = Math.min(4, Tall, Thick / 2);
								const Left = X(Position) - Thick / 2;
								return Tall > 0 && <path key={Item.Week} d={`M${Left} ${Floor}V${Y(Item.Value) + Round}Q${Left} ${Y(Item.Value)} ${Left + Round} ${Y(Item.Value)}H${Left + Thick - Round}Q${Left + Thick} ${Y(Item.Value)} ${Left + Thick} ${Y(Item.Value) + Round}V${Floor}Z`} className={Cx("fill-brand transition-opacity", Active !== null && Active !== Position && "opacity-40")} />;
							})
						: (
								<>
									<path d={`${Line}L${X(Last)} ${Floor}L${X(0)} ${Floor}Z`} className="fill-brand opacity-10" />
									{Active !== null && <line x1={X(Active)} x2={X(Active)} y1={Box.Top} y2={Floor} className="stroke-line-strong" shapeRendering="crispEdges" />}
									<path d={Line} fill="none" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" className="stroke-brand" />
									<circle cx={X(Shown)} cy={Y(Props.Points[Shown]!.Value)} r={5} strokeWidth={2} className="fill-brand stroke-canvas" />
								</>
							)}
					{Active === null && <text x={Props.Kind === "line" ? X(Last) + 5 : X(Last)} y={Y(Props.Points[Last]!.Value) - 11} textAnchor={Props.Kind === "line" ? "end" : "middle"} className="fill-ink text-xs font-semibold">{Props.Points[Last]!.Value.toLocaleString(T.Language)}</text>}
				</svg>
				{Current && (
					<div className="pointer-events-none absolute top-0 z-10 w-max max-w-56 rounded-md border border-line bg-surface px-3 py-2 text-sm shadow-float" style={Active! > Last / 2 ? { right: Width - X(Active!) + 12 } : { left: X(Active!) + 12 }}>
						<p><span className="font-semibold">{Current.Value.toLocaleString(T.Language)}</span> {Props.ValueLabel}</p>
						<p className="text-muted">{Name(Current.Week, true)}</p>
						{Current.Parts && <dl className="mt-1.5 border-t border-line pt-1.5">{Current.Parts.map((Part) => <div key={Part.Label} className="flex justify-between gap-4"><dt className="text-muted">{Part.Label}</dt><dd className="tabular-nums">{Part.Value}</dd></div>)}</dl>}
					</div>
				)}
				<span role="status" className="sr-only">{Current ? `${Name(Current.Week, true)}: ${Current.Value} ${Props.ValueLabel}` : ""}</span>
			</div>
			<details className="text-sm">
				<summary className="inline-flex min-h-8 items-center text-muted hover:text-ink pointer-coarse:min-h-11">{T("Show as a table")}</summary>
				<div className="overflow-x-auto">
					<table className="w-full">
						<thead><tr className="border-b border-line text-muted"><th scope="col" className="py-1.5 text-left font-medium">{T("Week")}</th><th scope="col" className="py-1.5 pl-4 text-right font-medium first-letter:uppercase">{Props.ValueLabel}</th>{Props.Points[0]?.Parts?.map((Part) => <th key={Part.Label} scope="col" className="py-1.5 pl-4 text-right font-medium">{Part.Label}</th>)}</tr></thead>
						<tbody className="divide-y divide-line">{Props.Points.map((Item) => <tr key={Item.Week}><th scope="row" className="py-1.5 text-left font-normal whitespace-nowrap">{Name(Item.Week)}</th><td className="py-1.5 pl-4 text-right tabular-nums">{Item.Value}</td>{Item.Parts?.map((Part) => <td key={Part.Label} className="py-1.5 pl-4 text-right tabular-nums">{Part.Value}</td>)}</tr>)}</tbody>
					</table>
				</div>
			</details>
		</figure>
	);
}
