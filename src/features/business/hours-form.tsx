"use client";

import { CalendarPlus, Copy, Plus, Trash2 } from "lucide-react";
import { useState } from "react";

import { ConflictNotice, useBase } from "@/features/editing/conflict";
import { useT } from "@/i18n/client";
import { AddDays, DayAsDate } from "@/lib/zoned";
import { Button, IconButton } from "@/ui/button";
import { Checkbox, Field, Input } from "@/ui/form";
import { FormatDate } from "@/ui/time";
import { useAction } from "@/ui/toast";

import { SaveHours } from "./actions";
import { DayNames, IntervalsOf, PublicHolidays, type HourException, type Hours, type Interval } from "./hours";

function Ranges(Props: { Name: string; Value: Interval[]; OnChange: (Next: Interval[]) => void }) {
	const T = useT();
	const Change = (Position: number, Changes: Partial<Interval>) => Props.OnChange(Props.Value.map((Item, Index) => (Index === Position ? { ...Item, ...Changes } : Item)));
	const First = Props.Value[0];
	const HasNoon = Props.Value.length === 1 && First!.Open < "12:00" && (First!.Close > "13:00" || First!.Close < First!.Open);
	const Add = () => {
		if (HasNoon) return Props.OnChange([{ Open: First!.Open, Close: "12:00" }, { Open: "13:00", Close: First!.Close }]);
		const Last = Props.Value.at(-1);
		const Start = Last && Last.Close > Last.Open && Last.Close < "22:00" ? `${String(Number(Last.Close.slice(0, 2)) + 1).padStart(2, "0")}:00` : "13:00";
		Props.OnChange([...Props.Value, { Open: Start, Close: Start < "17:00" ? "17:00" : "23:00" }]);
	};
	return (
		<div className="flex flex-wrap items-center gap-x-1 gap-y-2">
			<ul className="space-y-2">
				{Props.Value.map((Item, Position) => (
					<li key={Position} className="flex items-center gap-2">
						<Input type="time" className="w-30! px-2!" aria-label={T("{day}, opens", { day: Props.Name })} value={Item.Open} onChange={(Event) => Change(Position, { Open: Event.target.value })} />
						<span aria-hidden>–</span>
						<Input type="time" className="w-30! px-2!" aria-label={T("{day}, closes", { day: Props.Name })} value={Item.Close === "24:00" ? "00:00" : Item.Close} onChange={(Event) => Change(Position, { Close: Event.target.value })} />
						{Props.Value.length > 1 && <IconButton Label={T("Remove {name}", { name: `${Item.Open}–${Item.Close}` })} onClick={() => Props.OnChange(Props.Value.filter((_Item, Index) => Index !== Position))}><Trash2 /></IconButton>}
					</li>
				))}
			</ul>
			{Props.Value.length < 4 && <Button Kind="ghost" Size="sm" Icon={<Plus />} aria-label={T("Add another time range, {day}", { day: Props.Name })} className="mb-1 self-end pointer-coarse:mb-0" onClick={Add}>{HasNoon ? T("Add a break") : T("Add hours")}</Button>}
		</div>
	);
}

