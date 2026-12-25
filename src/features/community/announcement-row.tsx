"use client";

import { MoreHorizontal } from "lucide-react";
import { useState } from "react";

import { useT } from "@/i18n/client";
import { ConfirmDialog } from "@/ui/dialog";
import { Menu, type MenuItem } from "@/ui/menu";
import { useAction } from "@/ui/toast";

import { EditAnnouncement } from "./actions";

export function AnnouncementMenu(Props: { Id: string; Title: string; View: "live" | "scheduled" | "expired"; IsPinned: boolean }) {
	const T = useT();
	const { Run } = useAction();
	const [Asked, SetAsked] = useState<"end" | "delete" | "publish" | null>(null);
	const Items: MenuItem[] = [
		{ Label: T("Open"), Href: `/p/${Props.Id}` },
		...(Props.View === "live" ? [{ Label: Props.IsPinned ? T("Unpin") : T("Pin to the top"), OnSelect: () => void Run(() => EditAnnouncement(Props.Id, Props.IsPinned ? "unpin" : "pin"), { Success: Props.IsPinned ? T("Unpinned.") : T("Pinned to the top.") }) }, { Label: T("End now"), OnSelect: () => SetAsked("end") }] : []),
		...(Props.View === "scheduled" ? [{ Label: T("Publish now"), OnSelect: () => SetAsked("publish") }, { Label: T("Delete"), IsDangerous: true, OnSelect: () => SetAsked("delete") }] : []),
	];
	const Texts = {
		end: { Title: T("End this announcement?"), Text: T("It leaves the feed and moves to past notices, where members can still look it up."), Verb: T("End now"), Done: T("Announcement ended.") },
		delete: { Title: T("Delete this announcement?"), Text: T("It will not be published."), Verb: T("Delete"), Done: T("Announcement deleted.") },
		publish: { Title: T("Publish it now?"), Text: T("Every member gets a notification right away."), Verb: T("Publish now"), Done: T("Published.") },
	};
	return (
		<>
			<Menu Label={T("Actions for {name}", { name: Props.Title })} Trigger={<MoreHorizontal />} Items={Items} />
			{Asked && <ConfirmDialog IsOpen OnClose={() => SetAsked(null)} Title={Texts[Asked].Title} Description={Texts[Asked].Text} ConfirmLabel={Texts[Asked].Verb} IsDangerous={Asked === "delete"} OnConfirm={() => Run(() => EditAnnouncement(Props.Id, Asked), { Success: Texts[Asked].Done })} />}
		</>
	);
}
