"use client";

import { MessageCircle, Send } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";

import { StartConversationAction } from "@/app/(app)/messages/actions";
import { useT } from "@/i18n/client";
import { Button } from "@/ui/button";
import { Dialog } from "@/ui/dialog";
import { Field, Textarea } from "@/ui/form";
import { useAction } from "@/ui/toast";

export function ContactButton(Props: { UserId: string; Context?: { ListingId: string } | { EventId: string } | { HelpRequestId: string } | { BusinessId: string }; Label: string; Draft?: string; Note?: string; Kind?: "primary" | "secondary" | "ghost"; Size?: "sm" | "md"; className?: string }) {
	const T = useT();
	const Router = useRouter();
	const { Run, IsWorking, Failure } = useAction();
	const [IsOpen, SetIsOpen] = useState(false);
	const [Body, SetBody] = useState(Props.Draft ?? "");
	const Submit = async (Event: FormEvent) => {
		Event.preventDefault();
		if (IsWorking) return;
		const Outcome = await Run(() => StartConversationAction({ UserId: Props.UserId, Context: Props.Context, Body }), { IsInline: true });
		if (!Outcome.Ok) return;
		SetIsOpen(false);
		SetBody("");
		Router.push(`/messages/${Outcome.Data.ConversationId}`);
	};
	return (
		<>
			<Button Kind={Props.Kind} Size={Props.Size} Icon={<MessageCircle />} className={Props.className} onClick={() => SetIsOpen(true)}>{Props.Label}</Button>
			<Dialog IsOpen={IsOpen} OnClose={() => SetIsOpen(false)} Title={Props.Label}>
				<form onSubmit={Submit}>
					<Field Label={T("Your message")} Hint={[Props.Note, T("Only the two of you can read it. Keep addresses and payment details out of the first message.")].filter(Boolean).join(" ")} Error={Failure?.Error}>
						<Textarea autoFocus required maxLength={4000} value={Body} onChange={(Event) => SetBody(Event.target.value)} className="min-h-32" />
					</Field>
					<div className="mt-5 flex justify-end gap-2">
						<Button onClick={() => SetIsOpen(false)}>{T("Cancel")}</Button>
						<Button type="submit" Kind="primary" Icon={<Send />} IsLoading={IsWorking} disabled={Body.trim().length === 0}>{T("Send")}</Button>
					</div>
				</form>
			</Dialog>
		</>
	);
}
