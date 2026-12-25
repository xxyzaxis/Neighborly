import { LoaderCircle } from "lucide-react";
import Link from "next/link";
import type { ComponentProps, MouseEvent, ReactNode } from "react";

import { Cx } from "./cx";

type Look = { Kind?: "primary" | "secondary" | "ghost" | "danger"; Size?: "sm" | "md" | "lg"; Icon?: ReactNode; IsLoading?: boolean };

export function ButtonClass({ Kind: Tone = "secondary", Size = "md" }: Pick<Look, "Kind" | "Size">) {
	return Cx(
		"inline-flex shrink-0 select-none items-center justify-center gap-2 rounded-md text-center font-medium transition-colors max-w-full disabled:opacity-55 aria-disabled:cursor-default aria-disabled:opacity-55 [&_svg]:size-4 [&_svg]:shrink-0",
		Size === "sm" && "min-h-8 px-3 py-0.5 text-sm pointer-coarse:min-h-11",
		Size === "md" && "min-h-10 px-4 py-1 pointer-coarse:min-h-11",
		Size === "lg" && "min-h-12 px-6 py-1.5 text-base",
		Tone === "primary" && "bg-brand text-on-brand hover:bg-brand-hover",
		Tone === "secondary" && "border border-line bg-surface hover:bg-hover",
		Tone === "ghost" && "text-muted hover:bg-hover hover:text-ink",
		Tone === "danger" && "bg-danger text-canvas hover:opacity-90",
	);
}

const Busy = new WeakSet<HTMLElement>();

export function Once(OnClick: ComponentProps<"button">["onClick"]) {
	return (Event: MouseEvent<HTMLButtonElement>) => {
		const Target = Event.currentTarget;
		if (Busy.has(Target)) return;
		const Outcome: unknown = OnClick!(Event);
		if (!(Outcome instanceof Promise)) return;
		Busy.add(Target);
		void Outcome.finally(() => Busy.delete(Target));
	};
}

export function Button({ Kind, Size, Icon, IsLoading, className, children, ...Rest }: Look & ComponentProps<"button">) {
	return (
		<button type="button" {...Rest} {...(Rest.onClick ? { onClick: Once(Rest.onClick) } : {})} {...(IsLoading ? { onClick: (Event) => Event.preventDefault(), "aria-disabled": true, "aria-busy": true } : {})} className={Cx(ButtonClass({ Kind, Size }), className)}>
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
		<button type="button" aria-label={Label} title={Label} {...Rest} {...(Rest.onClick ? { onClick: Once(Rest.onClick) } : {})} className={Cx("inline-flex size-[min(2.25rem,44px)] shrink-0 items-center justify-center rounded-md text-muted transition-colors hover:bg-hover hover:text-ink disabled:opacity-55 pointer-coarse:size-[44px] [&_svg]:size-[18px]", className)}>
			{children}
		</button>
	);
}
