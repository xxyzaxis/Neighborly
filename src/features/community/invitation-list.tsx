"use client";

import { Copy, Plus, Printer, QrCode as QrIcon } from "lucide-react";
import Link from "next/link";
import { useId, useState } from "react";

import { useT } from "@/i18n/client";
import { Button, IconButton, LinkButton } from "@/ui/button";
import { ConfirmDialog, Dialog } from "@/ui/dialog";
import { Badge } from "@/ui/display";
import { Checkbox, Field, Input, Select } from "@/ui/form";
import { FormatDate } from "@/ui/time";
import { useAction, useToast } from "@/ui/toast";

import { AddInvitation, CheckImport, Import, Revoke } from "./actions";
import { EmailInvitations, ShareLink, useCopy } from "./invite-tools";
import { HomeLabel } from "./labels";

export type InvitationRow = { Id: string; Code: string; Url: string; Label: string; Email: string | null; IsPersonal: boolean; GrantsVerified: boolean; SkipsApproval: boolean; Flat: string; Entrance: string; Uses: number; MaxUses: number | null; ExpiresAt: Date | null; State: "active" | "expired" | "used" | "revoked"; Creator: string | null; CreatedAt: Date };

export function NewInvitation(Props: { CommunityId: string; Slug: string; Name: string; NeedsApproval: boolean }) {
	const T = useT();
	const { Run, IsWorking, ErrorFor, Failure } = useAction();
	const [IsOpen, SetIsOpen] = useState(false);
	const [Label, SetLabel] = useState("");
	const [Uses, SetUses] = useState("");
	const [Days, SetDays] = useState("");
	const [Access, SetAccess] = useState<Access>("approval");
	const [Made, SetMade] = useState<{ Id: string; Code: string; Url: string } | null>(null);
	const Close = () => {
		SetIsOpen(false);
		SetMade(null);
		SetLabel("");
		SetUses("");
		SetDays("");
		SetAccess("approval");
	};
	return (
		<>
			<Button Kind="primary" Icon={<Plus />} onClick={() => SetIsOpen(true)}>{T("New link and code")}</Button>
			<Dialog
				Size={Made ? "lg" : "md"}
				IsOpen={IsOpen}
				OnClose={Close}
				Title={Made ? T("Your invitation is ready") : T("New link and code")}
				Footer={Made ? <><LinkButton href={`/c/${Props.Slug}/manage/invitations/${Made.Id}`} Icon={<Printer />}>{T("Print a poster")}</LinkButton><Button Kind="primary" onClick={Close}>{T("Done")}</Button></> : <><Button onClick={Close}>{T("Cancel")}</Button><Button Kind="primary" IsLoading={IsWorking} onClick={async () => {
					const Outcome = await Run(() => AddInvitation(Props.CommunityId, { Label, GrantsVerified: Access === "verified", SkipsApproval: Access !== "approval", MaxUses: Uses ? Number(Uses) : null, Days: Days ? Number(Days) : null }), { IsInline: true });
					if (Outcome.Ok) SetMade(Outcome.Data);
				}}>{T("Create")}</Button></>}
			>
				{Made ? <ShareLink Url={Made.Url} Code={Made.Code} Name={Props.Name} /> : (
					<div className="space-y-4">
						<Field Label={T("What is it for?")} Hint={T("Only administrators see this name.")} Error={ErrorFor("Label")}><Input value={Label} maxLength={60} placeholder={T("Poster in the entrance hall")} onChange={(Event) => SetLabel(Event.target.value)} /></Field>
						<div className="grid gap-4 sm:grid-cols-2">
							<Field Label={T("Valid for")}><Select value={Days} onChange={(Event) => SetDays(Event.target.value)}><option value="">{T("No end date")}</option>{[7, 30, 90, 365].map((Value) => <option key={Value} value={Value}>{T.Count(Value, "{n} day", "{n} days")}</option>)}</Select></Field>
							<Field Label={T("Number of uses")} Error={ErrorFor("MaxUses")}><Input type="number" inputMode="numeric" min={1} max={10000} value={Uses} placeholder={T("Unlimited")} onChange={(Event) => SetUses(Event.target.value)} /></Field>
						</div>
						<AccessChoice Value={Access} NeedsApproval={Props.NeedsApproval} OnChange={SetAccess} />
						{Failure && !Failure.Field && <p role="alert" className="text-sm text-danger">{Failure.Error}</p>}
					</div>
				)}
			</Dialog>
		</>
	);
}

