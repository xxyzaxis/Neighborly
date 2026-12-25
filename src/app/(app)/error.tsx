"use client";

import { CloudAlert } from "lucide-react";
import { useEffect } from "react";

import { useT } from "@/i18n/client";
import { Button, LinkButton } from "@/ui/button";
import { Empty } from "@/ui/display";

export default function ErrorPage(Props: { error: Error & { digest?: string }; reset: () => void }) {
	const T = useT();
	useEffect(() => {
		navigator.sendBeacon("/api/errors", JSON.stringify({ Message: Props.error.message, Stack: Props.error.stack ?? "", Path: location.pathname }));
	}, [Props.error]);
	return (
		<main className="flex min-h-[70dvh] items-center justify-center">
			<Empty Icon={<CloudAlert />} Title={T("This page did not load")} Text={T("The problem is on our side and has been recorded. Try again, or go back home.")} Action={<><Button Kind="primary" onClick={Props.reset}>{T("Try again")}</Button><LinkButton href="/home">{T("Go home")}</LinkButton></>} />
		</main>
	);
}
