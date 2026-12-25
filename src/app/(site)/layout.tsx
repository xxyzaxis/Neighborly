import Link from "next/link";
import type { ReactNode } from "react";

import { SiteHeader } from "@/features/site/header";
import { LanguageSwitch } from "@/features/site/language-switch";
import { Env } from "@/server/env";
import { GetT } from "@/server/i18n";
import { GetViewer } from "@/server/session";
import { LogoMark } from "@/ui/logo";

export default async function SiteLayout(Props: { children: ReactNode }) {
	const [T, Viewer] = await Promise.all([GetT(), GetViewer()]);
	const Groups: [string, [string, string][]][] = [
		[T("Neighborly"), [[T("How it works"), "/how-it-works"], [T("Explore communities"), "/explore"], [T("Pricing"), "/pricing"], [T("About Neighborly"), "/about"]]],
		[T("Who it is for"), [[T("Organizations and municipalities"), "/for-organizations"], [T("Local businesses"), "/for-business"]]],
		[T("Help"), [[T("Questions and answers"), "/faq"], [T("Support"), "/support"], [T("Community guidelines"), "/guidelines"]]],
		[T("Legal"), [[T("Privacy policy"), "/privacy"], [T("Terms of use"), "/terms"], [T("Cookies"), "/cookies"]]],
	];
	return (
		<div className="flex min-h-dvh flex-col">
			<a href="#content" className="sr-only z-50 rounded-md bg-ink px-4 py-2 text-canvas focus:not-sr-only focus:fixed focus:top-3 focus:left-3">{T("Skip to content")}</a>
			<SiteHeader IsSignedIn={Viewer !== null} />
			<main id="content" tabIndex={-1} className="flex-1 outline-none">{Props.children}</main>
			<footer className="border-t border-line pb-[env(safe-area-inset-bottom)]">
				<div className="mx-auto grid max-w-[1200px] gap-x-8 gap-y-9 px-5 py-12 sm:px-8 lg:grid-cols-[1.4fr_3fr]">
					<div>
						<p className="flex items-center gap-2.5 text-lg font-semibold tracking-tight"><LogoMark className="size-6" />Neighborly</p>
						<p className="mt-2 max-w-56 text-muted">{T("Your neighborhood, finally connected.")}</p>
					</div>
					<div className="grid grid-cols-2 gap-x-6 gap-y-8 sm:grid-cols-4">
						{Groups.map(([Heading, Links]) => (
							<nav key={Heading} aria-label={Heading}>
								<h2 className="text-sm font-medium">{Heading}</h2>
								<ul className="mt-2">{Links.map(([Label, Href]) => <li key={Href}><Link href={Href} className="inline-flex min-h-8 items-center text-sm text-muted hover:text-ink pointer-coarse:min-h-11">{Label}</Link></li>)}</ul>
							</nav>
						))}
					</div>
				</div>
				<div className="mx-auto flex max-w-[1200px] flex-wrap items-center justify-between gap-x-6 gap-y-2 border-t border-line px-5 py-4 text-sm text-muted sm:px-8">
					<p>{Env.DEMO_MODE ? T("This is a demo. The people, places, and businesses in it are made up.") : `© ${new Date().getFullYear()} Neighborly`} {T("Place names: GeoNames, CC BY 4.0.")}</p>
					<LanguageSwitch />
				</div>
			</footer>
		</div>
	);
}