type Access = "approval" | "direct" | "verified";

export function AccessChoice(Props: { Value: Access; NeedsApproval: boolean; HasVerified?: boolean; OnChange: (Next: Access) => void }) {
	const T = useT();
	const Group = useId();
	const Items: { Value: Access; Label: string; Hint: string }[] = [
		{ Value: "approval", Label: Props.NeedsApproval ? T("An administrator approves each person") : T("People join and stay unverified"), Hint: Props.NeedsApproval ? T("The safe choice for a poster, because couriers and visitors see it too.") : T("The right choice for a poster that anyone can see.") },
		...(Props.NeedsApproval ? [{ Value: "direct" as const, Label: T("People join right away"), Hint: T("Nobody checks who they are. They count as not verified.") }] : []),
		...(Props.HasVerified === false ? [] : [{ Value: "verified" as const, Label: T("People join right away as verified residents"), Hint: T("Choose this only for links that reach residents alone, such as a letter in the mailbox.") }]),
	];
	return (
		<fieldset>
			<legend className="mb-1 text-sm font-medium">{T("What happens when somebody uses it?")}</legend>
			{Items.map((Item) => (
				<label key={Item.Value} className="flex cursor-pointer items-start gap-3 py-1.5">
					<input type="radio" name={Group} checked={Props.Value === Item.Value} onChange={() => Props.OnChange(Item.Value)} className="mt-1 size-4 shrink-0 accent-brand" />
					<span><span className="block">{Item.Label}</span><span className="block text-sm text-muted">{Item.Hint}</span></span>
				</label>
			))}
		</fieldset>
	);
}

