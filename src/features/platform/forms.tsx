"use client";

import { useState, type ReactNode } from "react";

import { AnswerTicketAction, CloseCommunityAction, DecideApplicationAction, DecideChangeAction, DecideClaimAction, DecideEscalationAction, DecideSponsorshipAction, DeleteFlagAction, PlaceBusinessAction, RecordSponsorshipPaymentAction, RemoveOwnerAction, RestoreCommunityAction, SaveFlagAction, SetPlatformRoleAction, SetTicketStatusAction, StopSponsorshipAction, SuspendUserAction, UnsuspendUserAction, VerifyCommunityAction, VerifyOrganizationAction } from "@/app/(app)/platform/actions";
import { PlacePicker } from "@/features/account/place-picker";
import { DecisionDialog, type DecisionKind } from "@/features/moderation/decision-dialog";
import { ConflictNotice, useBase } from "@/features/editing/conflict";
import { useT } from "@/i18n/client";
import type { Result } from "@/server/errors";
import type { PlaceOption } from "@/server/services/places";
import { Button } from "@/ui/button";
import { ConfirmDialog, Dialog } from "@/ui/dialog";
import { Choices, Field, Input, Select, Switch, Textarea } from "@/ui/form";
import { useAction } from "@/ui/toast";

export function ReasonButton(Props: { Label: string; Title: string; Description?: string; FieldLabel: string; Hint?: string; Success: string; Kind?: "primary" | "secondary" | "ghost" | "danger"; Size?: "sm" | "md"; IsDangerous?: boolean; Extra?: ReactNode; OnSubmit: (Reason: string) => Promise<Result<unknown>> }) {
	const T = useT();
	const { Run, IsWorking, Failure } = useAction();
	const [IsOpen, SetIsOpen] = useState(false);
	const [Reason, SetReason] = useState("");
	return (
		<>
			<Button Kind={Props.Kind ?? "secondary"} Size={Props.Size ?? "sm"} onClick={() => SetIsOpen(true)}>{Props.Label}</Button>
			<Dialog
				IsOpen={IsOpen}
				OnClose={() => SetIsOpen(false)}
				Title={Props.Title}
				Description={Props.Description}
				Footer={
					<>
						<Button onClick={() => SetIsOpen(false)}>{T("Cancel")}</Button>
						<Button Kind={Props.IsDangerous ? "danger" : "primary"} IsLoading={IsWorking} onClick={async () => {
							const Outcome = await Run(() => Props.OnSubmit(Reason), { Success: Props.Success, IsInline: true });
							if (!Outcome.Ok) return;
							SetIsOpen(false);
							SetReason("");
						}}>{Props.Label}</Button>
					</>
				}
			>
				<div className="space-y-5">
					{Props.Extra}
					<Field Label={Props.FieldLabel} Hint={Props.Hint} Error={Failure?.Error}><Textarea value={Reason} maxLength={1000} onChange={(Event) => SetReason(Event.target.value)} /></Field>
				</div>
			</Dialog>
		</>
	);
}

function DaysFromNow(Days: number) {
	return new Date(Date.now() + Days * 86_400_000).toISOString().slice(0, 10);
}

export function SuspendButton(Props: { UserId: string; Name: string }) {
	const T = useT();
	const [Until, SetUntil] = useState(() => DaysFromNow(7));
	return (
		<ReasonButton
			Label={T("Suspend")}
			Title={T("Suspend {name}", { name: Props.Name })}
			Description={T("They can still sign in, read, export their data, and appeal. They cannot post, comment, or message.")}
			FieldLabel={T("Reason")}
			Hint={T("The person reads this word for word.")}
			Success={T("Account suspended")}
			Size="md"
			Kind="secondary"
			IsDangerous
			OnSubmit={(Reason) => SuspendUserAction(Props.UserId, Reason, Until)}
			Extra={
				<div className="space-y-3">
					<Choices Label={T("Length")} Options={[{ Value: "7", Label: T("7 days") }, { Value: "30", Label: T("30 days") }, { Value: "90", Label: T("90 days") }, { Value: "365", Label: T("1 year") }]} Selected={(["7", "30", "90", "365"] as const).filter((Days) => DaysFromNow(Number(Days)) === Until)} OnChange={(Next) => SetUntil(DaysFromNow(Number(Next[0])))} />
					<Field Label={T("Last day of the suspension")}><Input type="date" value={Until} min={DaysFromNow(0)} max={DaysFromNow(365)} onChange={(Event) => SetUntil(Event.target.value)} /></Field>
				</div>
			}
		/>
	);
}

