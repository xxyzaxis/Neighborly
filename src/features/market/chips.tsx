import Link from "next/link";
import type { ReactNode } from "react";

import { Cx } from "@/ui/cx";

export function Chips(Props: { Label: string; Items: { Label: string; Href: string; IsOn: boolean; Icon?: ReactNode }[]; className?: string }) {
	return (
		<nav aria-label={Props.Label} className={Cx("-mx-4 flex gap-2 overflow-x-auto px-4 py-1 [scrollbar-width:none] sm:mx-0 sm:px-0.5 pointer-fine:pb-2 pointer-fine:[scrollbar-width:thin]", Props.className)}>
			{Props.Items.map((Item) => (
				<Link key={Item.Href} href={Item.Href} scroll={false} aria-current={Item.IsOn ? "true" : undefined} className={Cx("inline-flex h-9 shrink-0 items-center gap-1.5 rounded-md border px-3 text-sm font-medium whitespace-nowrap transition-colors pointer-coarse:h-11 [&_svg]:size-4", Item.IsOn ? "border-brand bg-brand-soft text-brand-ink" : "border-line bg-surface hover:bg-hover")}>{Item.Icon}{Item.Label}</Link>
			))}
		</nav>
	);
}
