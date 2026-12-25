import Link from "next/link";
import type { ReactNode } from "react";

import { SiteHeader } from "@/features/site/header";
import { LanguageSwitch } from "@/features/site/language-switch";
import { Skyline } from "@/features/site/skyline";
import { Env } from "@/server/env";
import { GetT } from "@/server/i18n";
import { GetViewer } from "@/server/session";
import { LogoMark } from "@/ui/logo";

import "@/styles/site.css";

export default async function SiteLayout(Props: { children: ReactNode }) {
	const [T, Viewer] = await Promise.all([GetT(), GetViewer()]);
	const Groups: [string, [string, string][]][] = [
		[T("Neighborly"), [[T("How it works"), "/how-it-works"], [T("Explore communities"), "/explore"], [T("Pricing"), "/pricing"], [T("About Neighborly"), "/about"]]],
		[T("Who it is for"), [[T("Organizations and municipalities"), "/for-organizations"], [T("Local businesses"), "/for-business"]]],
		[T("Help"), [[T("Questions and answers"), "/faq"], [T("Support"), "/support"], [T("Community guidelines"), "/guidelines"]]],
		[T("Legal"), [[T("Privacy policy"), "/privacy"], [T("Terms of use"), "/terms"], [T("Cookies"), "/cookies"]]],
	];
	return (
		<div data-site className="flex min-h-dvh flex-col">
			<a href="#content" className="sr-only z-50 bg-ink px-4 py-2 text-canvas focus:not-sr-only focus:fixed focus:top-3 focus:left-3">{T("Skip to content")}</a>
			<SiteHeader IsSignedIn={Viewer !== null} />
			<main id="content" tabIndex={-1} className="flex-1 outline-none">{Props.children}</main>
			<footer className="site-foot">
				<Skyline />
				<div className="site-foot-ground" data-night>
					<div className="site-wide grid gap-x-10 gap-y-12 pt-12 pb-10 lg:grid-cols-[5fr_8fr]">
						<div>
							<p className="site-word text-[2rem]!"><LogoMark className="size-8" />Neighborly</p>
							<p className="mt-3 max-w-60 text-muted">{T("Your neighborhood, finally connected.")}</p>
						</div>
						<div className="grid grid-cols-2 gap-x-6 gap-y-9 sm:grid-cols-4">
							{Groups.map(([Heading, Links]) => (
								<nav key={Heading} aria-label={Heading}>
									<h2 className="font-sans! text-sm! font-semibold! tracking-normal!">{Heading}</h2>
									<ul className="mt-2">{Links.map(([Label, Href]) => <li key={Href}><Link href={Href} className="inline-flex min-h-8 items-center text-[0.9375rem] leading-snug pointer-coarse:min-h-11">{Label}</Link></li>)}</ul>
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
