"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { useEffect } from "react";

import { useUnread } from "@/ui/shell/unread";

export function Opened() {
	const { Refresh } = useUnread();
	const Query = useSearchParams().toString();
	const Path = usePathname();
	const Address = Query ? `${Path}?${Query}` : Path;
	useEffect(() => {
		if (/^\/(home|messages|notifications)(\/|$)/.test(Path)) return;
		const Timer = setTimeout(async () => {
			const Answer = await fetch("/notifications/opened", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ Address }) }).catch(() => null);
			const Outcome = Answer?.ok ? await Answer.json().catch(() => null) : null;
			if (Outcome?.Ok && Outcome.Data.Changed > 0) await Refresh();
		}, 600);
		return () => clearTimeout(Timer);
	}, [Address]);
	return null;
}
