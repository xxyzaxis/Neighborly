"use client";

import { Menu as MenuIcon, X } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import { useT } from "@/i18n/client";
import { IconButton } from "@/ui/button";
import { LogoMark } from "@/ui/logo";

import { LanguageSwitch } from "./language-switch";

export function SiteHeader(Props: { IsSignedIn: boolean; IsDemo?: boolean }) {
	const T = useT();
	const Path = usePathname();
	const [IsOpen, SetIsOpen] = useState(false);
	const Bar = useRef<HTMLElement>(null);
	useEffect(() => SetIsOpen(false), [Path]);
	useEffect(() => {
		if (!IsOpen) return;
		const Leave = (Event: KeyboardEvent) => {
			if (Event.key !== "Escape") return;
			SetIsOpen(false);
			Bar.current?.querySelector<HTMLElement>(".site-menu-button")?.focus();
		};
		document.addEventListener("keydown", Leave);
		return () => document.removeEventListener("keydown", Leave);
	}, [IsOpen]);
	const Links = [[T("How it works"), "/how-it-works"], [T("Explore"), "/explore"], [T("For organizations"), "/for-organizations"], [T("For business"), "/for-business"], [T("Pricing"), "/pricing"]] as const;
	const Next = /^\/(join|e)\//.test(Path) ? `?next=${encodeURIComponent(Path)}` : "";
	return (
		<header data-top-bar="tall" ref={Bar} className="site-bar" onBlur={(Event) => Event.relatedTarget && !Event.currentTarget.contains(Event.relatedTarget) && SetIsOpen(false)}>
			<div className="site-wide site-bar-row">
				<Link href="/" className="site-word"><LogoMark className="size-7" />Neighborly</Link>
				<nav aria-label={T("Main")} className="site-nav">{Links.map(([Label, Href]) => <Link key={Href} href={Href} aria-current={Path === Href ? "page" : undefined}>{Label}</Link>)}</nav>
				<div className="ml-auto flex items-center gap-1 sm:gap-3">
					<div className="hidden sm:block"><LanguageSwitch /></div>
					{Props.IsSignedIn ? <Link href="/home" className="site-press site-press-small max-sm:hidden">{T("Open Neighborly")}</Link> : Props.IsDemo ? <a href={T.Language === "sk" ? "/sk/demo" : "/demo"} className="site-press site-press-small">{T("Try the demo")}</a> : <><Link href={`/login${Next}`} className="flex min-h-11 items-center px-2 text-[0.9375rem] font-medium text-muted hover:text-ink max-sm:hidden">{T("Sign in")}</Link><Link href={`/register${Next}`} className="site-press site-press-small">{T("Join")}</Link></>}
					<IconButton Label={IsOpen ? T("Close menu") : T("Open menu")} aria-expanded={IsOpen} aria-controls={IsOpen ? "site-menu" : undefined} onClick={() => SetIsOpen(!IsOpen)} className="site-menu-button -mr-2">{IsOpen ? <X /> : <MenuIcon />}</IconButton>
				</div>
			</div>
			{IsOpen && (
				<nav id="site-menu" aria-label={T("Main")} className="site-menu" onClick={(Event) => (Event.target as HTMLElement).closest("a") && SetIsOpen(false)}>
					{[...(Props.IsSignedIn ? [[T("Open Neighborly"), "/home"] as const] : []), ...Links, [T("Questions and answers"), "/faq"] as const, [T("Support"), "/support"] as const, ...(Props.IsSignedIn || Props.IsDemo ? [] : [[T("Sign in"), "/login"] as const])].map(([Label, Href]) => <Link key={Href} href={Href} aria-current={Path === Href ? "page" : undefined}>{Label}</Link>)}
					<div className="mt-4 -ml-1.5 sm:hidden"><LanguageSwitch /></div>
				</nav>
			)}
		</header>
	);
}