export function UnsuspendButton(Props: { UserId: string; Name: string }) {
	const T = useT();
	return <ReasonButton Label={T("Lift suspension")} Title={T("Lift the suspension of {name}", { name: Props.Name })} FieldLabel={T("Why")} Hint={T("Saved in the audit log.")} Success={T("Suspension lifted")} Size="md" OnSubmit={(Reason) => UnsuspendUserAction(Props.UserId, Reason)} />;
}

export function RoleSelect(Props: { UserId: string; Name: string; Role: "user" | "support" | "moderator" | "admin" }) {
	const T = useT();
	const { Run } = useAction();
	const [Wanted, SetWanted] = useState<typeof Props.Role | null>(null);
	const Names = { user: T("No platform role"), support: T("Support"), moderator: T("Platform moderator"), admin: T("Platform administrator") };
	return (
		<>
			<Select aria-label={T("Platform role")} className="w-56" value={Props.Role} onChange={(Event) => SetWanted(Event.target.value as typeof Props.Role)}>{Object.entries(Names).map(([Key, Label]) => <option key={Key} value={Key}>{Label}</option>)}</Select>
			<ConfirmDialog IsOpen={Wanted !== null} OnClose={() => SetWanted(null)} Title={T("Change the role of {name}?", { name: Props.Name })} Description={T("New role: {role}. The change applies at once and is saved in the audit log.", { role: Names[Wanted ?? "user"] })} ConfirmLabel={T("Change role")} OnConfirm={() => Run(() => SetPlatformRoleAction(Props.UserId, Wanted!), { Success: T("Role changed") })} />
		</>
	);
}

export function CommunityButtons(Props: { Id: string; Name: string; IsVerified: boolean; IsClosed: boolean }) {
	const T = useT();
	const { Run, IsWorking } = useAction();
	const [IsAsking, SetIsAsking] = useState(false);
	if (Props.IsClosed) return <Button Size="sm" IsLoading={IsWorking} onClick={() => Run(() => RestoreCommunityAction(Props.Id), { Success: T("Community restored") })}>{T("Restore")}</Button>;
	return (
		<span className="flex flex-col items-end gap-1 sm:flex-row sm:justify-end">
			<Button Size="sm" onClick={() => SetIsAsking(true)}>{Props.IsVerified ? T("Unverify") : T("Verify")}</Button>
			<ReasonButton Label={T("Close")} Kind="ghost" Title={T("Close {name}", { name: Props.Name })} Description={T("Members lose access until it is restored. Nothing is deleted. Administrators get the reason.")} FieldLabel={T("Reason")} Success={T("Community closed")} IsDangerous OnSubmit={(Reason) => CloseCommunityAction(Props.Id, Reason)} />
			<ConfirmDialog IsOpen={IsAsking} OnClose={() => SetIsAsking(false)} Title={Props.IsVerified ? T("Remove verification of {name}?", { name: Props.Name }) : T("Verify {name}?", { name: Props.Name })} Description={Props.IsVerified ? T("The verified mark disappears and administrators are told.") : T("Only verify after checking that the people who run it represent this place. Residents trust the mark.")} ConfirmLabel={Props.IsVerified ? T("Remove verification") : T("Verify")} OnConfirm={() => Run(() => VerifyCommunityAction(Props.Id, !Props.IsVerified), { Success: T("Saved") })} />
		</span>
	);
}

export function VerifyOrganizationButton(Props: { Id: string; Name: string; IsVerified: boolean }) {
	const T = useT();
	const { Run } = useAction();
	const [IsAsking, SetIsAsking] = useState(false);
	return (
		<>
			<Button Size="sm" onClick={() => SetIsAsking(true)}>{Props.IsVerified ? T("Unverify") : T("Verify")}</Button>
			<ConfirmDialog IsOpen={IsAsking} OnClose={() => SetIsAsking(false)} Title={Props.IsVerified ? T("Remove verification of {name}?", { name: Props.Name }) : T("Verify {name}?", { name: Props.Name })} Description={Props.IsVerified ? T("The verified mark disappears.") : T("Only verify after checking that the people who run it represent this organization. Residents trust the mark.")} ConfirmLabel={Props.IsVerified ? T("Remove verification") : T("Verify")} OnConfirm={() => Run(() => VerifyOrganizationAction(Props.Id, !Props.IsVerified), { Success: T("Saved") })} />
		</>
	);
}

