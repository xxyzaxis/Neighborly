"use client";

import { useId, useState } from "react";

import { useT } from "@/i18n/client";
import type { Result } from "@/server/errors";
import { Button } from "@/ui/button";
import { Dialog } from "@/ui/dialog";
import { Checkbox, Field, Select, Textarea } from "@/ui/form";
import { useAction } from "@/ui/toast";

export type DecisionKind = "dismiss" | "remove" | "restore" | "warn" | "restrict" | "ban" | "remove_member" | "escalate" | "suspend" | "return" | "confirm";
export type Decision<Kind extends DecisionKind = DecisionKind> = { Kind: Kind; Reason: string; Days?: number; AlsoRemove: boolean };

export function DecisionDialog<Kind extends DecisionKind>(Props: { IsOpen: boolean; OnClose: () => void; Title: string; Kinds: Kind[]; Initial?: Kind; HasContent?: boolean; Rules: string[]; OnDecide: (Value: Decision<Kind>) => Promise<Result<unknown>> }) {
	return Props.IsOpen ? <Body {...Props} key={Props.Initial ?? Props.Kinds[0]} /> : null;
}

function Body<Kind extends DecisionKind>(Props: Parameters<typeof DecisionDialog<Kind>>[0]) {
	const T = useT();
	const Group = useId();
	const { Run, IsWorking, Failure } = useAction();
	const [Kind, SetKind] = useState<Kind>(Props.Initial ?? Props.Kinds[0]!);
	const [Reason, SetReason] = useState("");
	const [Days, SetDays] = useState(7);
	const [AlsoRemove, SetAlsoRemove] = useState(false);
	const Labels: Record<DecisionKind, { Label: string; Hint: string; Verb: string }> = {
		dismiss: { Label: T("Close without action"), Hint: T("The content does not break the rules."), Verb: T("Close report") },
		remove: { Label: T("Remove the content"), Hint: T("It disappears for everyone. You can restore it later."), Verb: T("Remove") },
		restore: { Label: T("Restore the content"), Hint: T("It becomes visible again."), Verb: T("Restore") },
		warn: { Label: T("Warn the person"), Hint: T("A private message with your reason. Nothing else changes."), Verb: T("Send warning") },
		restrict: { Label: T("Stop them from posting for a time"), Hint: T("They can still read and will be able to post again on their own."), Verb: T("Restrict") },
		ban: { Label: T("Ban from the community"), Hint: T("They lose access and cannot join again. Owners are told about every ban."), Verb: T("Ban") },
		remove_member: { Label: T("Remove from the community"), Hint: T("For breaking the rules. They lose access but may ask to join again. If they only moved away, use Moved out instead."), Verb: T("Remove") },
		escalate: { Label: T("Pass it to Neighborly"), Hint: T("For threats, crimes, or anything you should not decide alone."), Verb: T("Pass on") },
		suspend: { Label: T("Suspend the account"), Hint: T("They can read but not write anywhere on Neighborly."), Verb: T("Suspend") },
		confirm: { Label: T("The report was right"), Hint: T("The account no longer exists, so there is nobody to warn or restrict. The person who reported it is told."), Verb: T("Close report") },
		return: { Label: T("Return to the community"), Hint: T("Its moderators decide."), Verb: T("Return") },
	};
	const Needs = { Days: Kind === "restrict" || Kind === "suspend", Removal: Boolean(Props.HasContent) && ["warn", "restrict", "ban", "suspend"].includes(Kind) };
	const IsInternal = ["dismiss", "escalate", "return", "confirm"].includes(Kind);
	return (
		<Dialog
			IsOpen
			OnClose={Props.OnClose}
			Title={Props.Title}
			Footer={<><Button onClick={Props.OnClose}>{T("Cancel")}</Button><Button Kind={["ban", "remove", "remove_member", "suspend"].includes(Kind) ? "danger" : "primary"} IsLoading={IsWorking} onClick={async () => {
				const Outcome = await Run(() => Props.OnDecide({ Kind, Reason, Days: Needs.Days ? Days : undefined, AlsoRemove: Needs.Removal && AlsoRemove }), { IsInline: true, Success: T("Done. The decision is in the activity log.") });
				if (Outcome.Ok) Props.OnClose();
			}}>{Labels[Kind].Verb}</Button></>}
		>
			<div className="space-y-4">
				{Props.Kinds.length > 1 ? (
					<fieldset>
						<legend className="sr-only">{T("Decision")}</legend>
						{Props.Kinds.map((Item) => (
							<label key={Item} className="flex cursor-pointer items-start gap-3 py-1.5">
								<input type="radio" name={Group} checked={Kind === Item} onChange={() => SetKind(Item)} className="mt-1 size-4 shrink-0 accent-brand" />
								<span><span className="block font-medium">{Labels[Item].Label}</span>{Kind === Item && <span className="block text-sm text-muted">{Labels[Item].Hint}</span>}</span>
							</label>
						))}
					</fieldset>
				) : <p className="text-muted">{Labels[Kind].Hint}</p>}
				{Needs.Days && <Field Label={T("For how long")}><Select value={Days} onChange={(Event) => SetDays(Number(Event.target.value))}>{[1, 3, 7, 14, 30, 90].map((Value) => <option key={Value} value={Value}>{T.Count(Value, "{n} day", "{n} days")}</option>)}</Select></Field>}
				{Needs.Removal && <Checkbox Label={T("Also remove the reported content")} checked={AlsoRemove} onChange={(Event) => SetAlsoRemove(Event.target.checked)} />}
				{Props.Rules.length > 0 && !IsInternal && Kind !== "restore" && (
					<Field Label={T("Which rule does it break?")} IsOptional={T("optional")}>
						<Select value="" onChange={(Event) => SetReason((Current) => [T("Rule: {rule}", { rule: Event.target.value }), Current].filter(Boolean).join("\n"))}><option value="">{T("Choose a rule to quote")}</option>{Props.Rules.map((Rule, Position) => <option key={Position} value={Rule}>{Rule}</option>)}</Select>
					</Field>
				)}
				<Field Label={T("Reason")} Hint={IsInternal ? T("At least 10 characters. Kept in the activity log for other administrators. The person does not see it.") : T("At least 10 characters. The person receives these words, together with a way to appeal. Do not mention who reported it.")} Error={Failure?.Error}>
					<Textarea value={Reason} maxLength={1000} onChange={(Event) => SetReason(Event.target.value)} />
				</Field>
			</div>
		</Dialog>
	);
}
