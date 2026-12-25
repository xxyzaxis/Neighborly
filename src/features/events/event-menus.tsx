"use client";

import { CalendarPlus, CalendarX2, ClipboardList, Download, Ellipsis, ExternalLink, Flag, Pencil, Share2, Sparkles } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useSyncExternalStore } from "react";

import { CancelEvent, HighlightEvent, TakeOverEvent } from "@/app/(app)/events/actions";
import { ReportDialog } from "@/features/moderation/report-dialog";
import { useT } from "@/i18n/client";
import { Button, ButtonClass } from "@/ui/button";
import { ConfirmDialog, Dialog } from "@/ui/dialog";
import { Menu, type MenuItem } from "@/ui/menu";
import { useAction, useToast } from "@/ui/toast";

export function CalendarMenu(Props: { EventId: string; GoogleUrl: string; IsWide?: boolean }) {
	const T = useT();
	return (
		<Menu
			Label={T("Add to calendar")}
			Align="start"
			Trigger={<><CalendarPlus aria-hidden />{T("Add to calendar")}</>}
			TriggerClass={`${ButtonClass({ Kind: "secondary" })} w-full`}
			Items={[
				{ Label: T("Calendar file"), Hint: T("Apple Calendar, Outlook, and others"), Icon: <Download />, OnSelect: () => window.location.assign(`/api/calendar/event/${Props.EventId}`) },
				{ Label: T("Google Calendar"), Hint: T("Opens Google in a new tab"), Icon: <ExternalLink />, OnSelect: () => window.open(Props.GoogleUrl, "_blank", "noopener") },
			]}
		/>
	);
}

export function ShareButton(Props: { Title: string; Path: string; IsPublic: boolean; CommunityName: string }) {
	const T = useT();
	const ShowToast = useToast();
	const Share = async () => {
		const Url = new URL(Props.Path, window.location.origin).href;
		if (navigator.share && matchMedia("(pointer: coarse)").matches) {
			await navigator.share({ title: Props.Title, url: Url }).catch(() => {});
			return;
		}
		const IsCopied = await navigator.clipboard.writeText(Url).then(() => true, () => false);
		if (!IsCopied) ShowToast(T("Could not copy the link."), { Kind: "error" });
		else ShowToast(Props.IsPublic ? T("Link copied. Anyone can open it.") : T("Link copied. Only members of {community} can open it.", { community: Props.CommunityName }));
	};
	return <Button Icon={<Share2 aria-hidden />} onClick={Share}>{T("Share")}</Button>;
}

export function TakeOverButton(Props: { EventId: string; Title: string }) {
	const T = useT();
	const Router = useRouter();
	const { Run } = useAction();
	const [IsOpen, SetIsOpen] = useState(false);
	return (
		<>
			<Button Size="sm" onClick={() => SetIsOpen(true)}>{T("Take over")}</Button>
			<ConfirmDialog IsOpen={IsOpen} OnClose={() => SetIsOpen(false)} Title={T("Take over {title}?", { title: Props.Title })} Description={T("You become the organizer of this and all other coming dates. Everyone who answered is told, and their answers stay.")} ConfirmLabel={T("Take over")} OnConfirm={async () => { if ((await Run(() => TakeOverEvent(Props.EventId), { Success: T("You are now the organizer.") })).Ok) Router.refresh(); }} />
		</>
	);
}

export function EventMenu(Props: { EventId: string; CommunityId: string; PostId: string | null; CanManage: boolean; CanCancel: boolean; IsStaff: boolean; IsMine: boolean; IsHighlighted: boolean; IsSeries: boolean; IsOpen: boolean }) {
	const T = useT();
	const Router = useRouter();
	const { Run, IsWorking } = useAction();
	const [Shown, SetShown] = useState<"cancel" | "report" | null>(null);
	const Cancel = async (Scope: "one" | "following") => {
		const Outcome = await Run(() => CancelEvent(Props.EventId, Scope), { Success: T("Cancelled. Everyone who answered has been told.") });
		if (!Outcome.Ok) return;
		SetShown(null);
		Router.refresh();
	};
	const Items: MenuItem[] = [
		...(Props.CanManage && Props.IsOpen ? [{ Label: T("Edit event"), Icon: <Pencil />, Href: `/events/${Props.EventId}/edit` }] : []),
		...(Props.CanManage ? [{ Label: T("Attendees and check-in"), Icon: <ClipboardList />, Href: `/events/${Props.EventId}/manage` }] : []),
		...(Props.IsStaff && Props.IsOpen ? [{ Label: Props.IsHighlighted ? T("Stop highlighting") : T("Highlight in Events"), Icon: <Sparkles />, OnSelect: async () => { if ((await Run(() => HighlightEvent(Props.EventId, !Props.IsHighlighted), { Success: Props.IsHighlighted ? T("No longer highlighted") : T("Shown at the top of Events until it ends") })).Ok) Router.refresh(); } }] : []),
		...(Props.CanCancel && Props.IsOpen ? ([...(Props.CanManage ? (["divider"] as const) : []), { Label: T("Cancel event"), Icon: <CalendarX2 />, IsDangerous: true, OnSelect: () => SetShown("cancel") }] satisfies MenuItem[]) : []),
		...(!Props.IsMine && Props.PostId ? [{ Label: T("Report"), Icon: <Flag />, OnSelect: () => SetShown("report") }] : []),
	];
	if (Items.length === 0) return null;
	return (
		<>
			<Menu Label={T("More options")} Trigger={<Ellipsis />} Items={Items} />
			{Props.PostId && <ReportDialog Target={{ PostId: Props.PostId }} CommunityId={Props.CommunityId} IsOpen={Shown === "report"} OnClose={() => SetShown(null)} />}
			<Dialog
				Size="sm"
				IsOpen={Shown === "cancel"}
				OnClose={() => SetShown(null)}
				Title={T("Cancel this event?")}
				Footer={!Props.IsSeries ? <><Button onClick={() => SetShown(null)}>{T("Keep it")}</Button><Button Kind="danger" IsLoading={IsWorking} onClick={() => Cancel("one")}>{T("Cancel event")}</Button></> : undefined}
			>
				<p className="text-muted">{T("Everyone who answered gets a notification. This cannot be undone.")}</p>
				{Props.IsSeries && (
					<div className="mt-4 flex flex-col gap-2">
						<Button IsLoading={IsWorking} onClick={() => Cancel("one")}>{T("Cancel only this date")}</Button>
						<Button Kind="danger" IsLoading={IsWorking} onClick={() => Cancel("following")}>{T("Cancel this and all later dates")}</Button>
					</div>
				)}
			</Dialog>
		</>
	);
}

export function LocalTime(Props: { StartsAt: string; TimeZone: string }) {
	const T = useT();
	const Zone = useSyncExternalStore(() => () => {}, () => Intl.DateTimeFormat().resolvedOptions().timeZone, () => Props.TimeZone);
	const Show = (TimeZone: string) => new Intl.DateTimeFormat(T.Language === "sk" ? "sk-SK" : "en-US", { timeZone: TimeZone, weekday: "short", hour: "numeric", minute: "2-digit" }).format(new Date(Props.StartsAt));
	if (Show(Zone) === Show(Props.TimeZone)) return null;
	return <p className="mt-1 text-sm text-muted">{T("{time} where you are", { time: Show(Zone) })}</p>;
}