export function ClaimButtons(Props: { Id: string; Business: string; Person: string; Rivals: number }) {
	const T = useT();
	const { Run } = useAction();
	const [IsAsking, SetIsAsking] = useState(false);
	return (
		<div className="flex flex-wrap items-start gap-2">
			<Button Size="sm" Kind="primary" onClick={() => SetIsAsking(true)}>{T("Approve")}</Button>
			<ReasonButton Label={T("Decline")} Title={T("Decline the request for {name}", { name: Props.Business })} FieldLabel={T("Reason")} Hint={T("The person reads this word for word.")} Success={T("Request declined")} OnSubmit={(Reason) => DecideClaimAction(Props.Id, false, Reason)} />
			<ConfirmDialog IsOpen={IsAsking} OnClose={() => SetIsAsking(false)} Title={T("Hand over {business} to {person}?", { business: Props.Business, person: Props.Person })} Description={`${T("They will manage the page and answer reviews. The page gets the verified mark.")}${Props.Rivals > 0 ? ` ${T.Count(Props.Rivals, "{n} other request for this business is declined.", "{n} other requests for this business are declined.")}` : ""}`} ConfirmLabel={T("Approve")} OnConfirm={() => Run(() => DecideClaimAction(Props.Id, true), { Success: T("Request approved") })} />
		</div>
	);
}

export function RemoveOwnerButton(Props: { BusinessId: string; Business: string; Person: string }) {
	const T = useT();
	return <ReasonButton Label={T("Remove the manager")} IsDangerous Title={T("Remove {person} from {business}?", { person: Props.Person, business: Props.Business })} Description={T("They lose access to the page at once. The page stays without the verified mark, waiting and running sponsorships stop, and someone else can ask to manage it.")} FieldLabel={T("Reason")} Hint={T("The person reads this word for word.")} Success={T("The manager was removed")} OnSubmit={(Reason) => RemoveOwnerAction(Props.BusinessId, Reason)} />;
}

export function ChangeButtons(Props: { Id: string; Name: string; IsFlagged: boolean }) {
	const T = useT();
	const { Run } = useAction();
	const [IsAsking, SetIsAsking] = useState(false);
	return (
		<div className="flex flex-wrap items-start gap-2">
			<Button Size="sm" Kind="primary" onClick={() => SetIsAsking(true)}>{T("Approve")}</Button>
			<ReasonButton Label={T("Decline")} Title={T("Decline the name {name}", { name: Props.Name })} FieldLabel={T("Reason")} Hint={T("The person reads this word for word.")} Success={T("Request declined")} OnSubmit={(Reason) => DecideChangeAction(Props.Id, false, Reason)} />
			<ConfirmDialog IsOpen={IsAsking} OnClose={() => SetIsAsking(false)} Title={T("Show {name} with the verified mark?", { name: Props.Name })} Description={Props.IsFlagged ? T("This name sounds official or matches another name here. Approve it only if you are sure the business may use it.") : T("Neighbors see the new name at once. A running sponsorship pauses until you check it.")} ConfirmLabel={T("Approve")} OnConfirm={() => Run(() => DecideChangeAction(Props.Id, true), { Success: T("Request approved") })} />
		</div>
	);
}

