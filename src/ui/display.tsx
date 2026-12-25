import { BadgeCheck, ChevronLeft } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

import { Cx } from "./cx";

export function MediaUrl(Id: string, Width?: 160 | 480 | 960 | 1600) {
	return `/api/media/${Id}${Width ? `?w=${Width}` : ""}`;
}

export function Picture(Props: { MediaId: string; Alt: string; Width?: 160 | 480 | 960 | 1600; Sizes?: string; className?: string; IsEager?: boolean }) {
	return <img src={MediaUrl(Props.MediaId, Props.Width ?? 960)} srcSet={Props.Width && Props.Width <= 480 ? undefined : `${MediaUrl(Props.MediaId, 480)} 480w, ${MediaUrl(Props.MediaId, 960)} 960w${Props.Width === 1600 ? `, ${MediaUrl(Props.MediaId, 1600)} 1600w` : ""}`} sizes={Props.Sizes ?? "(max-width: 700px) 100vw, 640px"} alt={Props.Alt} loading={Props.IsEager ? "eager" : "lazy"} fetchPriority={Props.IsEager ? "high" : undefined} decoding="async" className={Props.className} />;
}

export function Avatar(Props: { Name: string; Image?: string | null; Size?: "xs" | "sm" | "md" | "lg" | "xl"; IsSquare?: boolean; className?: string }) {
	const Tones = ["bg-brand-soft text-brand-ink", "bg-clay-soft text-clay", "bg-sky-soft text-sky", "bg-plum-soft text-plum", "bg-amber-soft text-amber"];
	const Tone = Tones[[...Props.Name].reduce((Sum, Letter) => Sum + Letter.charCodeAt(0), 0) % Tones.length];
	const Shape = Cx(Props.IsSquare ? "rounded-md" : "rounded-full", Props.Size === "xs" ? "size-6 text-[10px]" : Props.Size === "sm" ? "size-8 text-xs" : Props.Size === "lg" ? "size-14 text-lg" : Props.Size === "xl" ? "size-20 text-2xl" : "size-10 text-sm", "shrink-0", Props.className);
	if (Props.Image && Props.IsSquare) return <img src={MediaUrl(Props.Image, 160)} alt="" className={Cx(Shape, "bg-sunken object-cover")} />;
	return (
		<span aria-hidden data-initials={Props.Name.split(/\s+/).slice(0, 2).map((Word) => [...Word][0]).join("")} className={Cx(Shape, Tone, "relative inline-flex items-center justify-center overflow-hidden font-semibold uppercase before:content-[attr(data-initials)]")}>
			{Props.Image && <img src={Props.Image.includes("/") ? Props.Image : MediaUrl(Props.Image, 160)} alt="" className="absolute inset-0 size-full object-cover" />}
		</span>
	);
}

export function Badge(Props: { Tone?: "neutral" | "brand" | "clay" | "amber" | "danger" | "sky" | "plum"; children: ReactNode; className?: string }) {
	const Tones = { neutral: "bg-sunken text-muted", brand: "bg-brand-soft text-brand-ink", clay: "bg-clay-soft text-clay", amber: "bg-amber-soft text-amber", danger: "bg-danger-soft text-danger", sky: "bg-sky-soft text-sky", plum: "bg-plum-soft text-plum" };
	return <span className={Cx("inline-flex min-h-[22px] max-w-full shrink-0 items-center gap-1 rounded-sm px-1.5 text-xs font-medium [&_svg]:size-3", Tones[Props.Tone ?? "neutral"], Props.className)}>{Props.children}</span>;
}

export function VerifiedMark(Props: { Label: string; className?: string }) {
	return <span title={Props.Label} className={Cx("inline-flex shrink-0 align-[-3px] text-brand", Props.className)}><BadgeCheck className="size-4" role="img" aria-label={Props.Label} /></span>;
}

