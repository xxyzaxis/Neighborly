"use client";

import { Menu as MenuIcon, X } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";

import { useT } from "@/i18n/client";
import { IconButton, LinkButton } from "@/ui/button";
import { Cx } from "@/ui/cx";
import { Logo } from "@/ui/logo";

import { LanguageSwitch } from "./language-switch";

export function SiteHeader(Props: { IsSignedIn: boolean }) {
	const T = useT();
	const Path = usePathname();
	const [IsOpen, SetIsOpen] = useState(false);
	useEffect(() => SetIsOpen(false), [Path]);
	const Links = [[T("How it works"), "/how-it-works"], [T("Explore"), "/explore"], [T("For organizations"), "/for-organizations"], [T("For business"), "/for-business"], [T("Pricing"), "/pricing"]] as const;
	const Item = (Label: string, Href: string, className: string) => <Link key={Href} href={Href} aria-current={Path === Href ? "page" : undefined} className={Cx(className, Path === Href ? "text-ink" : "text-muted hover:text-ink")}>{Label}</Link>;
	return (
		<header data-top-bar="tall" className="sticky top-0 z-30 border-b border-line bg-canvas pt-[env(safe-area-inset-top)]" onKeyDown={(Event) => Event.key === "Escape" && SetIsOpen(false)}>
			<div className="mx-auto flex h-16 max-w-[1200px] items-center gap-4 px-5 sm:px-8">
				<Link href="/" className="rounded-md"><Logo /></Link>
				<nav aria-label={T("Main")} className="ml-6 hidden items-center gap-6 lg:flex">{Links.map(([Label, Href]) => Item(Label, Href, "text-sm font-medium"))}</nav>
				<div className="ml-auto flex items-center gap-1 sm:gap-2">
					<div className="hidden sm:block"><LanguageSwitch /></div>
					{Props.IsSignedIn ? <LinkButton href="/home" Kind="primary">{T("Open Neighborly")}</LinkButton> : <><LinkButton href={/^\/(join|e)\//.test(Path) ? `/login?next=${encodeURIComponent(Path)}` : "/login"} Kind="ghost" className="max-sm:hidden">{T("Sign in")}</LinkButton><LinkButton href={/^\/(join|e)\//.test(Path) ? `/register?next=${encodeURIComponent(Path)}` : "/register"} Kind="primary">{T("Join")}</LinkButton></>}
					<IconButton Label={IsOpen ? T("Close menu") : T("Open menu")} aria-expanded={IsOpen} aria-controls="site-menu" onClick={() => SetIsOpen(!IsOpen)} className="-mr-2 lg:hidden">{IsOpen ? <X /> : <MenuIcon />}</IconButton>
				</div>
			</div>
			{IsOpen && (
				<nav id="site-menu" aria-label={T("Main")} className="absolute inset-x-0 top-full max-h-[calc(100dvh-4rem)] overflow-y-auto border-b border-line bg-canvas px-5 pb-5 shadow-float sm:px-8 lg:hidden">
					<div className="divide-y divide-line">{[...Links, [T("Questions and answers"), "/faq"] as const, [T("Support"), "/support"] as const, ...(Props.IsSignedIn ? [] : [[T("Sign in"), "/login"] as const])].map(([Label, Href]) => Item(Label, Href, "flex min-h-13 items-center text-lg font-medium"))}</div>
					<div className="mt-3 -ml-1.5 sm:hidden"><LanguageSwitch /></div>
				</nav>
			)}
		</header>
	);
}