export function HoursForm(Props: { BusinessId: string; Initial: Hours; Exceptions: HourException[]; Today: string }) {
	const T = useT();
	const [Week, SetWeek] = useState<Record<string, Interval[]>>(() => Object.fromEntries(Object.keys(DayNames).map((Day) => [Day, IntervalsOf(Props.Initial[Day])])));
	const [Exceptions, SetExceptions] = useState(() => Props.Exceptions.map((Item, Key) => ({ ...Item, Key: String(Key) })));
	const { Run, IsWorking, Failure } = useAction();
	const Change = (Day: string, Value: Interval[]) => SetWeek((Before) => ({ ...Before, [Day]: Value }));
	const Edit = (Key: string, Changes: Partial<HourException>) => SetExceptions((Before) => Before.map((Item) => (Item.Key === Key ? { ...Item, ...Changes } : Item)));
	const Plan = (From: string, Note: string) => SetExceptions((Before) => [...Before, { Key: crypto.randomUUID(), From, To: From, Note, Hours: [] }].sort((First, Second) => First.From.localeCompare(Second.From)));
	const Upcoming = PublicHolidays(Props.Today).filter((Holiday) => !Exceptions.some((Item) => Item.From <= Holiday.Date && Holiday.Date <= Item.To));
	const Saved = useBase({ Hours: Props.Initial, HourExceptions: Props.Exceptions });
	const Mine = { Hours: Object.fromEntries(Object.entries(Week).map(([Day, Value]) => [Day, Value.length > 0 ? Value : null])), HourExceptions: Exceptions.map(({ Key: _Key, ...Item }) => Item) };
	const Save = async () => {
		const Outcome = await Run(() => SaveHours(Props.BusinessId, Mine.Hours, Mine.HourExceptions, Saved.Base), { Success: T("Opening hours saved"), IsInline: true });
		Saved.Check(Outcome, Outcome.Ok ? Outcome.Data : undefined);
	};
	const ShowTimes = (Value: Hours[string]) => IntervalsOf(Value).map((Item) => `${Item.Open}–${Item.Close}`).join(", ") || T("Closed");
	return (
		<form onSubmit={(Event) => { Event.preventDefault(); void Save(); }}>
			<ul className="divide-y divide-line border-y border-line">
				{Object.entries(DayNames).map(([Day, Name]) => {
					const Value = Week[Day]!;
					return (
						<li key={Day} className="flex min-h-14 flex-wrap items-start gap-x-4 gap-y-1 py-2">
							<Checkbox className="w-32" Label={T(Name)} checked={Value.length > 0} onChange={(Event) => Change(Day, Event.target.checked ? [{ Open: "09:00", Close: "17:00" }] : [])} />
							{Value.length > 0 ? <Ranges Name={T(Name)} Value={Value} OnChange={(Next) => Change(Day, Next)} /> : <span className="py-1.5 text-muted">{T("Closed")}</span>}
							{Day === "1" && Value.length > 0 && <Button Kind="ghost" Size="sm" Icon={<Copy />} onClick={() => SetWeek((Before) => ({ ...Before, ...Object.fromEntries(["2", "3", "4", "5"].map((Other) => [Other, Value])) }))}>{T("Copy to weekdays")}</Button>}
						</li>
					);
				})}
			</ul>
			<p className="mt-2 text-sm text-muted">{T("Open past midnight? Enter the closing time of the next morning, for example 02:00.")}</p>
			<h3 className="mt-8 text-base">{T("Holidays and exceptions")}</h3>
			<p className="mt-0.5 text-sm text-muted">{T("On these days the exception replaces the usual hours, on your page and in Open now.")}</p>
			<ul className="mt-3 divide-y divide-line border-y border-line">
				{Exceptions.map((Item) => {
					const Name = T(Item.Note) || FormatDate(DayAsDate(Item.From), T.Language);
					return (
						<li key={Item.Key} className="space-y-3 py-4">
							<div className="flex gap-2">
								<div className="grid min-w-0 flex-1 grid-cols-2 gap-3">
									<Field Label={T("First day")}><Input type="date" min={Props.Today} value={Item.From} onChange={(Event) => Event.target.value && Edit(Item.Key, { From: Event.target.value, ...(Item.To < Event.target.value ? { To: Event.target.value } : {}) })} /></Field>
									<Field Label={T("Last day")}><Input type="date" min={Item.From} value={Item.To} onChange={(Event) => Event.target.value && Edit(Item.Key, { To: Event.target.value })} /></Field>
									<Field Label={T("Reason")} IsOptional={T("optional")} className="col-span-2"><Input value={T(Item.Note)} maxLength={60} placeholder={T("Vacation")} onChange={(Event) => Edit(Item.Key, { Note: Event.target.value })} /></Field>
								</div>
								<IconButton Label={T("Remove {name}", { name: Name })} className="mt-6" onClick={() => SetExceptions((Before) => Before.filter((Other) => Other.Key !== Item.Key))}><Trash2 /></IconButton>
							</div>
							<Checkbox Label={T("Closed all day")} checked={Item.Hours.length === 0} onChange={(Event) => Edit(Item.Key, { Hours: Event.target.checked ? [] : [{ Open: "09:00", Close: "12:00" }] })} />
							{Item.Hours.length > 0 && <Ranges Name={Name} Value={Item.Hours} OnChange={(Hours) => Edit(Item.Key, { Hours })} />}
						</li>
					);
				})}
				{Exceptions.length === 0 && <li className="py-3 text-muted">{T("No exceptions planned.")}</li>}
			</ul>
			<Button className="mt-3" Icon={<CalendarPlus />} onClick={() => Plan(AddDays(Props.Today, 1), "")}>{T("Add dates")}</Button>
			{Upcoming.length > 0 && (
				<div className="mt-4">
					<p className="text-sm text-muted">{T("Closed on a public holiday? Add it with one click.")}</p>
					<ul className="mt-2 flex flex-wrap gap-2">{Upcoming.slice(0, 5).map((Holiday) => <li key={Holiday.Date}><Button Size="sm" Icon={<Plus />} onClick={() => Plan(Holiday.Date, Holiday.Name)}>{T(Holiday.Name)}, {FormatDate(DayAsDate(Holiday.Date), T.Language, { day: "numeric", month: "short" })}</Button></li>)}</ul>
				</div>
			)}
			<div className="mt-3"><ConflictNotice Current={Saved.Conflict} Mine={Mine} OnKeep={Saved.Keep} Labels={{ Hours: { Label: T("Opening hours"), Show: (Value) => Object.entries(DayNames).map(([Day, Name]) => `${T(Name)}: ${ShowTimes((Value as Hours)[Day] ?? null)}`).join("\n") }, HourExceptions: { Label: T("Holidays and exceptions"), Show: (Value) => (Value as HourException[]).map((Item) => `${FormatDate(DayAsDate(Item.From), T.Language)}: ${ShowTimes(Item.Hours)}`).join("\n") } }} /></div>
			{Failure && !Saved.Conflict && <p role="alert" className="mt-3 text-sm text-danger">{Failure.Error}</p>}
			<Button type="submit" Kind="primary" className="mt-5" IsLoading={IsWorking}>{T("Save hours")}</Button>
		</form>
	);
}
