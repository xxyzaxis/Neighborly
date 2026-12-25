"use client";

import { CalendarSync, Copy } from "lucide-react";
import { useState } from "react";

import { RenewFeed, RevokeFeed } from "@/app/(app)/events/actions";
import { useT } from "@/i18n/client";
import { Button } from "@/ui/button";
import { ConfirmDialog, Dialog } from "@/ui/dialog";
import { Notice } from "@/ui/display";
import { Field, Input } from "@/ui/form";
import { useAction, useToast } from "@/ui/toast";

export function SubscribeButton(Props: { Url: string | null; className?: string }) {
	const T = useT();
	const ShowToast = useToast();
	const { Run, IsWorking } = useAction();
	const [IsOpen, SetIsOpen] = useState(false);
	const [Url, SetUrl] = useState(Props.Url);
	const [Asked, SetAsked] = useState<"replace" | "off" | null>(null);
	const Create = async (Success: string) => {
		const Outcome = await Run(RenewFeed, { Success });
		if (Outcome.Ok) SetUrl(Outcome.Data);
	};
	return (
		<>
			<Button Icon={<CalendarSync aria-hidden />} onClick={() => SetIsOpen(true)} className={Props.className}>{T("Sync my calendar")}</Button>
			<Dialog IsOpen={IsOpen} OnClose={() => SetIsOpen(false)} Title={T("See your events in your own calendar")} Description={T("Events you are going to and your bookings appear in Google Calendar, Apple Calendar, or Outlook, and stay up to date.")}>
				{Url ? (
					<div className="space-y-5">
						<Field Label={T("Your private calendar address")} Hint={T("Calendar apps usually check for changes every few hours.")}>
							<Input readOnly value={Url} onFocus={(Event) => Event.target.select()} className="font-mono text-xs" />
						</Field>
						<div className="flex flex-wrap gap-2">
							<Button Kind="primary" Icon={<Copy aria-hidden />} onClick={async () => {
								const IsCopied = await navigator.clipboard.writeText(Url).then(() => true, () => false);
								if (IsCopied) ShowToast(T("Address copied"));
								else ShowToast(T("Could not copy. Select the address and copy it yourself."), { Kind: "error" });
							}}>{T("Copy address")}</Button>
							<Button onClick={() => window.location.assign(Url.replace(/^https?:/, "webcal:"))}>{T("Open in calendar app")}</Button>
						</div>
						<ol className="list-decimal space-y-1 pl-5 text-sm text-muted">
							<li>{T("Google Calendar: Other calendars, then From URL.")}</li>
							<li>{T("Apple Calendar: File, then New Calendar Subscription.")}</li>
							<li>{T("Outlook: Add calendar, then Subscribe from web.")}</li>
						</ol>
						<Notice Tone="amber">{T("Anyone with this address can see your events. If you shared it by mistake, replace it or turn it off.")}</Notice>
						<div className="flex flex-wrap gap-2 border-t border-line pt-4">
							<Button Size="sm" IsLoading={IsWorking} onClick={() => SetAsked("replace")}>{T("Replace address")}</Button>
							<Button Size="sm" Kind="ghost" disabled={IsWorking} onClick={() => SetAsked("off")}>{T("Turn off")}</Button>
						</div>
					</div>
				) : (
					<div className="space-y-4">
						<p className="text-muted">{T("We create a private address that only you should know. You can turn it off at any time.")}</p>
						<Button Kind="primary" IsLoading={IsWorking} onClick={() => Create(T("Your calendar address is ready"))}>{T("Create my address")}</Button>
					</div>
				)}
			</Dialog>
			<ConfirmDialog IsOpen={Asked !== null} OnClose={() => SetAsked(null)} Title={Asked === "off" ? T("Turn calendar sync off?") : T("Replace the address?")} Description={T("Calendars that use the current address stop getting your events. You would have to add the new address there.")} ConfirmLabel={Asked === "off" ? T("Turn off") : T("Replace address")} IsDangerous OnConfirm={async () => {
				if (Asked === "replace") await Create(T("New address created. The old one no longer works."));
				else if ((await Run(RevokeFeed, { Success: T("Calendar sync is off") })).Ok) SetUrl(null);
			}} />
		</>
	);
}