function PriceDialog(Props: { IsOpen: boolean; OnClose: () => void; Title: string; Description: string; Label: string; PriceCents: number | null; IsFixed?: boolean; ConfirmLabel: string; Success: string; OnConfirm: (Cents: number | null) => Promise<Result<unknown>> }) {
	const T = useT();
	const { Run, IsWorking, Failure } = useAction();
	const [Text, SetText] = useState(Props.PriceCents === null ? "" : String(Props.PriceCents / 100).replace(".", T.Language === "sk" ? "," : "."));
	const Amount = /^\d{1,6}([.,]\d{1,2})?$/.test(Text.replace(/[\s€]/g, "")) ? Math.round(Number(Text.replace(/[\s€]/g, "").replace(",", ".")) * 100) : null;
	const [IsMissing, SetIsMissing] = useState(false);
	return (
		<Dialog IsOpen={Props.IsOpen} OnClose={Props.OnClose} Size="sm" Title={Props.Title} Description={Props.Description} Footer={<><Button onClick={Props.OnClose}>{T("Cancel")}</Button><Button Kind="primary" IsLoading={IsWorking} onClick={async () => {
			if (!Props.IsFixed && Amount === null) return SetIsMissing(true);
			const Outcome = await Run(() => Props.OnConfirm(Props.IsFixed ? null : Amount), { Success: Props.Success, IsInline: true });
			if (Outcome.Ok) Props.OnClose();
		}}>{Props.ConfirmLabel}</Button></>}>
			{Props.IsFixed ? Failure && <p role="alert" className="text-sm text-danger">{Failure.Error}</p> : (
				<Field Label={Props.Label} Error={IsMissing && Amount === null ? T("Enter the price you agreed on, for example 40.") : Failure?.Error}>
					<span className="relative block"><Input value={Text} inputMode="decimal" autoComplete="off" className="pr-9" aria-label={Props.Label} onChange={(Event) => SetText(Event.target.value)} /><span aria-hidden className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-muted">€</span></span>
				</Field>
			)}
		</Dialog>
	);
}

export function PlaceBusinessForm(Props: { BusinessId: string; Name: string }) {
	const T = useT();
	const [Place, SetPlace] = useState<PlaceOption | null>(null);
	const { Run, IsWorking } = useAction();
	return (
		<form className="flex w-full max-w-sm items-end gap-2" onSubmit={(Event) => { Event.preventDefault(); if (Place) void Run(() => PlaceBusinessAction(Props.BusinessId, Place.Id), { Success: T("Place saved") }); }}>
			<div className="min-w-0 flex-1"><PlacePicker Label={T("Town or neighborhood of {name}", { name: Props.Name })} IsLabelHidden Value={Place} OnChange={SetPlace} /></div>
			<Button type="submit" IsLoading={IsWorking} disabled={!Place}>{T("Save")}</Button>
		</form>
	);
}

export function SponsorshipButtons(Props: { Id: string; Title: string; Status: "pending" | "approved" | "rejected"; PriceCents: number | null; IsPaid: boolean; IsPaused: boolean; IsLive: boolean; CanRecordPayment: boolean }) {
	const T = useT();
	const [IsAsking, SetIsAsking] = useState(false);
	const Stop = <ReasonButton Label={T("Stop now")} IsDangerous Title={T("Stop {title}?", { title: Props.Title })} Description={T("Nobody sees it from this moment, and it cannot be started again.")} FieldLabel={T("Reason")} Hint={T("The person reads this word for word.")} Success={T("Stopped")} OnSubmit={(Reason) => StopSponsorshipAction(Props.Id, Reason)} />;
	if (Props.Status === "approved" && !Props.IsPaused) {
		if (!Props.IsLive) return null;
		return (
			<>
				<div className="flex flex-wrap items-start gap-2">{!Props.IsPaid && Props.CanRecordPayment && <Button Size="sm" onClick={() => SetIsAsking(true)}>{T("Record payment")}</Button>}{Stop}</div>
				<PriceDialog IsOpen={IsAsking} OnClose={() => SetIsAsking(false)} Title={T("Record a payment?")} Description={T("Only do this after the money arrived. The sponsorship starts showing on its start date.")} Label={T("Amount received")} PriceCents={Props.PriceCents} ConfirmLabel={T("Record payment")} OnConfirm={(Cents) => RecordSponsorshipPaymentAction(Props.Id, Cents)} Success={T("Payment recorded")} />
			</>
		);
	}
	if (Props.Status !== "pending" && !Props.IsPaused) return null;
	return (
		<div className="flex flex-wrap items-start gap-2">
			<Button Size="sm" Kind="primary" onClick={() => SetIsAsking(true)}>{T("Approve")}</Button>
			<PriceDialog IsOpen={IsAsking} OnClose={() => SetIsAsking(false)} Title={T("Approve {title}?", { title: Props.Title })} Description={Props.IsPaid ? T("It is already paid. It continues with the new look, and the paused time is added at the end.") : T("Agree on the price with the business first. The owner sees the price, and nothing runs before the payment is recorded.")} Label={T("Agreed price")} PriceCents={Props.PriceCents} IsFixed={Props.IsPaid} ConfirmLabel={T("Approve")} OnConfirm={(Cents) => DecideSponsorshipAction(Props.Id, true, "", Cents)} Success={T("Sponsorship approved")} />
			<ReasonButton Label={T("Decline")} Title={T("Decline \"{title}\"", { title: Props.Title })} FieldLabel={T("Reason")} Hint={T("The person reads this word for word.")} Success={T("Sponsorship declined")} OnSubmit={(Reason) => DecideSponsorshipAction(Props.Id, false, Reason)} />
		</div>
	);
}

