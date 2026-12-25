import { Cx } from "./cx";

export function LogoMark(Props: { className?: string }) {
	return (
		<svg viewBox="0 0 32 32" aria-hidden className={Cx("size-7 shrink-0", Props.className)}>
			<rect width="32" height="32" rx="8" className="fill-brand" />
			<path d="M7.5 23.5V14l5.25-4.5L18 14v9.5M18 17l3-2.6 3.5 3v6.1" fill="none" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" className="stroke-on-brand" />
		</svg>
	);
}

export function Logo(Props: { className?: string }) {
	return <span className={Cx("inline-flex items-center gap-2.5 text-lg font-semibold tracking-tight", Props.className)}><LogoMark />Neighborly</span>;
}
