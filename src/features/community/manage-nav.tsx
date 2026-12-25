"use client";

import { ChartLine, CreditCard, DoorOpen, Gauge, History, Mail, Megaphone, ShieldCheck, SlidersHorizontal, Ticket, Users, Wrench } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";

import { useT } from "@/i18n/client";
import { Cx } from "@/ui/cx";
import { Select } from "@/ui/form";

export function ManageNav(Props: { Slug: string; CommunityId: string; IsAdmin: boolean; Requests: number; Moderation: number }) {
	const T = useT();
	const Path = usePathname();
	const Router = useRouter();
	const Root = `/c/${Props.Slug}/manage`;
	const Items = [
		{ Label: T("Overview"), Href: Root, Icon: Gauge },
		{ Label: T("Members"), Href: `${Root}/members`, Icon: Users, Count: Props.Requests },
		{ Label: T("Invitations"), Href: `${Root}/invitations`, Icon: Mail },
		{ Label: T("Moderation"), Href: `${Root}/moderation`, Icon: ShieldCheck, Count: Props.Moderation },
		{ Label: T("Announcements"), Href: `${Root}/announcements`, Icon: Megaphone },
		{ Label: T("Issues"), Href: `/issues?community=${Props.CommunityId}`, Icon: Wrench },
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
	const IsActive = (Href: string) => (Href === Root ? Path === Root : Path.startsWith(Href));
	return (
		<nav aria-label={T("Administration")} className="lg:sticky lg:top-8 lg:self-start">
			<Select aria-label={T("Administration")} className="lg:hidden" value={Items.find((Item) => IsActive(Item.Href))?.Href ?? Root} onChange={(Event) => Router.push(Event.target.value)}>
				{Items.map((Item) => <option key={Item.Href} value={Item.Href}>{Item.Count ? `${Item.Label} (${Item.Count})` : Item.Label}</option>)}
			</Select>
			<div className="hidden flex-col gap-1 lg:flex">
				{Items.map((Item) => (
					<Link key={Item.Href} href={Item.Href} aria-current={IsActive(Item.Href) ? "page" : undefined} className={Cx("flex h-9 items-center gap-2.5 rounded-md px-2.5 text-sm font-medium transition-colors pointer-coarse:h-11", IsActive(Item.Href) ? "bg-hover text-ink" : "text-muted hover:bg-hover hover:text-ink")}>
						<Item.Icon className="size-4" aria-hidden />
						{Item.Label}
						{Boolean(Item.Count) && <span className="ml-auto rounded-sm bg-clay-soft px-1.5 text-xs text-clay tabular-nums">{Item.Count}</span>}
					</Link>
				))}
			</div>
		</nav>
	);
}