export function ApplicationButtons(Props: { UserId: string }) {
	const T = useT();
	const [IsAsking, SetIsAsking] = useState(false);
	const { Run, IsWorking } = useAction();
	return (
		<div className="flex items-start gap-2">
			<Button Size="sm" Kind="primary" disabled={IsWorking} onClick={() => Run(() => DecideApplicationAction(Props.UserId, true), { Success: T("Ambassador approved") })}>{T("Approve")}</Button>
			<Button Size="sm" disabled={IsWorking} onClick={() => SetIsAsking(true)}>{T("Decline")}</Button>
			<ConfirmDialog IsOpen={IsAsking} OnClose={() => SetIsAsking(false)} Title={T("Decline this application?")} Description={T("The person is told.")} ConfirmLabel={T("Decline")} IsDangerous OnConfirm={() => Run(() => DecideApplicationAction(Props.UserId, false), { Success: T("Application declined") })} />
		</div>
	);
}

type EscalationAction = Exclude<DecisionKind, "escalate" | "remove_member">;

export function EscalationButton(Props: { ReportId: string; HasContent: boolean; IsRemoved: boolean; HasPerson: boolean; HasCommunity: boolean; IsAccountDeleted?: boolean }) {
	const T = useT();
	const [IsOpen, SetIsOpen] = useState(false);
	const Kinds: EscalationAction[] = [
		...(Props.IsAccountDeleted ? (["confirm"] as const) : []),
		"dismiss",
		...(Props.HasContent ? [Props.IsRemoved ? ("restore" as const) : ("remove" as const)] : []),
		...(Props.HasPerson ? (["warn"] as const) : []),
		...(Props.HasPerson && Props.HasCommunity ? (["restrict", "ban"] as const) : []),
		...(Props.HasPerson ? (["suspend"] as const) : []),
		...(Props.HasCommunity ? (["return"] as const) : []),
	];
	return (
		<>
			<Button Kind="primary" Size="sm" onClick={() => SetIsOpen(true)}>{T("Decide")}</Button>
			<DecisionDialog IsOpen={IsOpen} OnClose={() => SetIsOpen(false)} Title={T("Decide this case")} Kinds={Kinds} HasContent={Props.HasContent && !Props.IsRemoved} Rules={[]} OnDecide={({ Kind, ...Value }) => DecideEscalationAction(Props.ReportId, { Action: Kind, ...Value })} />
		</>
	);
}

export function TicketButtons(Props: { Id: string; Email: string; Status: string }) {
	const T = useT();
	const { Run, IsWorking } = useAction();
	const [IsAsking, SetIsAsking] = useState(false);
	if (Props.Status === "closed") return <Button Size="sm" IsLoading={IsWorking} onClick={() => Run(() => SetTicketStatusAction(Props.Id, "open"), { Success: T("Ticket reopened") })}>{T("Reopen")}</Button>;
	return (
		<div className="flex flex-wrap items-start gap-2">
			<ReasonButton Label={T("Answer")} Kind="primary" Title={T("Answer by email")} Description={T("Goes to {email} and closes the ticket.", { email: Props.Email })} FieldLabel={T("Your answer")} Success={T("Answer queued for sending")} OnSubmit={(Reply) => AnswerTicketAction(Props.Id, Reply)} />
			<Button Size="sm" Kind="ghost" onClick={() => SetIsAsking(true)}>{T("Close without an answer")}</Button>
			<ConfirmDialog IsOpen={IsAsking} OnClose={() => SetIsAsking(false)} Title={T("Close without an answer?")} Description={T("The person is told that it was closed and can write again. You can reopen it under Closed.")} ConfirmLabel={T("Close the ticket")} OnConfirm={() => Run(() => SetTicketStatusAction(Props.Id, "closed"), { Success: T("Ticket closed") })} />
		</div>
	);
}

