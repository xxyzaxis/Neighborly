"use client";

import { Copy, Mail, MessageSquareText, Share2, UserPlus } from "lucide-react";
import { useState } from "react";

import { useT } from "@/i18n/client";
import { Button } from "@/ui/button";
import { Dialog } from "@/ui/dialog";
import { Skeleton } from "@/ui/display";
import { Checkbox, Field, Input, Textarea } from "@/ui/form";
import { useAction, useToast } from "@/ui/toast";

import { MyInvitation, SendEmails } from "./actions";
import { QrCode } from "./qr";
import { InviteMessage } from "./templates";

export function useCopy() {
	const T = useT();
	const ShowToast = useToast();
	return (Text: string, Success: string) => navigator.clipboard.writeText(Text).then(() => ShowToast(Success), () => ShowToast(T("Your browser blocked copying. Select the text and copy it yourself."), { Kind: "error" }));
}

export function ShareLink(Props: { Url: string; Code: string; Name: string }) {
	const T = useT();
	const CopyText = useCopy();
	const CanShare = typeof navigator !== "undefined" && "share" in navigator;
	return (
		<div className="flex flex-col gap-5 sm:flex-row sm:items-start">
			<QrCode Text={Props.Url} Label={T("QR code for joining {name}", { name: Props.Name })} className="mx-auto size-44 shrink-0 rounded-md border border-line sm:mx-0" />
			<div className="min-w-0 flex-1 space-y-3">
				<Field Label={T("Invitation link")}><Input readOnly value={Props.Url} onFocus={(Event) => Event.target.select()} /></Field>
				<p className="text-sm text-muted">{T("Or type this code at {address}", { address: Props.Url.replace(/^https?:\/\//, "").replace(/\/[^/]+$/, "") })}: <strong className="font-mono text-base tracking-wider text-ink">{Props.Code}</strong></p>
				<div className="flex flex-wrap gap-2">
					<Button Icon={<Copy />} onClick={() => CopyText(Props.Url, T("Link copied."))}>{T("Copy link")}</Button>
					<Button Icon={<MessageSquareText />} onClick={() => CopyText(InviteMessage(T, Props.Name, Props.Url), T("Message copied."))}>{T("Copy a message")}</Button>
					{CanShare && <Button Icon={<Share2 />} onClick={() => navigator.share({ text: InviteMessage(T, Props.Name, Props.Url) }).catch(() => {})}>{T("Share")}</Button>}
				</div>
			</div>
		</div>
	);
}

export function InviteButton(Props: { CommunityId: string; Name: string }) {
	const T = useT();
	const { Run, Failure } = useAction();
	const [IsOpen, SetIsOpen] = useState(false);
	const [Found, SetFound] = useState<{ Code: string; Url: string; Uses: number; NeedsApproval: boolean } | null>(null);
	return (
		<>
			<Button Icon={<UserPlus />} onClick={async () => {
				SetIsOpen(true);
				if (Found) return;
				const Outcome = await Run(() => MyInvitation(Props.CommunityId), { IsInline: true });
				if (Outcome.Ok) SetFound(Outcome.Data);
			}}>{T("Invite")}</Button>
			<Dialog Size="lg" IsOpen={IsOpen} OnClose={() => SetIsOpen(false)} Title={T("Invite neighbors to {name}", { name: Props.Name })}>
				{Failure ? <p role="alert" className="text-danger">{Failure.Error}</p> : Found ? (
					<>
						<ShareLink {...Found} Name={Props.Name} />
						<p className="mt-5 border-t border-line pt-4 text-sm text-muted">
							{Found.NeedsApproval ? T("An administrator approves people who join with your link.") : T("People who open your link join right away.")}{" "}
							{Found.Uses > 0 && T.Count(Found.Uses, "{n} person has joined with your link.", "{n} people have joined with your link.")}
						</p>
					</>
				) : <div className="flex gap-5"><Skeleton className="size-44" /><div className="flex-1 space-y-3"><Skeleton className="h-10" /><Skeleton className="h-10 w-2/3" /></div></div>}
			</Dialog>
		</>
	);
}

export function EmailInvitations(Props: { CommunityId: string; OnDone?: () => void }) {
	const T = useT();
	const { Run, IsWorking, ErrorFor, Failure } = useAction();
	const ShowToast = useToast();
	const [Emails, SetEmails] = useState("");
	const [Message, SetMessage] = useState("");
	const [IsVerified, SetIsVerified] = useState(false);
	return (
		<form className="space-y-4" onSubmit={async (Event) => {
			Event.preventDefault();
			const Outcome = await Run(() => SendEmails(Props.CommunityId, { Emails, Message, GrantsVerified: IsVerified }), { IsInline: true });
			if (!Outcome.Ok) return;
			ShowToast(Outcome.Data.Sent > 0 ? T.Count(Outcome.Data.Sent, "{n} invitation is on its way.", "{n} invitations are on their way.") : T("Everyone on that list was invited in the last two weeks."));
			SetEmails("");
			Props.OnDone?.();
		}}>
			<Field Label={T("Email addresses")} Hint={T("Separate them with commas or new lines. Up to 25 at once.")} Error={ErrorFor("Emails") ?? (Failure && !Failure.Field ? Failure.Error : null)}>
				<Textarea value={Emails} required inputMode="email" autoComplete="off" spellCheck={false} onChange={(Event) => SetEmails(Event.target.value)} className="min-h-20" />
			</Field>
			<Field Label={T("Personal message")} IsOptional={T("optional")}>
				<Textarea value={Message} maxLength={500} onChange={(Event) => SetMessage(Event.target.value)} className="min-h-20" />
			</Field>
			<Checkbox Label={T("I know these people live here. Mark them as verified when they join.")} checked={IsVerified} onChange={(Event) => SetIsVerified(Event.target.checked)} />
			<Button type="submit" Icon={<Mail />} IsLoading={IsWorking}>{T("Send invitations")}</Button>
		</form>
	);
}
