"use client";

import { Ban, BellOff, Bell, Ellipsis, Flag, MessageCircle, UserCheck, UserPlus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { ContactButton } from "@/features/inbox/contact-button";
import { ReportDialog } from "@/features/moderation/report-dialog";
import { useT } from "@/i18n/client";
import { Button, LinkButton } from "@/ui/button";
import { ConfirmDialog } from "@/ui/dialog";
import { Menu, type MenuItem } from "@/ui/menu";
import { useAction, useToast } from "@/ui/toast";

import { Relate } from "./actions";

export function ProfileActions(Props: { PersonId: string; Name: string; IsNeighbor: boolean; CanMessage: boolean; IsRequest?: boolean; ConversationId: string | null; IsFollowing: boolean; IsMuted: boolean; IsBlocked: boolean; CommunityId?: string }) {
	const T = useT();
	const Router = useRouter();
	const ShowToast = useToast();
	const { Run, IsWorking } = useAction();
	const [Open, SetOpen] = useState<"report" | "block" | null>(null);
	const First = Props.Name.split(" ")[0]!;
	const Change = async (Kind: "follow" | "mute" | "block", IsOn: boolean, Success: string) => {
		if ((await Run(() => Relate(Props.PersonId, Kind, IsOn), { Success })).Ok) Router.refresh();
	};
	const Items: MenuItem[] = [
		Props.IsMuted ? { Label: T("Unmute"), Icon: <Bell />, OnSelect: () => Change("mute", false, T("Unmuted")) } : { Label: T("Mute"), Hint: T("Hide their posts from you"), Icon: <BellOff />, OnSelect: () => Change("mute", true, T("Muted. They will not know.")) },
		{ Label: T("Report"), Icon: <Flag />, OnSelect: () => SetOpen("report") },
		...(Props.IsBlocked ? [] : [{ Label: T("Block"), Icon: <Ban />, IsDangerous: true, OnSelect: () => SetOpen("block") }]),
	];
	return (
		<div className="flex flex-wrap items-center gap-2">
			{Props.IsBlocked && <Button IsLoading={IsWorking} onClick={() => Change("block", false, T("Unblocked"))}>{T("Unblock")}</Button>}
			{Props.CanMessage ? <ContactButton UserId={Props.PersonId} Label={Props.IsRequest ? T("Send a message request") : T("Message {name}", { name: First })} Note={Props.IsRequest ? T("{name} sees your message first and decides whether to accept it.", { name: First }) : undefined} Kind="primary" /> : Props.ConversationId && <LinkButton href={Props.IsBlocked ? `/settings/blocked/${Props.PersonId}` : `/messages/${Props.ConversationId}`} Icon={<MessageCircle />}>{Props.IsBlocked ? T("See your conversations") : T("See your conversation")}</LinkButton>}
			{Props.IsNeighbor && <Button Icon={Props.IsFollowing ? <UserCheck /> : <UserPlus />} aria-pressed={Props.IsFollowing} IsLoading={IsWorking} onClick={() => Change("follow", !Props.IsFollowing, Props.IsFollowing ? T("You no longer follow {name}", { name: First }) : T("You follow {name} now", { name: First }))}>{Props.IsFollowing ? T("Following") : T("Follow")}</Button>}
			<Menu Label={T("More options")} Trigger={<Ellipsis />} Items={Items} Align="end" Width="w-60" />
			<ReportDialog Target={{ UserId: Props.PersonId }} Person={Props.IsBlocked ? null : { Id: Props.PersonId, Name: Props.Name }} CommunityId={Props.CommunityId} IsOpen={Open === "report"} OnClose={() => SetOpen(null)} />
			<ConfirmDialog IsOpen={Open === "block"} OnClose={() => SetOpen(null)} Title={T("Block {name}?", { name: First })} Description={T("You will not see each other's posts, comments, or profiles, and you cannot write to each other. They are not told. You can undo this in Settings.")} ConfirmLabel={T("Block")} IsDangerous OnConfirm={async () => {
				if (!(await Run(() => Relate(Props.PersonId, "block", true))).Ok) return;
				ShowToast(T("Blocked"), { Action: { Label: T("Report"), OnSelect: () => SetOpen("report") } });
				Router.refresh();
			}} />
		</div>
	);
}
