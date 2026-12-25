"use client";

import { Menu as MenuIcon, X } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";

import { useT } from "@/i18n/client";
import { IconButton } from "@/ui/button";
import { LogoMark } from "@/ui/logo";

import { LanguageSwitch } from "./language-switch";

export function SiteHeader(Props: { IsSignedIn: boolean }) {
	const T = useT();
	const Path = usePathname();
	const [IsOpen, SetIsOpen] = useState(false);
	useEffect(() => SetIsOpen(false), [Path]);
	const Links = [[T("How it works"), "/how-it-works"], [T("Explore"), "/explore"], [T("For organizations"), "/for-organizations"], [T("For business"), "/for-business"], [T("Pricing"), "/pricing"]] as const;
	const Next = /^\/(join|e)\//.test(Path) ? `?next=${encodeURIComponent(Path)}` : "";
	return (
		<header data-top-bar="tall" className="site-bar" onKeyDown={(Event) => Event.key === "Escape" && SetIsOpen(false)}>
			<div className="site-wide site-bar-row">
				<Link href="/" className="site-word"><LogoMark className="size-7" />Neighborly</Link>
				<nav aria-label={T("Main")} className="site-nav">{Links.map(([Label, Href]) => <Link key={Href} href={Href} aria-current={Path === Href ? "page" : undefined}>{Label}</Link>)}</nav>
				<div className="ml-auto flex items-center gap-1 sm:gap-3">
					<div className="hidden sm:block"><LanguageSwitch /></div>
					{Props.IsSignedIn ? <Link href="/home" className="site-press site-press-small">{T("Open Neighborly")}</Link> : <><Link href={`/login${Next}`} className="flex min-h-11 items-center px-2 text-[0.9375rem] font-medium text-muted hover:text-ink max-sm:hidden">{T("Sign in")}</Link><Link href={`/register${Next}`} className="site-press site-press-small">{T("Join")}</Link></>}
					<IconButton Label={IsOpen ? T("Close menu") : T("Open menu")} aria-expanded={IsOpen} aria-controls="site-menu" onClick={() => SetIsOpen(!IsOpen)} className="-mr-2 lg:hidden">{IsOpen ? <X /> : <MenuIcon />}</IconButton>
				</div>
			</div>
			{IsOpen && (
				<nav id="site-menu" aria-label={T("Main")} className="site-menu lg:hidden">
					{[...Links, [T("Questions and answers"), "/faq"] as const, [T("Support"), "/support"] as const, ...(Props.IsSignedIn ? [] : [[T("Sign in"), "/login"] as const])].map(([Label, Href]) => <Link key={Href} href={Href} aria-current={Path === Href ? "page" : undefined}>{Label}</Link>)}
					<div className="mt-4 -ml-1.5 sm:hidden"><LanguageSwitch /></div>
				</nav>
			)}
		</header>
	);
}