export function InvitationList(Props: { Rows: InvitationRow[]; Slug: string; Name: string; NeedsApproval: boolean }) {
	const T = useT();
	const CopyText = useCopy();
	const { Run } = useAction();
	const [Shown, SetShown] = useState<InvitationRow | null>(null);
	const [Ending, SetEnding] = useState<InvitationRow | null>(null);
	const States = { active: "", expired: T("Expired"), used: T("Used up"), revoked: T("Withdrawn") };
	return (
		<>
			<ul className="divide-y divide-line border-y border-line">
				{Props.Rows.map((Row) => (
					<li key={Row.Id} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-2.5">
						<div className="min-w-0 flex-1 basis-56">
							<p className="flex flex-wrap items-center gap-x-2 gap-y-1"><span className={Row.State === "active" ? "font-medium wrap-anywhere" : "wrap-anywhere text-muted"}>{Row.Email ?? (Row.IsPersonal ? T("Personal link of {name}", { name: Row.Creator ?? T("Former member") }) : Row.Label)}</span>{Row.GrantsVerified ? <Badge Tone="brand">{T("Verifies")}</Badge> : Props.NeedsApproval && !Row.IsPersonal && !Row.Email && <Badge Tone={Row.SkipsApproval ? "amber" : "neutral"}>{Row.SkipsApproval ? T("Lets people straight in") : T("Needs approval")}</Badge>}{Row.State !== "active" && <Badge>{States[Row.State]}</Badge>}</p>
							<p className="text-sm text-muted"><span className="font-mono">{Row.Code}</span> · {(Row.Flat || Row.Entrance) && <>{HomeLabel(T, Row)} · </>}{Row.MaxUses === null ? T.Count(Row.Uses, "used once", "used {n} times") : T("{used} of {limit} used", { used: Row.Uses, limit: Row.MaxUses })}{Row.ExpiresAt && Row.State === "active" && ` · ${T("until {date}", { date: FormatDate(Row.ExpiresAt, T.Language) })}`}{Row.Uses > 0 && !Row.Email && <> · <Link href={`/c/${Props.Slug}/manage/members?code=${Row.Id}`} className="font-medium text-brand-ink underline underline-offset-2">{T("Who came")}</Link></>}</p>
						</div>
						{Row.State === "active" && (
							<div className="flex items-center">
								<IconButton Label={T("Copy link")} onClick={() => CopyText(Row.Url, T("Link copied."))}><Copy /></IconButton>
								{!Row.Email && <IconButton Label={T("Show QR code")} onClick={() => SetShown(Row)}><QrIcon /></IconButton>}
								<Button Size="sm" Kind="ghost" onClick={() => SetEnding(Row)}>{T("Withdraw")}</Button>
							</div>
						)}
					</li>
				))}
			</ul>
			<Dialog Size="lg" IsOpen={Shown !== null} OnClose={() => SetShown(null)} Title={Shown?.Label || T("Invitation")} Footer={Shown && <LinkButton href={`/c/${Props.Slug}/manage/invitations/${Shown.Id}`} Icon={<Printer />}>{T("Print a poster")}</LinkButton>}>{Shown && <ShareLink Url={Shown.Url} Code={Shown.Code} Name={Props.Name} />}</Dialog>
			<ConfirmDialog IsOpen={Ending !== null} OnClose={() => SetEnding(null)} Title={T("Withdraw this invitation?")} Description={T("The link, code, and QR code stop working right away. People who already joined stay.")} ConfirmLabel={T("Withdraw")} IsDangerous OnConfirm={() => Run(() => Revoke(Ending!.Id), { Success: T("Invitation withdrawn.") })} />
		</>
	);
}

