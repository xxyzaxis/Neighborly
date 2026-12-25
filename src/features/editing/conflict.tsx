"use client";

import { useState } from "react";

import { useT } from "@/i18n/client";
import type { Result } from "@/server/errors";
import { Button } from "@/ui/button";
import { Notice } from "@/ui/display";

type State = Record<string, unknown>;
export type FieldLabels = Record<string, string | { Label: string; Show?: (Value: unknown) => string }>;

export function useBase(Start: State) {
	const [Base, SetBase] = useState<State>(Start);
	const [Conflict, SetConflict] = useState<State | null>(null);
	const Check = (Outcome: Result<unknown>, Saved?: State) => {
		SetConflict(!Outcome.Ok && Outcome.Code === "changed" ? (Outcome.Details?.Current ?? {}) : null);
		if (Outcome.Ok && Saved) SetBase({ ...Base, ...Saved });
	};
	const Keep = () => {
		SetBase({ ...Base, ...Conflict });
		SetConflict(null);
	};
	return { Base, SetBase, Conflict, Check, Keep };
}

export function ConflictNotice(Props: { Current: State | null; Mine: State; Labels: FieldLabels; OnKeep: () => void; OnTake?: () => void }) {
	const T = useT();
	if (!Props.Current) return null;
	const Same = (First: unknown, Second: unknown) => JSON.stringify(typeof First === "string" ? First.trim() : (First ?? null)) === JSON.stringify(Second ?? null);
	const Rows = Object.entries(Props.Labels).filter(([Key]) => Key in Props.Current! && !Same(Props.Mine[Key], Props.Current![Key])).map(([Key, Item]) => {
		const Value = Props.Current![Key];
		const Shown = typeof Item === "string" ? (typeof Value === "string" || typeof Value === "number" ? String(Value) : null) : Item.Show ? Item.Show(Value) : null;
		return { Key, Label: typeof Item === "string" ? Item : Item.Label, Text: Shown === null ? T("different from yours") : Shown || T("empty") };
	});
	return (
		<div role="alert" tabIndex={-1} data-problem>
			<Notice Tone="amber" Title={T("Someone changed this while you had it open")}>
				{Rows.length > 0 ? (
					<>
						<p>{T("Nothing was overwritten. This is saved now, and differs from yours:")}</p>
						<dl className="mt-2 max-h-72 space-y-2 overflow-y-auto">{Rows.map((Row) => <div key={Row.Key}><dt className="font-medium">{Row.Label}</dt><dd className="whitespace-pre-line wrap-anywhere">{Row.Text}</dd></div>)}</dl>
					</>
				) : <p>{T("The saved version is the same as yours now.")}</p>}
				<div className="mt-3 flex flex-wrap gap-2">
					<Button Size="sm" onClick={Props.OnTake ?? (() => location.reload())}>{T("Use the saved version")}</Button>
					<Button Size="sm" Kind="ghost" onClick={Props.OnKeep}>{T("Keep mine")}</Button>
				</div>
				<p className="mt-2 text-sm">{T("If you keep yours, check it once more and save again.")}</p>
			</Notice>
		</div>
	);
}
