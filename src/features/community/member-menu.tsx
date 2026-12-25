"use client";

import { Bell, BellOff, BadgeCheck, LogOut, MoreHorizontal } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { useT } from "@/i18n/client";
import { ConfirmDialog, Dialog } from "@/ui/dialog";
import { LinkButton } from "@/ui/button";
import { Menu } from "@/ui/menu";
import { useAction, useToast } from "@/ui/toast";

import { Leave, Mute, VerifyEmailDomain } from "./actions";

export function MemberMenu(Props: { CommunityId: string; Slug: string; Name: string; IsMuted: boolean; IsOwner: boolean; CanVerifyByEmail: boolean; NeedsNewInvitation: boolean }) {
	const T = useT();
	const Router = useRouter();
	const ShowToast = useToast();
	const { Run } = useAction();
	const [Open, SetOpen] = useState<"leave" | "owner" | null>(null);
	return (
		<>
			<Menu
				Label={T("Options for {name}", { name: Props.Name })}
				Trigger={<MoreHorizontal />}
				TriggerClass="inline-flex size-10 items-center justify-center rounded-md border border-line bg-surface text-muted hover:bg-hover hover:text-ink pointer-coarse:size-11 [&_svg]:size-[18px]"
				Items={[
					{ Label: Props.IsMuted ? T("Unmute") : T("Mute"), Hint: Props.IsMuted ? undefined : T("Official announcements still arrive"), Icon: Props.IsMuted ? <Bell /> : <BellOff />, OnSelect: () => void Run(() => Mute(Props.CommunityId, !Props.IsMuted), { Success: Props.IsMuted ? T("Notifications are on again.") : T("Muted. Only official announcements will notify you.") }) },
					...(Props.CanVerifyByEmail ? [{ Label: T("Verify with my email address"), Icon: <BadgeCheck />, OnSelect: () => void Run(() => VerifyEmailDomain(Props.CommunityId), { Success: T("You are verified.") }) }] : []),
					"divider",
					{ Label: T("Leave community"), Icon: <LogOut />, IsDangerous: true, OnSelect: () => SetOpen("leave") },
				]}
			/>
			<ConfirmDialog
				IsOpen={Open === "leave"}
				OnClose={() => SetOpen((Current) => (Current === "leave" ? null : Current))}
				Title={T("Leave {name}?", { name: Props.Name })}
				Description={Props.NeedsNewInvitation ? T("You will not see its posts anymore. To come back you need a new invitation or approval. What you posted stays until you delete it.") : T("You will not see its posts anymore. You can join again at any time. What you posted stays until you delete it.")}
				ConfirmLabel={T("Leave")}
				IsDangerous
				OnConfirm={async () => {
					const Outcome = await Run(() => Leave(Props.CommunityId), { IsInline: true });
					if (Outcome.Ok) {
						ShowToast(T("You left {name}.", { name: Props.Name }));
						Router.push("/communities");
						Router.refresh();
					} else if (Outcome.Code === "conflict" && Props.IsOwner) SetOpen("owner");
					else ShowToast(Outcome.Error, { Kind: "error" });
				}}
			/>
			<Dialog Size="sm" IsOpen={Open === "owner"} OnClose={() => SetOpen(null)} Title={T("Someone has to take over first")} Footer={<LinkButton Kind="primary" href={`/c/${Props.Slug}/manage/settings#handover`}>{T("Hand over")}</LinkButton>}>
				<p className="text-muted">{T("You are the only owner of {name}. Hand it over to another member, or close it, and then you can leave.", { name: Props.Name })}</p>
			</Dialog>
		</>
	);
}
