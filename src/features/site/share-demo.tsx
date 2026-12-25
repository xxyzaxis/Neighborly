"use client";

import { useT } from "@/i18n/client";
import { useToast } from "@/ui/toast";

export function ShareDemo(Props: { Address: string }) {
	const T = useT();
	const ShowToast = useToast();
	const Share = async () => {
		const Url = `${location.origin}${Props.Address}`;
		const IsCopied = await navigator.clipboard.writeText(Url).then(() => true, () => false);
		if (IsCopied) ShowToast(T("Link copied. Whoever opens it joins this copy and sees everything in it."));
		else window.prompt(T("Copy this link:"), Url);
	};
	return <button type="button" onClick={() => void Share()} className="inline-flex min-h-9 items-center font-semibold underline underline-offset-2 pointer-coarse:min-h-11">{T("Share this demo")}</button>;
}
