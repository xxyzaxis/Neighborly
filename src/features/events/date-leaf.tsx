import type { Language } from "@/i18n";
import { Cx } from "@/ui/cx";

import { FormatDay } from "./when";

export function DateLeaf(Props: { Day: string; Language: Language; Label?: string; Size?: "md" | "lg"; IsQuiet?: boolean }) {
	const IsLarge = Props.Size === "lg";
	return (
		<time dateTime={Props.Day} className={Cx("block leading-none", Props.IsQuiet && "text-muted")}>
			<span className={Cx("block font-medium", IsLarge ? "text-base" : "text-xs sm:text-sm", Props.Label ? "text-brand-ink" : "text-muted")}>{Props.Label ?? FormatDay(Props.Day, Props.Language, { weekday: IsLarge ? "long" : "short" })}</span>
			<span className={Cx("block font-semibold tracking-[-0.05em] tabular-nums", IsLarge ? "-ml-1 py-1.5 text-[88px] leading-[0.85]" : "-ml-0.5 py-1 text-[34px] leading-[0.95] sm:text-[42px]")}>{Number(Props.Day.slice(8))}</span>
			<span className={Cx("block text-muted", IsLarge ? "text-lg" : "text-xs sm:text-sm")}>{FormatDay(Props.Day, Props.Language, IsLarge ? { month: "long", year: "numeric" } : { month: "short" })}</span>
		</time>
	);
}