export function PageHeader(Props: { Title: ReactNode; Description?: ReactNode; Actions?: ReactNode; Back?: { Href: string; Label: string }; className?: string }) {
	return (
		<header className={Cx("mb-5 flex flex-wrap items-end justify-between gap-x-4 gap-y-3", Props.className)}>
			<div className="min-w-0">
				{Props.Back && <BackLink {...Props.Back} />}
				<h1 className="text-2xl">{Props.Title}</h1>
				{Props.Description && <p className="mt-1 max-w-prose text-muted">{Props.Description}</p>}
			</div>
			{Props.Actions && <div className="flex flex-wrap items-center gap-2">{Props.Actions}</div>}
		</header>
	);
}

export function BackLink(Props: { Href: string; Label: string }) {
	return <Link href={Props.Href} className="mb-2 -ml-1 inline-flex min-h-8 items-center gap-1 rounded-sm pr-2 text-sm font-medium text-muted hover:text-ink pointer-coarse:min-h-11"><ChevronLeft className="size-4" aria-hidden />{Props.Label}</Link>;
}

export function Empty(Props: { Icon: ReactNode; Title: string; Text: string; Action?: ReactNode; className?: string }) {
	return (
		<div className={Cx("flex flex-col items-center px-6 py-12 text-center", Props.className)}>
			<span aria-hidden className="mb-3 text-brand [&_svg]:size-6">{Props.Icon}</span>
			<h2 className="text-lg">{Props.Title}</h2>
			<p className="mt-1 max-w-sm text-muted">{Props.Text}</p>
			{Props.Action && <div className="mt-5 flex flex-wrap justify-center gap-2">{Props.Action}</div>}
		</div>
	);
}

export function Skeleton(Props: { className?: string }) {
	return <div aria-hidden className={Cx("animate-pulse rounded-md bg-line/70", Props.className)} />;
}

export function SkeletonRows(Props: { Count?: number }) {
	return (
		<div role="status" className="divide-y divide-line">
			<span className="sr-only">…</span>
			{Array.from({ length: Props.Count ?? 4 }, (_Unused, Position) => (
				<div key={Position} className="flex gap-3 py-5">
					<Skeleton className="size-10 rounded-full" />
					<div className="flex-1 space-y-2.5 pt-1"><Skeleton className="h-3.5 w-40" /><Skeleton className="h-3.5 w-full" /><Skeleton className="h-3.5 w-3/5" /></div>
				</div>
			))}
		</div>
	);
}

export function Notice(Props: { Tone?: "neutral" | "brand" | "amber" | "danger" | "sky"; Icon?: ReactNode; Title?: string; children?: ReactNode; Action?: ReactNode; className?: string }) {
	const Tones = { neutral: "bg-sunken", brand: "bg-brand-soft", amber: "bg-amber-soft", danger: "bg-danger-soft", sky: "bg-sky-soft" };
	return (
		<div className={Cx("flex items-start gap-3 rounded-lg px-4 py-3.5 [&>svg]:mt-0.5 [&>svg]:size-[18px] [&>svg]:shrink-0", Tones[Props.Tone ?? "neutral"], Props.className)}>
			{Props.Icon}
			<div className="min-w-0 flex-1">
				{Props.Title && <p className="font-medium">{Props.Title}</p>}
				{Props.children && <div className="text-sm text-ink/85">{Props.children}</div>}
			</div>
			{Props.Action}
		</div>
	);
}

export function Tabs(Props: { Label: string; Items: { Label: string; Href: string; IsActive: boolean; Count?: number }[]; className?: string }) {
	return (
		<nav aria-label={Props.Label} className={Cx("-mx-4 flex gap-5 overflow-x-auto border-b border-line px-4 [scrollbar-width:none] sm:mx-0 sm:px-0", Props.className)}>
			{Props.Items.map((Item) => (
				<Link key={Item.Href} href={Item.Href} scroll={false} aria-current={Item.IsActive ? "page" : undefined} className={Cx("-mb-px flex h-11 shrink-0 items-center gap-1.5 border-b-2 text-sm font-medium whitespace-nowrap transition-colors", Item.IsActive ? "border-brand text-ink" : "border-transparent text-muted hover:text-ink")}>
					{Item.Label}
					{Boolean(Item.Count) && <span className="rounded-sm bg-brand-soft px-1.5 text-xs text-brand-ink tabular-nums">{Item.Count}</span>}
				</Link>
			))}
		</nav>
	);
}
