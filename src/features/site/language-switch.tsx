"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";

import { SetLanguage } from "@/app/actions";
import { useT } from "@/i18n/client";
import { Cx } from "@/ui/cx";

export function LanguageSwitch() {
	const T = useT();
	const Router = useRouter();
	const [IsChanging, Start] = useTransition();
	return (
		<div role="group" aria-label={T("Language")} className={Cx("flex items-center text-sm", IsChanging && "opacity-60")}>
			{([["en", "English", "EN"], ["sk", "Slovenčina", "SK"]] as const).map(([Code, Name, Short]) => (
				<button key={Code} type="button" lang={Code} aria-label={`${Short}, ${Name}`} aria-pressed={T.Language === Code} onClick={() => Start(async () => { await SetLanguage(Code); Router.refresh(); })} className={Cx("flex h-9 min-w-9 items-center justify-center rounded-sm px-1.5 pointer-coarse:h-11 pointer-coarse:min-w-11", T.Language === Code ? "font-semibold text-ink" : "text-muted hover:text-ink")}>{Short}</button>
			))}
		</div>
	);
}
