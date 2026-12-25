"use client";

import { BellRing } from "lucide-react";
import { useState } from "react";

import { Remind } from "@/features/community/actions";
import { useT } from "@/i18n/client";
import { Button } from "@/ui/button";
import { ConfirmDialog } from "@/ui/dialog";
import { useAction } from "@/ui/toast";

export function RemindButton(Props: { PostId: string; Missing: number; IsConfirming: boolean }) {
	const T = useT();
	const { Run } = useAction();
	const [IsAsked, SetIsAsked] = useState(false);
	return (
		<>
			<Button Size="sm" Icon={<BellRing />} onClick={() => SetIsAsked(true)}>{Props.IsConfirming ? T("Remind those who have not confirmed") : T("Remind those who have not read it")}</Button>
			<ConfirmDialog IsOpen={IsAsked} OnClose={() => SetIsAsked(false)} Title={T("Send a reminder?")} Description={Props.IsConfirming ? T.Count(Props.Missing, "{n} person has not confirmed it yet and gets one more notification. You do not see who it is. You can do this once a day.", "{n} people have not confirmed it yet and get one more notification. You do not see who they are. You can do this once a day.") : T.Count(Props.Missing, "{n} person has not read it yet and gets one more notification. You do not see who it is. You can do this once a day.", "{n} people have not read it yet and get one more notification. You do not see who they are. You can do this once a day.")} ConfirmLabel={T("Send a reminder")} OnConfirm={() => Run(() => Remind(Props.PostId), { Success: T("Reminder sent.") })} />
		</>
	);
}