export function FlagEditor(Props: { Flag?: { Key: string; Description: string; Enabled: boolean; Slugs: string[] } }) {
	const T = useT();
	const { Run, IsWorking, Failure, ErrorFor } = useAction();
	const [IsOpen, SetIsOpen] = useState(false);
	const [IsDeleting, SetIsDeleting] = useState(false);
	const Blank = { Key: "", Description: "", Enabled: false, Slugs: [] as string[] };
	const [Values, SetValues] = useState(Props.Flag ?? Blank);
	const Pick = (Item: typeof Blank) => ({ Description: Item.Description, Enabled: Item.Enabled, Slugs: [...Item.Slugs].sort() });
	const Saved = useBase(Pick(Values));
	return (
		<>
			<Button Size={Props.Flag ? "sm" : "md"} Kind={Props.Flag ? "secondary" : "primary"} onClick={() => { SetValues(Props.Flag ?? Blank); Saved.SetBase(Pick(Props.Flag ?? Blank)); SetIsOpen(true); }}>{Props.Flag ? T("Edit") : T("New flag")}</Button>
			<Dialog
				IsOpen={IsOpen}
				OnClose={() => SetIsOpen(false)}
				Title={Props.Flag ? T("Edit flag") : T("New flag")}
				Footer={
					<>
						{Props.Flag && <Button Kind="ghost" className="mr-auto -ml-3 text-danger" onClick={() => SetIsDeleting(true)}>{T("Delete")}</Button>}
						<Button Kind="primary" IsLoading={IsWorking} onClick={async () => {
							const Outcome = await Run(() => SaveFlagAction({ ...Values, Slugs: Values.Slugs.map((Slug) => Slug.trim()).filter(Boolean) }, Props.Flag ? Saved.Base : {}), { Success: T("Flag saved"), IsInline: true });
							Saved.Check(Outcome);
							if (Outcome.Ok) SetIsOpen(false);
						}}>{T("Save")}</Button>
					</>
				}
			>
				<div className="space-y-5">
					<Field Label={T("Key")} Hint={T("Used in code. It cannot be changed later.")} Error={ErrorFor("Key")}><Input value={Values.Key} disabled={Boolean(Props.Flag)} className="font-mono" autoCapitalize="none" spellCheck={false} onChange={(Event) => SetValues({ ...Values, Key: Event.target.value })} /></Field>
					<Field Label={T("What it controls")} Error={ErrorFor("Description")}><Input value={Values.Description} maxLength={200} onChange={(Event) => SetValues({ ...Values, Description: Event.target.value })} /></Field>
					<Switch Label={T("On")} Checked={Values.Enabled} OnChange={(Enabled) => SetValues({ ...Values, Enabled })} />
					<Field Label={T("Only for these communities")} IsOptional={T("optional")} Hint={T("One community address per line, for example lipova-12. Leave empty for everyone.")} Error={ErrorFor("Slugs")}><Textarea className="font-mono text-sm" value={Values.Slugs.join("\n")} onChange={(Event) => SetValues({ ...Values, Slugs: Event.target.value.split("\n") })} /></Field>
					<ConflictNotice Current={Saved.Conflict} Mine={Pick(Values)} OnKeep={Saved.Keep} Labels={{ Description: T("What it controls"), Enabled: { Label: T("On"), Show: (Value) => (Value ? T("On") : T("Off")) }, Slugs: { Label: T("Only for these communities"), Show: (Value) => (Value as string[]).join("\n") } }} />
					{Failure && !Saved.Conflict && !["Key", "Description", "Slugs"].includes(Failure.Field ?? "") && <p role="alert" className="text-sm text-danger">{Failure.Error}</p>}
				</div>
			</Dialog>
			{Props.Flag && <ConfirmDialog IsOpen={IsDeleting} OnClose={() => SetIsDeleting(false)} Title={T("Delete {name}?", { name: Props.Flag.Key })} Description={T("Code that asks for this flag will treat it as off.")} ConfirmLabel={T("Delete")} IsDangerous OnConfirm={async () => {
				const Outcome = await Run(() => DeleteFlagAction(Props.Flag!.Key), { Success: T("Flag deleted") });
				if (Outcome.Ok) SetIsOpen(false);
			}} />}
		</>
	);
}