export function EmailPanel(Props: { CommunityId: string; CanImport: boolean }) {
	const T = useT();
	const ShowToast = useToast();
	const { Run, IsWorking, Failure } = useAction();
	const [Open, SetOpen] = useState<"email" | "import" | null>(null);
	const Checker = useAction();
	const [Chosen, SetFile] = useState<{ Name: string; Text: string } | null>(null);
	const [Found, SetFound] = useState<Extract<Awaited<ReturnType<typeof CheckImport>>, { Ok: true }>["Data"] | null>(null);
	const Reasons = { no_email: T("no email address"), duplicate: T("the same address twice"), too_long: T("flat or entrance is too long") };
	const SaveSkipped = () => {
		const Address = URL.createObjectURL(new Blob([`\uFEFF${Found!.Skipped.map((Row) => `${Row.Line};${Reasons[Row.Reason]};${/^[=+\-@]/.test(Row.Text) ? "'" : ""}${Row.Text}`).join("\r\n")}`], { type: "text/csv" }));
		Object.assign(document.createElement("a"), { href: Address, download: "neighborly-skipped.csv" }).click();
		URL.revokeObjectURL(Address);
	};
	const [HasPermission, SetHasPermission] = useState(false);
	const [IsVerified, SetIsVerified] = useState(false);
	return (
		<>
			<Button onClick={() => SetOpen("email")}>{T("Invite by email")}</Button>
			{Props.CanImport && <Button onClick={() => SetOpen("import")}>{T("Import a list")}</Button>}
			<Dialog IsOpen={Open === "email"} OnClose={() => SetOpen(null)} Title={T("Invite by email")}><EmailInvitations CommunityId={Props.CommunityId} OnDone={() => SetOpen(null)} /></Dialog>
			<Dialog IsOpen={Open === "import"} OnClose={() => SetOpen(null)} Title={T("Import a list")} Description={T("Everyone on the list gets an email with a personal invitation. Nobody is added without agreeing.")} Footer={<><Button onClick={() => SetOpen(null)}>{T("Cancel")}</Button><Button Kind="primary" disabled={!Chosen || !Found || Found.Total === 0} IsLoading={IsWorking} onClick={async () => {
				const Outcome = await Run(() => Import(Props.CommunityId, { Csv: Chosen!.Text, HasPermission, GrantsVerified: IsVerified }), { IsInline: true });
				if (!Outcome.Ok) return;
				ShowToast(T.Count(Outcome.Data.Sent, "{n} invitation is on its way.", "{n} invitations are on their way."));
				SetFile(null);
				SetFound(null);
				SetOpen(null);
			}}>{Found && Found.Total > 0 ? T.Count(Found.Total, "Send {n} invitation", "Send {n} invitations") : T("Send invitations")}</Button></>}>
				<div className="space-y-4">
					<Field Label={T("CSV file")} Hint={T("Any spreadsheet export works, as long as one column has email addresses. Columns named Flat and Entrance are used too. Up to 500 people.")} Error={Checker.Failure?.Error ?? Failure?.Error}>
						<input type="file" accept=".csv,text/csv,text/plain" className="block w-full text-sm file:mr-3 file:h-10 file:rounded-md file:border file:border-line file:bg-surface file:px-4 file:font-medium" onChange={async (Event) => {
							const Picked = Event.target.files?.[0];
							const Text = Picked ? await Picked.text() : "";
							SetFile(Picked ? { Name: Picked.name, Text } : null);
							SetFound(null);
							if (!Picked) return;
							const Outcome = await Checker.Run(() => CheckImport(Props.CommunityId, Text), { IsInline: true });
							if (Outcome.Ok) SetFound(Outcome.Data);
						}} />
					</Field>
					{Found && (
						<div className="rounded-lg bg-sunken px-4 py-3 text-sm">
							<p className="font-medium">{T.Count(Found.Total, "{n} person will get an invitation", "{n} people will get an invitation")}</p>
							<ul className="mt-1 text-muted">{Found.Sample.map((Row) => <li key={Row.Line} className="wrap-anywhere">{[Row.Email, HomeLabel(T, Row)].filter(Boolean).join(" · ")}</li>)}</ul>
							{Found.Invited > 0 && <p className="mt-1.5">{T.Count(Found.Invited, "{n} was invited in the last two weeks and is left out.", "{n} were invited in the last two weeks and are left out.")}</p>}
							{!Found.HasHomes && <p className="mt-1.5 text-muted">{T("No flats or entrances found. Name the columns Flat and Entrance if you want them.")}</p>}
							{Found.Skipped.length > 0 && (
								<details className="mt-1.5" open={Found.Skipped.length <= 5}>
									<summary className="min-h-7 font-medium">{T.Count(Found.Skipped.length, "{n} row is skipped", "{n} rows are skipped")}</summary>
									<ul className="max-h-40 overflow-y-auto">{Found.Skipped.slice(0, 50).map((Row) => <li key={Row.Line} className="wrap-anywhere">{T("Row {n}", { n: Row.Line })}: {Reasons[Row.Reason]} <span className="text-muted">{Row.Text}</span></li>)}</ul>
									<button type="button" onClick={SaveSkipped} className="mt-1 min-h-8 font-medium text-brand-ink underline underline-offset-2">{T("Download the skipped rows")}</button>
								</details>
							)}
						</div>
					)}
					<Checkbox Label={T("These people agreed to be contacted about this community")} checked={HasPermission} onChange={(Event) => SetHasPermission(Event.target.checked)} />
					<Checkbox Label={T("I know these people live here. Mark them as verified when they join.")} checked={IsVerified} onChange={(Event) => SetIsVerified(Event.target.checked)} />
				</div>
			</Dialog>
		</>
	);
}
