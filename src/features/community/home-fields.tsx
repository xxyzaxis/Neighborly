"use client";

import { useT } from "@/i18n/client";
import { Cx } from "@/ui/cx";
import { Field, Input } from "@/ui/form";

export function HomeFields(Props: { Value: { Flat: string; Entrance: string }; OnChange: (Next: { Flat: string; Entrance: string }) => void; className?: string }) {
	const T = useT();
	return (
		<div className={Cx("grid grid-cols-2 gap-x-3 gap-y-1.5", Props.className)}>
			<Field Label={T("Entrance")} IsOptional={T("optional")}><Input value={Props.Value.Entrance} maxLength={20} autoComplete="off" onChange={(Event) => Props.OnChange({ ...Props.Value, Entrance: Event.target.value })} /></Field>
			<Field Label={T("Flat")} IsOptional={T("optional")}><Input value={Props.Value.Flat} maxLength={20} autoComplete="off" onChange={(Event) => Props.OnChange({ ...Props.Value, Flat: Event.target.value })} /></Field>
			<p className="col-span-2 text-sm text-muted">{T("Only you and the people who run the community see this. It lets them write to one entrance only.")}</p>
		</div>
	);
}
