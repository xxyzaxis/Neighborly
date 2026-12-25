"use client";

import { Check } from "lucide-react";
import { useState } from "react";

import { ResendConfirmation } from "@/app/(auth)/actions";
import { useT } from "@/i18n/client";
import { Button } from "@/ui/button";
import { useAction } from "@/ui/toast";

export function ResendConfirm() {
	const T = useT();
	const { Run, IsWorking } = useAction();
	const [Sent, SetSent] = useState<{ DemoLink: string | null } | null>(null);
	const Send = async () => {
		const Outcome = await Run(ResendConfirmation);
		if (Outcome.Ok) SetSent(Outcome.Data);
	};
	return (
		<span role="status" className="inline-flex items-center">
			{!Sent ? <Button Size="sm" IsLoading={IsWorking} onClick={Send}>{T("Send it again")}</Button>
			: Sent.DemoLink ? <a href={Sent.DemoLink} className="font-semibold underline underline-offset-2">{T("This demo does not send email. Open the link here.")}</a>
			: <span className="inline-flex items-center gap-1.5 font-semibold"><Check className="size-4" aria-hidden />{T("Sent. Check your inbox.")}</span>}
		</span>
	);
}

export function ConfirmEmail(Props: { Email: string }) {
	const T = useT();
	return (
		<div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 bg-amber-soft px-4 py-2 text-sm sm:px-6 lg:px-8">
			<p className="wrap-anywhere">{T("Confirm your email to post and message. We sent a link to {email}.", { email: Props.Email })}</p>
			<ResendConfirm />
		</div>
	);
}
