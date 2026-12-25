"use client";

import { ChevronRight, Flag } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import { LangOf } from "@/features/feed/text";
import { ReportDialog } from "@/features/moderation/report-dialog";
import { useT } from "@/i18n/client";
import { Button } from "@/ui/button";
import { FormatDate } from "@/ui/time";

type Room = { Id: string; Subject: string | null; At: Date; Said: { Id: string; Body: string; CreatedAt: Date }[] };

export function ConversationsWith(Props: { Person: { Id: string; Name: string }; Items: Room[] }) {
	const T = useT();
	const [Reported, SetReported] = useState<Room[] | null>(null);
	const Moment = (Value: Date) => FormatDate(Value, T.Language, { dateStyle: "medium", timeStyle: "short" });
	const TitleOf = (Item: Room) => Item.Subject ?? T("General conversation");
	if (Props.Items.length === 0) return <p className="text-muted">{T("There are no messages between you.")}</p>;
	return (
		<>
			{Props.Items.some((Item) => Item.Said.length > 0) && <Button Icon={<Flag />} onClick={() => SetReported(Props.Items)}>{T("Report")}</Button>}
			<ul className="mt-4 divide-y divide-line border-y border-line">
				{Props.Items.map((Item) => (
					<li key={Item.Id} className="py-4">
						<h2 className="text-base">
							<Link href={`/messages/${Item.Id}`} className="group flex min-h-8 items-center gap-1 pointer-coarse:min-h-11"><span className="min-w-0 truncate group-hover:underline">{TitleOf(Item)}</span><ChevronRight className="size-4 shrink-0 text-muted" aria-hidden /></Link>
						</h2>
						{Item.Said.length === 0 ? <p className="text-sm text-muted">{T("They wrote nothing here.")}</p> : (
							<>
								<ul className="mt-1 space-y-2">
									{Item.Said.slice(0, 3).map((Message) => <li key={Message.Id}><p lang={LangOf(Message.Body, T.Language)} className="line-clamp-3 wrap-anywhere">{Message.Body || T("Photo")}</p><p className="text-xs text-muted"><time dateTime={Message.CreatedAt.toISOString()}>{Moment(Message.CreatedAt)}</time></p></li>)}
								</ul>
								<div className="mt-2 -ml-3 flex flex-wrap gap-1">
									<Button Size="sm" Kind="ghost" Icon={<Flag />} aria-label={T("Report messages in {title}", { title: TitleOf(Item) })} onClick={() => SetReported([Item])}>{T("Report")}</Button>
								</div>
							</>
						)}
					</li>
				))}
			</ul>
			{Reported && <ReportDialog IsOpen OnClose={() => SetReported(null)} Target={{ UserId: Props.Person.Id }} Messages={Reported.flatMap((Item) => Item.Said.map((Message) => ({ ...Message, Room: Item }))).sort((First, Second) => Second.CreatedAt.getTime() - First.CreatedAt.getTime()).slice(0, 200).map((Message) => ({ Id: Message.Id, Text: Message.Body || T("Photo"), When: [Moment(Message.CreatedAt), Reported.length > 1 && TitleOf(Message.Room)].filter(Boolean).join(", ") }))} />}
		</>
	);
}
