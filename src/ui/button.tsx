import { LoaderCircle } from "lucide-react";
import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";

import { Cx } from "./cx";

type Look = { Kind?: "primary" | "secondary" | "ghost" | "danger"; Size?: "sm" | "md" | "lg"; Icon?: ReactNode; IsLoading?: boolean };

export function ButtonClass({ Kind: Tone = "secondary", Size = "md" }: Pick<Look, "Kind" | "Size">) {
	return Cx(
		"inline-flex shrink-0 select-none items-center justify-center gap-2 rounded-md font-medium whitespace-nowrap transition-colors disabled:opacity-55 aria-disabled:opacity-55 [&_svg]:size-4 [&_svg]:shrink-0",
		Size === "sm" && "h-8 px-3 text-sm pointer-coarse:h-11",
		Size === "md" && "h-10 px-4 pointer-coarse:h-11",
		Size === "lg" && "h-12 px-6 text-base",
		Tone === "primary" && "bg-brand text-on-brand hover:bg-brand-hover",
		Tone === "secondary" && "border border-line bg-surface hover:bg-hover",
		Tone === "ghost" && "text-muted hover:bg-hover hover:text-ink",
		Tone === "danger" && "bg-danger text-canvas hover:opacity-90",
	);
}

export function Button({ Kind, Size, Icon, IsLoading, className, children, ...Rest }: Look & ComponentProps<"button">) {
	return (
		<button type="button" {...Rest} disabled={Rest.disabled || IsLoading} aria-busy={IsLoading || undefined} className={Cx(ButtonClass({ Kind, Size }), className)}>
			{IsLoading ? <LoaderCircle className="animate-spin" aria-hidden /> : Icon}
			{children}
		</button>
	);
}

export function LinkButton({ Kind, Size, Icon, IsLoading: _Unused, className, children, ...Rest }: Look & ComponentProps<typeof Link>) {
	return (
		<Link {...Rest} className={Cx(ButtonClass({ Kind, Size }), className)}>
			{Icon}
			{children}
		</Link>
	);
}

export function IconButton({ Label, className, children, ...Rest }: { Label: string } & ComponentProps<"button">) {
	return (
		<button type="button" aria-label={Label} title={Label} {...Rest} className={Cx("inline-flex size-9 shrink-0 items-center justify-center rounded-md text-muted transition-colors hover:bg-hover hover:text-ink disabled:opacity-55 pointer-coarse:size-11 [&_svg]:size-[18px]", className)}>
			{children}
		</button>
	);
}
