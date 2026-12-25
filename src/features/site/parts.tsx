import { ArrowRight } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

import { Cx } from "@/ui/cx";

export function Wide(Props: { children: ReactNode; className?: string }) {
	return <div className={Cx("mx-auto w-full max-w-[1200px] px-5 sm:px-8", Props.className)}>{Props.children}</div>;
}

export function PageIntro(Props: { Title: string; Text: ReactNode; children?: ReactNode }) {
	return (
		<Wide className="grid gap-x-12 gap-y-5 pt-12 pb-12 sm:pt-20 lg:grid-cols-12 lg:pb-16">
			<h1 className="text-[2.25rem] leading-[1.08] tracking-[-0.03em] sm:text-5xl lg:col-span-7">{Props.Title}</h1>
			<div className="lg:col-span-5 lg:pt-2"><div className="max-w-prose text-lg text-muted">{Props.Text}</div>{Props.children && <div className="mt-6 flex flex-wrap gap-2">{Props.children}</div>}</div>
		</Wide>
	);
}

export function Ledger(Props: { Rows: { Term: ReactNode; Text: ReactNode; Aside?: ReactNode }[]; className?: string }) {
	return (
		<dl className={Cx("divide-y divide-line border-y border-line", Props.className)}>
			{Props.Rows.map((Row, Position) => (
				<div key={Position} className="grid gap-x-12 gap-y-1.5 py-6 lg:grid-cols-12">
					<dt className="text-lg font-semibold tracking-tight lg:col-span-4">{Row.Term}</dt>
					<dd className={Cx("max-w-prose text-base text-muted", Row.Aside ? "lg:col-span-5" : "lg:col-span-7")}>{Row.Text}</dd>
					{Row.Aside && <dd className="lg:col-span-3 lg:text-right">{Row.Aside}</dd>}
				</div>
			))}
		</dl>
	);
}

export function Onward(Props: { Href: string; children: ReactNode; className?: string }) {
	return <Link href={Props.Href} className={Cx("group inline-flex min-h-9 items-center gap-1.5 font-medium text-brand-ink underline-offset-4 hover:underline pointer-coarse:min-h-11", Props.className)}>{Props.children}<ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" aria-hidden /></Link>;
}

export function Shot(Props: { Name: string; Alt: string; Width: number; Height: number; className?: string; IsEager?: boolean }) {
	const Shared = { width: Props.Width, height: Props.Height, loading: "lazy" as const, decoding: "async" as const, ...(Props.IsEager ? { fetchPriority: "high" as const } : {}) };
	return (
		<>
			<img {...Shared} src={`/preview/${Props.Name}-light.webp`} alt={Props.Alt} className={Cx(Props.className, "dark:hidden")} />
			<img {...Shared} src={`/preview/${Props.Name}-dark.webp`} alt={Props.Alt} className={Cx(Props.className, "hidden dark:block")} />
		</>
	);
}
