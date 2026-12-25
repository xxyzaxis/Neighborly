import type { CSSProperties, ReactNode } from "react";

import type { Translate } from "@/i18n";
import { Cx } from "@/ui/cx";

import { Shot } from "./parts";

export function Plate(Props: { children: ReactNode; className?: string }) {
	return <span className={Cx("site-plate", Props.className)}>{Props.children}</span>;
}

function Pane(Props: { Turn: number; className?: string; children: ReactNode }) {
	return <div className={Cx("site-pane", Props.className)} style={{ "--turn": Props.Turn } as CSSProperties}>{Props.children}</div>;
}

export function Facade(Props: { T: Translate }) {
	const { T } = Props;
	return (
		<div className="site-house" role="img" aria-label={T("A building at Lipová 12. Its windows show the app: notices, events, requests for help, and things from the marketplace.")}>
			<div className="site-windows">
				<div className="site-window site-w-notice"><Pane Turn={1}><Shot Name="notice" Form="narrow" Fit="(min-width: 1024px) 23vw, 92vw" IsEager IsFirst Alt="" /></Pane></div>
				<div className="site-window site-w-event"><Pane Turn={4}><Shot Name="event" Form="narrow" Fit="(min-width: 1024px) 17vw, 92vw" IsEager Alt="" /></Pane></div>
				<div className="site-window site-w-lamp" aria-hidden><Pane Turn={6} className="site-lit"><svg viewBox="0 0 100 100" preserveAspectRatio="xMidYMax slice"><path d="M50 0v34" stroke="#19221e" strokeWidth="1.6" /><path d="M50 32c-14 1-22 10-24 22h48c-2-12-10-21-24-22Z" fill="#12332a" /><circle cx="50" cy="57" r="5" fill="#fff6dc" /></svg></Pane></div>
				<div className="site-window site-w-desk"><Pane Turn={2}><Shot Name="home" Form="wide" Fit="52vw" IsEager IsFirst IsHiddenOnPhones Alt="" /></Pane></div>
				<div className="site-window site-w-help"><Pane Turn={3}><Shot Name="help" Form="narrow" Fit="17vw" Alt="" /></Pane></div>
				<div className="site-window site-w-market"><Pane Turn={5}><Shot Name="market" Form="narrow" Fit="17vw" Alt="" /></Pane></div>
				<div className="site-window site-w-plant" aria-hidden><Pane Turn={7} className="site-lit"><svg viewBox="0 0 100 72" preserveAspectRatio="xMidYMax slice"><path d="M38 52h24l-3 20H41Z" fill="#9d4a2b" /><path d="M50 53C49 36 44 27 33 21c0 14 6 24 17 32ZM50 53c0-20 5-31 17-40 3 17-4 31-17 40ZM50 53C46 43 37 39 25 40c5 9 14 13 25 13ZM50 53c4-9 12-13 24-12-4 9-12 13-24 12Z" fill="#12332a" /></svg></Pane></div>
				<div className="site-window site-w-cat" aria-hidden><Pane Turn={8} className="site-unlit"><svg viewBox="0 0 100 72" preserveAspectRatio="xMidYMax slice"><path d="M37 72c-3-13 0-24 8-29-3-4-4-9-3-17l6 5c3-1 6-1 9 0l6-5c1 8 0 13-3 17 9 6 12 17 9 29Z" fill="#0b231c" /><path d="M69 72c9 0 13-5 12-12-1-5-5-6-6-10" stroke="#0b231c" strokeWidth="4.5" strokeLinecap="round" fill="none" /><circle cx="49" cy="36.5" r="1.3" fill="#f4bc52" /><circle cx="56" cy="36.5" r="1.3" fill="#f4bc52" /></svg></Pane></div>
				<div className="site-door">
					<div className="site-door-top"><span className="site-serif text-lg">Lipová</span><Plate>12</Plate></div>
					<div className="site-door-leaf"><Pane Turn={0}><Shot Name="phone" Form="narrow" Fit="(min-width: 1024px) 17vw, 60vw" Alt="" /></Pane></div>
					<div className="site-steps" />
				</div>
			</div>
		</div>
	);
}

export function Ladder() {
	return (
		<svg className="site-ladder" viewBox="0 0 300 700" preserveAspectRatio="none" aria-hidden>
			{Array.from({ length: 13 }, (_Unused, Step) => {
				const Way = (Step + 1) / 14;
				return <path key={Step} className="rung" vectorEffect="non-scaling-stroke" d={`M${8 + 222 * Way} ${696 - 676 * Way}L${66 + 226 * Way} ${696 - 676 * Way}`} />;
			})}
			<path vectorEffect="non-scaling-stroke" d="M8 696L230 20" />
			<path vectorEffect="non-scaling-stroke" d="M66 696L292 20" />
		</svg>
	);
}
