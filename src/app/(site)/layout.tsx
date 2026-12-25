import LocalFont from "next/font/local";
import Link from "next/link";
import type { ReactNode } from "react";

import { DemoBar } from "@/features/site/demo-bar";
import { SiteHeader } from "@/features/site/header";
import { LanguageSwitch } from "@/features/site/language-switch";
import { Skyline } from "@/features/site/skyline";
import { Env } from "@/server/env";
import { GetT } from "@/server/i18n";
import { GetViewer } from "@/server/session";
import { LogoMark } from "@/ui/logo";

import "@/styles/site.css";

const Young = LocalFont({ src: "../../../node_modules/@fontsource/young-serif/files/young-serif-latin-400-normal.woff2", variable: "--font-young", weight: "400", adjustFontFallback: false, declarations: [{ prop: "unicode-range", value: "U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215" }] });
const YoungExtended = LocalFont({ src: "../../../node_modules/@fontsource/young-serif/files/young-serif-latin-ext-400-normal.woff2", variable: "--font-young-extended", weight: "400", adjustFontFallback: "Times New Roman", declarations: [{ prop: "unicode-range", value: "U+0100-02BA, U+02BD-02C5, U+02C7-02CC, U+1E00-1E9F, U+20A0-20AB, U+20AD-20C0, U+2113, U+2C60-2C7F, U+A720-A7FF" }] });

export default async function SiteLayout(Props: { children: ReactNode }) {
	const [T, Viewer] = await Promise.all([GetT(), GetViewer()]);
	const Groups: [string, [string, string][]][] = [
		[T("Neighborly"), [[T("How it works"), "/how-it-works"], [T("Explore communities"), "/explore"], [T("Pricing"), "/pricing"], [T("About Neighborly"), "/about"]]],
		[T("Who it is for"), [[T("Organizations and municipalities"), "/for-organizations"], [T("Local businesses"), "/for-business"]]],
		[T("Help"), [[T("Questions and answers"), "/faq"], [T("Support"), "/support"], [T("Community guidelines"), "/guidelines"]]],
		[T("Legal"), [[T("Privacy policy"), "/privacy"], [T("Terms of use"), "/terms"], [T("Cookies"), "/cookies"]]],
	];
	return (
		<div data-site className={`flex min-h-dvh flex-col ${Young.variable} ${YoungExtended.variable}`}>
			<a href="#content" className="sr-only z-50 bg-ink px-4 py-2 text-canvas focus:not-sr-only focus:fixed focus:top-3 focus:left-3">{T("Skip to content")}</a>
			{Viewer && <DemoBar />}
			{Env.DEMO_MODE && !Env.PUBLIC_DEMO && <aside aria-label={T("Notice")} className="site-banner" data-demo-banner>{T("Demo version. Do not enter real details, everything is erased from time to time.")}</aside>}
			<SiteHeader IsSignedIn={Viewer !== null} IsDemo={Env.PUBLIC_DEMO} />
			<main id="content" tabIndex={-1} className="flex-1 outline-none">{Props.children}</main>
			<footer className="site-foot">
				<Skyline />
				<div className="site-foot-ground" data-night>
					<div className="site-wide grid gap-x-10 gap-y-12 pt-12 pb-10 lg:grid-cols-[5fr_8fr]">
						<div>
							<p className="site-word text-[2rem]!"><LogoMark className="size-8" />Neighborly</p>
							<p className="mt-3 max-w-60 text-muted">{T("Ask downstairs first.")}</p>
						</div>
						<div className="grid grid-cols-2 gap-x-6 gap-y-9 sm:grid-cols-4">
							{Groups.map(([Heading, Links]) => (
								<nav key={Heading} aria-label={Heading}>
									<h2 className="font-sans! text-sm! font-semibold! tracking-normal!">{Heading}</h2>
									<ul className="mt-2">{Links.map(([Label, Href]) => <li key={Href}><Link href={Href} className="inline-block py-1.5 text-[0.9375rem] leading-snug pointer-coarse:py-3">{Label}</Link></li>)}</ul>
								</nav>
							))}
						</div>
					</div>
					<div className="site-wide flex flex-wrap items-center justify-between gap-x-6 gap-y-2 pb-7 text-sm text-muted">
						<p>{Env.DEMO_MODE ? T("This is a demo. The people, places, and businesses in it are made up.") : `© ${new Date().getFullYear()} Neighborly`} {T("Place names: GeoNames, CC BY 4.0.")}</p>
						<LanguageSwitch />
					</div>
				</div>
			</footer>
		</div>
	);
}
