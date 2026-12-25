"use client";

import { ChartLine, CreditCard, DoorOpen, Gauge, History, Mail, Megaphone, ShieldCheck, SlidersHorizontal, Ticket, Users } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";

import { useT } from "@/i18n/client";
import { Cx } from "@/ui/cx";

export function ManageNav(Props: { Slug: string; IsAdmin: boolean; Requests: number; Moderation: number }) {
	const T = useT();
	const Path = usePathname();
	const Strip = useRef<HTMLElement>(null);
	const Root = `/c/${Props.Slug}/manage`;
	const Items = [
		{ Label: T("Overview"), Href: Root, Icon: Gauge },
		{ Label: T("Members"), Href: `${Root}/members`, Icon: Users, Count: Props.Requests },
		{ Label: T("Invitations"), Href: `${Root}/invitations`, Icon: Mail },
		{ Label: T("Moderation"), Href: `${Root}/moderation`, Icon: ShieldCheck, Count: Props.Moderation },
		{ Label: T("Announcements"), Href: `${Root}/announcements`, Icon: Megaphone },
		{ Label: T("Events"), Href: `/c/${Props.Slug}/events`, Icon: Ticket },
		{ Label: T("Shared spaces"), Href: "/facilities", Icon: DoorOpen },
		...(Props.IsAdmin
			? [
					{ Label: T("Analytics"), Href: `${Root}/analytics`, Icon: ChartLine },
					{ Label: T("Settings"), Href: `${Root}/settings`, Icon: SlidersHorizontal },
					{ Label: T("Activity log"), Href: `${Root}/log`, Icon: History },
					{ Label: T("Billing"), Href: `${Root}/billing`, Icon: CreditCard },
				]
			: []),
	];
	useEffect(() => {
		const Current = Strip.current?.querySelector<HTMLElement>("[aria-current=page]");
		if (Current && Strip.current && Strip.current.scrollWidth > Strip.current.clientWidth) Strip.current.scrollLeft = Current.offsetLeft - 48;
	}, [Path]);
	return (
		<nav ref={Strip} aria-label={T("Administration")} className="relative -mx-4 flex gap-1 overflow-x-auto border-b border-line px-4 pb-2 [scrollbar-width:none] sm:-mx-6 sm:px-6 lg:sticky lg:top-8 lg:mx-0 lg:flex-col lg:self-start lg:overflow-visible lg:border-0 lg:p-0">
			{Items.map((Item) => {
				const IsActive = Item.Href === Root ? Path === Root : Path.startsWith(Item.Href);
				return (
					<Link key={Item.Href} href={Item.Href} aria-current={IsActive ? "page" : undefined} className={Cx("flex h-9 shrink-0 items-center gap-2.5 rounded-md px-2.5 text-sm font-medium whitespace-nowrap transition-colors pointer-coarse:h-11", IsActive ? "bg-hover text-ink" : "text-muted hover:bg-hover hover:text-ink")}>
						<Item.Icon className="hidden size-4 lg:block" aria-hidden />
						{Item.Label}
						{Boolean(Item.Count) && <span className="ml-auto rounded-sm bg-clay-soft px-1.5 text-xs text-clay tabular-nums">{Item.Count}</span>}
					</Link>
				);
			})}
		</nav>
	);
}
