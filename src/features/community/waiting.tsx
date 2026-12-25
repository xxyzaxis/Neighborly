"use client";

import { Hourglass, MailCheck } from "lucide-react";
import { useState } from "react";

import { ResendConfirm } from "@/features/account/confirm-email";
import { useT } from "@/i18n/client";
import { Button } from "@/ui/button";
import { ConfirmDialog, Dialog } from "@/ui/dialog";
import { Notice } from "@/ui/display";
import { Field, Textarea } from "@/ui/form";
import { FormatDate } from "@/ui/time";
import { useAction } from "@/ui/toast";

import { CancelRequest, ChangeRequest, EraseMine } from "./actions";
import { HomeFields } from "./home-fields";

type Request = { AwaitsEmail: boolean; Note: string; Flat: string; Entrance: string; CreatedAt: Date };

export function RequestPanel(Props: { CommunityId: string; Name: string; IsBuilding: boolean; Request: Request }) {
	const T = useT();
	const { Run, IsWorking, Failure } = useAction();
	const [IsOpen, SetIsOpen] = useState(false);
	const [Note, SetNote] = useState(Props.Request.Note);
	const [Home, SetHome] = useState({ Flat: Props.Request.Flat, Entrance: Props.Request.Entrance });
	const Cancel = <Button Size="sm" Kind="ghost" IsLoading={IsWorking && !IsOpen} aria-label={T("Cancel the request to join {name}", { name: Props.Name })} onClick={() => Run(() => CancelRequest(Props.CommunityId), { Success: T("Request cancelled.") })}>{T("Cancel request")}</Button>;
	if (Props.Request.AwaitsEmail) {
		return (
			<Notice Tone="amber" Icon={<MailCheck />} className="w-full" Title={T("One step left: confirm your email")}>
				<p>{T("Open the link we sent you and you are in. Until then you do not see the members or their posts, because this community is private.")}</p>
				<div className="mt-3 flex flex-wrap items-center gap-2"><ResendConfirm />{Cancel}</div>
			</Notice>
		);
	}
	return (
		<>
			<Notice Tone="brand" Icon={<Hourglass />} className="w-full" Title={T("Your request is with the administrators")}>
				<p>{T("Sent on {date}. An administrator decides, and we will tell you right away. If it takes more than a few days, add a note, or ask a neighbor for an invitation code.", { date: FormatDate(Props.Request.CreatedAt, T.Language) })}</p>
				{Props.Request.Note && <p className="mt-2 border-l-2 border-line-strong/50 pl-3 whitespace-pre-line">{Props.Request.Note}</p>}
				<div className="mt-3 flex flex-wrap items-center gap-2"><Button Size="sm" onClick={() => SetIsOpen(true)}>{Props.Request.Note ? T("Change the note") : T("Write to the administrators")}</Button>{Cancel}</div>
			</Notice>
			<Dialog IsOpen={IsOpen} OnClose={() => SetIsOpen(false)} Title={T("Write to the administrators")} Footer={<><Button onClick={() => SetIsOpen(false)}>{T("Cancel")}</Button><Button Kind="primary" IsLoading={IsWorking} onClick={async () => {
				const Outcome = await Run(() => ChangeRequest(Props.CommunityId, Note, Home), { IsInline: true, Success: T("The administrators have your note.") });
				if (Outcome.Ok) SetIsOpen(false);
			}}>{T("Send")}</Button></>}>
				{Props.IsBuilding && <HomeFields Value={Home} OnChange={SetHome} className="mb-4" />}
				<Field Label={T("Note for the administrator")} Hint={T("Only administrators see it, and it is deleted once they decide.")} Error={Failure?.Error}><Textarea value={Note} maxLength={300} onChange={(Event) => SetNote(Event.target.value)} /></Field>
			</Dialog>
		</>
	);
}

export function LeftBehind(Props: { CommunityId: string; Name: string; Posts: number; Comments: number }) {
	const T = useT();
	const { Run } = useAction();
	const [IsAsked, SetIsAsked] = useState(false);
	return (
		<section className="mt-7 border-t border-line pt-5">
			<h2 className="text-base">{T("What you left here")}</h2>
			<p className="mt-1 text-muted">{[Props.Posts > 0 && T.Count(Props.Posts, "{n} post", "{n} posts"), Props.Comments > 0 && T.Count(Props.Comments, "{n} comment", "{n} comments")].filter(Boolean).join(", ")}. {T("Members still see it. You can keep it, or delete all of it at once. Your posts are also on your profile, where you can delete them one by one.")}</p>
			<Button className="mt-3 text-danger" onClick={() => SetIsAsked(true)}>{T("Delete everything I posted here")}</Button>
			<ConfirmDialog IsOpen={IsAsked} OnClose={() => SetIsAsked(false)} Title={T("Delete everything you posted in {name}?", { name: Props.Name })} Description={T("Your posts, comments, listings, and requests disappear for everyone. This cannot be undone.")} ConfirmLabel={T("Delete everything")} IsDangerous OnConfirm={() => Run(() => EraseMine(Props.CommunityId), { Success: T("Everything you posted here is deleted.") })} />
		</section>
	);
}
