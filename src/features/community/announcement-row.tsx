"use client";

import { MoreHorizontal } from "lucide-react";
import { useState } from "react";

import { useT } from "@/i18n/client";
import { Button } from "@/ui/button";
import { ConfirmDialog } from "@/ui/dialog";
import { Menu, type MenuItem } from "@/ui/menu";
import { useAction } from "@/ui/toast";

import { EditAnnouncement, Remind } from "./actions";

export function AnnouncementMenu(Props: { Id: string; Title: string; View: "live" | "scheduled" | "expired" | "deleted"; IsPinned: boolean; IsUrgent: boolean; Audience: number; Missing: number; IsConfirming: boolean; WasReminded: boolean }) {
	const T = useT();
	const { Run, IsWorking } = useAction();
	const [Asked, SetAsked] = useState<"end" | "delete" | "publish" | "remind" | null>(null);
	if (Props.View === "deleted") return <Button Size="sm" IsLoading={IsWorking} aria-label={T("Restore {name}", { name: Props.Title })} onClick={() => Run(() => EditAnnouncement(Props.Id, "restore"), { Success: T("Announcement restored.") })}>{T("Restore")}</Button>;
	const Items: MenuItem[] = [
		{ Label: T("Open"), Href: `/p/${Props.Id}` },
		...(Props.View === "live" ? [...(Props.Missing > 0 ? [{ Label: Props.IsConfirming ? T("Remind those who have not confirmed") : T("Remind those who have not read it"), Hint: Props.WasReminded ? T("Sent in the last 24 hours") : undefined, OnSelect: () => SetAsked("remind") }] : []), { Label: T("Correct or change"), Href: `/create?edit=${Props.Id}` }, { Label: Props.IsPinned ? T("Unpin") : T("Pin to the top"), OnSelect: () => void Run(() => EditAnnouncement(Props.Id, Props.IsPinned ? "unpin" : "pin"), { Success: Props.IsPinned ? T("Unpinned.") : T("Pinned to the top.") }) }, { Label: T("End now"), OnSelect: () => SetAsked("end") }] : []),
		...(Props.View === "scheduled" ? [{ Label: T("Publish now"), OnSelect: () => SetAsked("publish") }, { Label: T("Delete"), IsDangerous: true, OnSelect: () => SetAsked("delete") }] : []),
	];
	const Texts = {
		end: { Title: T("End this announcement?"), Text: T("It leaves the feed and moves to past notices, where members can still look it up."), Verb: T("End now"), Done: T("Announcement ended.") },
		delete: { Title: T("Delete this announcement?"), Text: T("It will not be published."), Verb: T("Delete"), Done: T("Announcement deleted.") },
		publish: { Title: T("Publish it now?"), Text: Props.IsUrgent ? T.Count(Props.Audience, "This goes to {n} person now, also if they turned notifications off.", "This goes to {n} people now, also to those who turned notifications off.") : T.Count(Props.Audience, "{n} person gets a notification right away.", "{n} people get a notification right away."), Verb: T("Publish now"), Done: T("Published.") },
		remind: { Title: T("Send a reminder?"), Text: Props.IsConfirming ? T.Count(Props.Missing, "{n} person has not confirmed it yet and gets one more notification. You do not see who it is. You can do this once a day.", "{n} people have not confirmed it yet and get one more notification. You do not see who they are. You can do this once a day.") : T.Count(Props.Missing, "{n} person has not read it yet and gets one more notification. You do not see who it is. You can do this once a day.", "{n} people have not read it yet and get one more notification. You do not see who they are. You can do this once a day."), Verb: T("Send a reminder"), Done: T("Reminder sent.") },
	};
	return (
		<>
			<Menu Label={T("Actions for {name}", { name: Props.Title })} Trigger={<MoreHorizontal />} Items={Items} />
			{Asked && <ConfirmDialog IsOpen OnClose={() => SetAsked(null)} Title={Texts[Asked].Title} Description={Texts[Asked].Text} ConfirmLabel={Texts[Asked].Verb} IsDangerous={Asked === "delete"} OnConfirm={() => Run<unknown>(() => (Asked === "remind" ? Remind(Props.Id) : EditAnnouncement(Props.Id, Asked)), { Success: Texts[Asked].Done })} />}
		</>
	);
}
