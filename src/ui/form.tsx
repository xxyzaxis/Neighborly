"use client";

import { ChevronDown } from "lucide-react";
import { createContext, useContext, useId, useState, type ComponentProps, type FormEvent, type KeyboardEvent, type ReactNode } from "react";

import { useT } from "@/i18n/client";

import { Cx } from "./cx";
import { FocusProblem } from "./toast";

const FieldContext = createContext<{ Id: string; DescribedBy?: string; IsInvalid: boolean } | null>(null);
const Control = "w-full rounded-md border border-line-strong/55 bg-surface px-3 text-ink placeholder:text-muted/80 transition-colors hover:border-line-strong focus-visible:outline-offset-0 aria-invalid:border-danger disabled:opacity-60";

function useOwnWords() {
	const T = useT();
	const [Text, SetText] = useState<string | null>(null);
	const OnInvalid = (Event: FormEvent<HTMLElement>) => {
		Event.preventDefault();
		const Control = Event.target as HTMLInputElement;
		const { validity: Check } = Control;
		SetText(Control.type === "checkbox" ? T("Tick this to continue.") : Check.valueMissing ? (Control.tagName === "SELECT" ? T("Choose one of the options.") : T("Fill this in.")) : Check.tooShort ? T("Use at least {n} characters.", { n: Control.minLength }) : Check.typeMismatch && Control.type === "email" ? T("Enter a valid email address.") : Check.rangeUnderflow || Check.rangeOverflow ? T("Choose a value in the allowed range.") : T("Check what you wrote here."));
		if (Control.form) FocusProblem(Control.form);
	};
	return { Text, OnInvalid, Clear: () => SetText(null) };
}

export function Field(Props: { Label: string; Hint?: string; Error?: string | null; IsOptional?: string; children: ReactNode; className?: string }) {
	const Id = useId();
	const Own = useOwnWords();
	const Problem = Own.Text ?? Props.Error;
	const DescribedBy = Problem ? `${Id}-error` : Props.Hint ? `${Id}-hint` : undefined;
	return (
		<div className={Cx("flex flex-col gap-1.5", Props.className)} onInvalidCapture={Own.OnInvalid} onInput={Own.Clear} onChange={Own.Clear}>
			<label htmlFor={Id} className="text-sm font-medium">
				{Props.Label}
				{Props.IsOptional && <span className="font-normal text-muted"> ({Props.IsOptional})</span>}
			</label>
			<FieldContext value={{ Id, DescribedBy, IsInvalid: Boolean(Problem) }}>{Props.children}</FieldContext>
			{Problem ? <p id={`${Id}-error`} role="alert" className="text-sm text-danger">{Problem}</p> : Props.Hint ? <p id={`${Id}-hint`} className="text-sm text-muted">{Props.Hint}</p> : null}
		</div>
	);
}

function useFieldProps() {
	const Found = useContext(FieldContext);
	return Found ? { id: Found.Id, "aria-describedby": Found.DescribedBy, "aria-invalid": Found.IsInvalid || undefined } : {};
}

export function Input({ className, ...Rest }: ComponentProps<"input">) {
	return <input {...useFieldProps()} {...Rest} className={Cx(Control, "h-10 pointer-coarse:h-11", className)} />;
}

export function Textarea({ className, ...Rest }: ComponentProps<"textarea">) {
	return <textarea rows={4} {...useFieldProps()} {...Rest} className={Cx(Control, "field-sizing-content max-h-[50vh] min-h-24 py-2.5 leading-normal", className)} />;
}

export function Select({ className, children, ...Rest }: ComponentProps<"select">) {
	return (
		<span className={Cx("relative block", className)}>
			<select {...useFieldProps()} {...Rest} className={Cx(Control, "h-10 appearance-none pr-9 pointer-coarse:h-11")}>{children}</select>
			<ChevronDown aria-hidden className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-muted" />
		</span>
	);
}

