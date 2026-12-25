import { ArrowRight } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

import { GetLanguage } from "@/server/i18n";
import { GetViewer } from "@/server/session";
import { Cx } from "@/ui/cx";

import Shots from "./shots.json";

export function Wide(Props: { children: ReactNode; className?: string }) {
	return <div className={Cx("site-wide", Props.className)}>{Props.children}</div>;
}

export function PageIntro(Props: { Title: string; Text: ReactNode; children?: ReactNode }) {
	return (
		<Wide className="site-page">
			<div className="site-page-row"><h1>{Props.Title}</h1><div><div className="site-lead">{Props.Text}</div>{Props.children && <div className="site-hero-act">{Props.children}</div>}</div></div>
		</Wide>
	);
}

export function Ledger(Props: { Rows: { Term: ReactNode; Text: ReactNode; Aside?: ReactNode }[]; className?: string }) {
	return <dl className={Cx("site-rows", Props.className)}>{Props.Rows.map((Row, Position) => <div key={Position}><dt>{Row.Term}</dt><dd>{Row.Text}</dd>{Row.Aside && <dd className="is-aside">{Row.Aside}</dd>}</div>)}</dl>;
}

export function Press(Props: { Href: string; children: ReactNode; className?: string }) {
	return <Link href={Props.Href} className={Cx("site-press", Props.className)}>{Props.children}</Link>;
}

export function Onward(Props: { Href: string; children: ReactNode; className?: string }) {
	return <Link href={Props.Href} className={Cx("site-go", Props.className)}>{Props.children}<ArrowRight className="size-4" aria-hidden /></Link>;
}

export async function Shot(Props: { Name: string; Alt: string; className?: string; IsEager?: boolean; IsHiddenOnPhones?: boolean; Form?: "wide" | "narrow"; Fit?: string; IsFirst?: boolean }) {
	const [Language, Viewer] = await Promise.all([GetLanguage(), GetViewer()]);
	const Sizes = Shots as unknown as Record<string, [number, number] | undefined>;
	const [Wide, Narrow] = [Props.Form === "narrow" ? undefined : Sizes[`${Props.Name}-wide-${Language}`], Props.Form === "wide" ? undefined : Sizes[`${Props.Name}-narrow-${Language}`]];
	const [Width, Height] = Wide ?? Narrow!;
	const Shape = Wide ? "wide" : "narrow";
	const Address = (Form: "wide" | "narrow", Theme: "light" | "dark") => `/preview/${Props.Name}-${Form}-${Language}-${Theme}.webp`;
	const Sources = (Form: "wide" | "narrow", Theme: "light" | "dark") => `${Address(Form, Theme).replace(".webp", "-small.webp")} ${Form === "wide" ? 1000 : 400}w, ${Address(Form, Theme)} ${Form === "wide" ? (Width > 1200 ? 2000 : 1520) : 780}w`;
	const Fit = Props.Fit ?? (Shape === "wide" ? "(min-width: 900px) 58vw, 100vw" : "(min-width: 900px) 30rem, 92vw");
	const Shared = { width: Width, height: Height, alt: Props.Alt, decoding: "async" as const, className: "h-auto w-full" };
	if (Props.IsEager) {
		const IsAutomatic = !Viewer || Viewer.Theme === "system";
		const Theme = Viewer?.Theme === "dark" ? "dark" : "light";
		const Small = Wide && Narrow ? { width: Narrow[0], height: Narrow[1] } : null;
		return (
			<picture className={Cx("block", Props.className)}>
				{Props.IsHiddenOnPhones && <source media="(max-width: 1023px)" srcSet="data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==" />}
				{Small && IsAutomatic && <source media="(max-width: 639px) and (prefers-color-scheme: dark)" srcSet={Sources("narrow", "dark")} sizes="92vw" {...Small} />}
				{Small && <source media="(max-width: 639px)" srcSet={Sources("narrow", Theme)} sizes="92vw" {...Small} />}
				{IsAutomatic && <source media="(prefers-color-scheme: dark)" srcSet={Sources(Shape, "dark")} sizes={Fit} />}
				<img {...Shared} loading="eager" fetchPriority={Props.IsFirst ? "high" : "auto"} srcSet={Sources(Shape, Theme)} sizes={Fit} src={Address(Shape, Theme)} />
			</picture>
		);
	}
	return (["light", "dark"] as const).map((Theme) => (
		<picture key={Theme} className={Cx(Props.className, Theme === "light" ? "dark:hidden" : "hidden dark:block")}>
			{Wide && Narrow && <source media="(max-width: 639px)" srcSet={Sources("narrow", Theme)} sizes="92vw" width={Narrow[0]} height={Narrow[1]} />}
			<img {...Shared} loading="lazy" srcSet={Sources(Shape, Theme)} sizes={Fit} src={Address(Shape, Theme)} />
		</picture>
	));
}
