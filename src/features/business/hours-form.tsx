"use client";

import { Copy } from "lucide-react";
import { useState } from "react";

import { useT } from "@/i18n/client";
import { Button } from "@/ui/button";
import { Checkbox, Input } from "@/ui/form";
import { useAction } from "@/ui/toast";

import { SaveHours } from "./actions";
import { DayNames, type Hours } from "./hours";

export function HoursForm(Props: { BusinessId: string; Initial: Hours }) {
	const T = useT();
	const [Week, SetWeek] = useState<Hours>(Props.Initial);
	const { Run, IsWorking, Failure } = useAction();
	const Change = (Day: string, Value: { Open: string; Close: string } | null) => SetWeek((Before) => ({ ...Before, [Day]: Value }));
	return (
		<form onSubmit={(Event) => { Event.preventDefault(); void Run(() => SaveHours(Props.BusinessId, Week), { Success: T("Opening hours saved"), IsInline: true }); }}>
			<ul className="divide-y divide-line border-y border-line">
				{Object.entries(DayNames).map(([Day, Name]) => {
					const Value = Week[Day] ?? null;
					return (
						<li key={Day} className="flex min-h-14 flex-wrap items-center gap-x-4 gap-y-1 py-1.5">
							<Checkbox className="w-32" Label={T(Name)} checked={Value !== null} onChange={(Event) => Change(Day, Event.target.checked ? { Open: "09:00", Close: "17:00" } : null)} />
							{Value ? (
								<span className="flex items-center gap-2">
									<Input type="time" className="w-34!" aria-label={T("{day}, opens", { day: T(Name) })} value={Value.Open} onChange={(Event) => Change(Day, { ...Value, Open: Event.target.value })} />
									<span aria-hidden>–</span>
									<Input type="time" className="w-34!" aria-label={T("{day}, closes", { day: T(Name) })} value={Value.Close === "24:00" ? "00:00" : Value.Close} onChange={(Event) => Change(Day, { ...Value, Close: Event.target.value })} />
								</span>
							) : <span className="text-muted">{T("Closed")}</span>}
							{Day === "1" && Value && <Button Kind="ghost" Size="sm" Icon={<Copy />} onClick={() => SetWeek((Before) => ({ ...Before, ...Object.fromEntries(["2", "3", "4", "5"].map((Other) => [Other, Value])) }))}>{T("Copy to weekdays")}</Button>}
						</li>
					);
				})}
			</ul>
			<p className="mt-2 text-sm text-muted">{T("Open past midnight? Enter the closing time of the next morning, for example 02:00.")}</p>
			{Failure && <p role="alert" className="mt-2 text-sm text-danger">{Failure.Error}</p>}
			<Button type="submit" Kind="primary" className="mt-4" IsLoading={IsWorking}>{T("Save hours")}</Button>
		</form>
	);
}
