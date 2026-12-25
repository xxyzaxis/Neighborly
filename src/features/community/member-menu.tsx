"use client";

import { Bell, BellOff, BadgeCheck, LogOut, MoreHorizontal } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useId, useState } from "react";

import { useT } from "@/i18n/client";
import { Button, LinkButton } from "@/ui/button";
import { Dialog } from "@/ui/dialog";
import { Menu } from "@/ui/menu";
import { useAction, useToast } from "@/ui/toast";

import { FindOwnEvents, Leave, Mute, VerifyEmailDomain } from "./actions";

export function MemberMenu(Props: { CommunityId: string; Slug: string; Name: string; IsMuted: boolean; IsOwner: boolean; CanVerifyByEmail: boolean; NeedsNewInvitation: boolean }) {
	const T = useT();
	const Router = useRouter();
	const ShowToast = useToast();
	const { Run } = useAction();
	const [Open, SetOpen] = useState<"leave" | "owner" | null>(null);
	const [IsDeleting, SetIsDeleting] = useState(false);
	const [IsLeaving, SetIsLeaving] = useState(false);
	const [Events, SetEvents] = useState<{ Id: string; Title: string }[]>([]);
	const Ask = async () => {
		SetOpen("leave");
		const Outcome = await FindOwnEvents(Props.CommunityId).catch(() => null);
		if (Outcome?.Ok) SetEvents(Outcome.Data);
	};
	const Group = useId();
	const Go = async () => {
		SetIsLeaving(true);
		const Outcome = await Run(() => Leave(Props.CommunityId, IsDeleting), { IsInline: true });
		SetIsLeaving(false);
		if (Outcome.Ok) {
			ShowToast(T("You left {name}.", { name: Props.Name }));
			Router.push("/communities");
			Router.refresh();
		} else if (Outcome.Code === "conflict" && Props.IsOwner) SetOpen("owner");
		else ShowToast(Outcome.Error, { Kind: "error" });
	};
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
					{ Label: T("Leave community"), Icon: <LogOut />, IsDangerous: true, OnSelect: () => void Ask() },
				]}
			/>
			<Dialog IsOpen={Open === "leave"} OnClose={() => SetOpen(null)} Title={T("Leave {name}?", { name: Props.Name })} Footer={<><Button onClick={() => SetOpen(null)}>{T("Cancel")}</Button><Button Kind="danger" IsLoading={IsLeaving} onClick={Go}>{T("Leave")}</Button></>}>
				<p className="text-muted">{Props.NeedsNewInvitation ? T("You will not see its posts anymore. To come back you need a new invitation or approval.") : T("You will not see its posts anymore. You can join again at any time.")} {T("Your listings and requests for help end, and you are taken off upcoming events and bookings.")}</p>
				{Events.length > 0 && (
					<div className="mt-4">
						<p className="font-medium">{T("Your events stay planned")}</p>
						<p className="text-sm text-muted">{T("We tell the people who are coming that you left. An administrator can take them over. To call one off, open it and cancel it first.")}</p>
						<ul className="mt-1">{Events.map((Item) => <li key={Item.Id}><Link href={`/events/${Item.Id}`} className="inline-flex min-h-9 items-center font-medium text-brand-ink underline underline-offset-2 pointer-coarse:min-h-11">{Item.Title}</Link></li>)}</ul>
					</div>
				)}
				<fieldset className="mt-4">
					<legend className="mb-1 font-medium">{T("What should happen to what you posted?")}</legend>
					{[{ IsOn: false, Label: T("Keep it"), Hint: T("Members still see it. You can delete it later from your profile.") }, { IsOn: true, Label: T("Delete my posts and comments"), Hint: T("They disappear for everyone. This cannot be undone.") }].map((Item) => (
						<label key={String(Item.IsOn)} className="flex cursor-pointer items-start gap-3 py-1.5">
							<input type="radio" name={Group} checked={IsDeleting === Item.IsOn} onChange={() => SetIsDeleting(Item.IsOn)} className="mt-1 size-4 shrink-0 accent-brand" />
							<span><span className="block">{Item.Label}</span><span className="block text-sm text-muted">{Item.Hint}</span></span>
						</label>
					))}
				</fieldset>
			</Dialog>
			<Dialog Size="sm" IsOpen={Open === "owner"} OnClose={() => SetOpen(null)} Title={T("Someone has to take over first")} Footer={<LinkButton Kind="primary" href={`/c/${Props.Slug}/manage/settings#handover`}>{T("Hand over")}</LinkButton>}>
				<p className="text-muted">{T("You are the only owner of {name}. Hand it over to another member, or close it, and then you can leave.", { name: Props.Name })}</p>
			</Dialog>
		</>
	);
}
