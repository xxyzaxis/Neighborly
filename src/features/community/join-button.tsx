"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { useT } from "@/i18n/client";
import { Button } from "@/ui/button";
import { Dialog } from "@/ui/dialog";
import { Field, Textarea } from "@/ui/form";
import { useAction, useToast } from "@/ui/toast";

import { CancelRequest, Join } from "./actions";
import { HomeFields } from "./home-fields";
import type { Kind } from "./labels";

export function JoinButton(Props: { CommunityId: string; Slug: string; Name: string; Kind: Kind; IsPublic: boolean; Status: "pending" | "active" | "banned" | null; AwaitsEmail?: boolean; IsAgain?: boolean; IsLead?: boolean; Label?: string; To?: string }) {
	const T = useT();
	const Router = useRouter();
	const { Run, IsWorking, Failure } = useAction();
	const [IsOpen, SetIsOpen] = useState(false);
	const [Note, SetNote] = useState("");
	const [Home, SetHome] = useState({ Flat: "", Entrance: "" });
	const ShowToast = useToast();
	const Tone = Props.IsLead ? "primary" : "secondary";
	if (Props.Status === "pending") {
		return (
			<div className="flex flex-wrap items-center gap-x-3 gap-y-1">
				<span className="text-sm text-muted">{Props.AwaitsEmail ? T("Confirm your email to get in") : T("Waiting for approval")}</span>
				<Button Size="sm" IsLoading={IsWorking} aria-label={T("Cancel the request to join {name}", { name: Props.Name })} onClick={() => Run(() => CancelRequest(Props.CommunityId), { Success: T("Request cancelled.") })}>{T("Cancel request")}</Button>
			</div>
		);
	}
	const Arrive = (Outcome: { Status: "active" | "pending"; AwaitsEmail: boolean }) => {
		if (Outcome.Status === "active") {
			ShowToast(T("Welcome to {name}.", { name: Props.Name }));
			Router.push(Props.To ?? `/c/${Props.Slug}`);
		} else ShowToast(Outcome.AwaitsEmail ? T("Confirm your email and you are in.") : T("Your request is with the administrators."));
	};
	if (Props.IsPublic && !Props.IsAgain) {
		return (
			<Button Kind={Tone} Size={Props.IsLead ? "md" : "sm"} IsLoading={IsWorking} aria-label={Props.Label ?? T("Join {name}", { name: Props.Name })} onClick={async () => {
				const Outcome = await Run(() => Join(Props.CommunityId));
				if (Outcome.Ok) Arrive(Outcome.Data);
			}}>{Props.Label ?? T("Join")}</Button>
		);
	}
	return (
		<>
			<Button Kind={Tone} Size={Props.IsLead ? "md" : "sm"} aria-label={Props.Label ?? T("Ask to join {name}", { name: Props.Name })} onClick={() => SetIsOpen(true)}>{Props.IsAgain ? T("Write to the administrators and ask again") : (Props.Label ?? T("Ask to join"))}</Button>
			<Dialog
				IsOpen={IsOpen}
				OnClose={() => SetIsOpen(false)}
				Title={T("Ask to join {name}", { name: Props.Name })}
				Description={T("An administrator will look at your request.")}
				Footer={<><Button onClick={() => SetIsOpen(false)}>{T("Cancel")}</Button><Button Kind="primary" IsLoading={IsWorking} onClick={async () => {
					const Outcome = await Run(() => Join(Props.CommunityId, Note, Home), { IsInline: true });
					if (!Outcome.Ok) return;
					SetIsOpen(false);
					Arrive(Outcome.Data);
				}}>{T("Send request")}</Button></>}
			>
				{Props.Kind === "building" && <HomeFields Value={Home} OnChange={SetHome} className="mb-4" />}
				<Field Label={T("Note for the administrator")} IsOptional={T("optional")} Hint={Props.Kind === "building" ? T("Who you are and since when you live here. Only administrators see it, and it is deleted once they decide.") : T("Only administrators see it, and it is deleted once they decide.")} Error={Failure?.Error}>
					<Textarea value={Note} maxLength={300} onChange={(Event) => SetNote(Event.target.value)} />
				</Field>
			</Dialog>
		</>
	);
}