export function Switch(Props: { Label: string; Hint?: string; Checked: boolean; OnChange: (Value: boolean) => void; IsDisabled?: boolean; IsLabelHidden?: boolean }) {
	const Id = useId();
	return (
		<div className="flex min-h-11 items-center justify-between gap-4 py-1.5">
			<label htmlFor={Id} className={Cx("min-w-0", Props.IsLabelHidden && "sr-only")}>
				<span className="block font-medium">{Props.Label}</span>
				{Props.Hint && <span id={`${Id}-hint`} className="block text-sm text-muted">{Props.Hint}</span>}
			</label>
			<button id={Id} type="button" role="switch" aria-checked={Props.Checked} aria-describedby={Props.Hint ? `${Id}-hint` : undefined} disabled={Props.IsDisabled} onClick={() => Props.OnChange(!Props.Checked)} className={Cx("relative h-6 w-10 shrink-0 rounded-full border transition-colors disabled:opacity-50", Props.Checked ? "border-brand bg-brand" : "border-line-strong bg-sunken")}>
				<span className={Cx("absolute top-1/2 size-4 -translate-y-1/2 rounded-full transition-[left]", Props.Checked ? "left-[19px] bg-on-brand" : "left-[3px] bg-line-strong")} />
			</button>
		</div>
	);
}

export function Checkbox({ Label, className, ...Rest }: { Label: ReactNode } & ComponentProps<"input">) {
	const Id = useId();
	const Own = useOwnWords();
	return (
		<>
			<label onInvalidCapture={Own.OnInvalid} onChange={Own.Clear} className={Cx("flex min-h-9 cursor-pointer items-center gap-2.5 pointer-coarse:min-h-11", className)}>
				<input type="checkbox" {...Rest} {...(Own.Text ? { "aria-invalid": true, "aria-describedby": Id } : {})} className="size-[18px] shrink-0 accent-brand" />
				<span>{Label}</span>
			</label>
			{Own.Text && <p id={Id} role="alert" className="text-sm text-danger">{Own.Text}</p>}
		</>
	);
}

export function MoveRadio(Event: KeyboardEvent<HTMLElement>) {
	const Step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[Event.key];
	if (!Step && Event.key !== "Home" && Event.key !== "End") return;
	Event.preventDefault();
	const All = [...Event.currentTarget.querySelectorAll<HTMLElement>("[role=radio]")];
	const From = All.indexOf(document.activeElement as HTMLElement);
	const Next = All[Event.key === "Home" ? 0 : Event.key === "End" ? All.length - 1 : (From + Step! + All.length) % All.length];
	Next?.focus();
	Next?.click();
}

export function Choices<Value extends string>(Props: { Label: string; Options: { Value: Value; Label: string; Icon?: ReactNode }[]; Selected: Value[]; OnChange: (Next: Value[]) => void; IsMultiple?: boolean }) {
	const Found = useContext(FieldContext);
	const Current = Math.max(0, Props.Options.findIndex((Option) => Props.Selected.includes(Option.Value)));
	return (
		<div role={Props.IsMultiple ? "group" : "radiogroup"} aria-label={Props.Label} aria-describedby={Found?.DescribedBy} data-problem={Found?.IsInvalid || undefined} onKeyDown={Props.IsMultiple ? undefined : MoveRadio} className="flex flex-wrap gap-2">
			{Props.Options.map((Option, Position) => {
				const IsOn = Props.Selected.includes(Option.Value);
				return (
					<button key={Option.Value} type="button" tabIndex={Props.IsMultiple || Position === Current ? 0 : -1} role={Props.IsMultiple ? "checkbox" : "radio"} aria-checked={IsOn} onClick={() => Props.OnChange(Props.IsMultiple ? (IsOn ? Props.Selected.filter((Item) => Item !== Option.Value) : [...Props.Selected, Option.Value]) : [Option.Value])} className={Cx("inline-flex min-h-9 items-center gap-2 rounded-md border px-3 py-1 text-left text-sm font-medium transition-colors pointer-coarse:min-h-11 [&_svg]:size-4", IsOn ? "border-brand bg-brand-soft text-brand-ink" : "border-line bg-surface hover:bg-hover")}>
						{Option.Icon}
						{Option.Label}
					</button>
				);
			})}
		</div>
	);
}
