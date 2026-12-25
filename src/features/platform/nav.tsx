"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";

import { useT } from "@/i18n/client";
import { Cx } from "@/ui/cx";
import { Select } from "@/ui/form";

type Counts = { Claims: number; Sponsorships: number; Escalations: number; Appeals: number; Tickets: number; Ambassadors: number; Failing: number; Pilots: number };

export function PlatformNav(Props: { Role: "support" | "moderator" | "admin"; Counts: Counts }) {
	const T = useT();
	const Path = usePathname();
	const Router = useRouter();
	const Order = { support: 0, moderator: 1, admin: 2 };
	const Groups = [
		{ Label: "", Items: [{ Label: T("Overview"), Href: "/platform", Needs: 0, Count: 0 }] },
		{ Label: T("People and places"), Items: [
			{ Label: T("Users"), Href: "/platform/users", Needs: 0, Count: 0 },
			{ Label: T("Communities"), Href: "/platform/communities", Needs: 0, Count: 0 },
			{ Label: T("Businesses"), Href: "/platform/businesses", Needs: 1, Count: Props.Counts.Claims },
			{ Label: T("Ambassadors"), Href: "/platform/ambassadors", Needs: 1, Count: Props.Counts.Ambassadors },
		] },
		{ Label: T("Safety and support"), Items: [
			{ Label: T("Escalations"), Href: "/platform/escalations", Needs: 1, Count: Props.Counts.Escalations + Props.Counts.Appeals },
			{ Label: T("Abuse signals"), Href: "/platform/signals", Needs: 1, Count: 0 },
			{ Label: T("Support"), Href: "/platform/tickets", Needs: 0, Count: Props.Counts.Tickets },
		] },
		{ Label: T("Money"), Items: [
			{ Label: T("Revenue"), Href: "/platform/revenue", Needs: 2, Count: 0 },
			{ Label: T("Subscriptions"), Href: "/platform/subscriptions", Needs: 2, Count: Props.Counts.Failing },
			{ Label: T("Pilots"), Href: "/platform/pilots", Needs: 2, Count: Props.Counts.Pilots },
			{ Label: T("Sponsorships"), Href: "/platform/sponsorships", Needs: 1, Count: Props.Counts.Sponsorships },
		] },
		{ Label: T("System"), Items: [
			{ Label: T("Metrics"), Href: "/platform/metrics", Needs: 0, Count: 0 },
			{ Label: T("Health"), Href: "/platform/health", Needs: 0, Count: 0 },
			{ Label: T("Feature flags"), Href: "/platform/flags", Needs: 2, Count: 0 },
			{ Label: T("Audit log"), Href: "/platform/audit", Needs: 2, Count: 0 },
		] },
	].map((Group) => ({ ...Group, Items: Group.Items.filter((Item) => Item.Needs <= Order[Props.Role]) })).filter((Group) => Group.Items.length > 0);
	const IsActive = (Href: string) => (Href === "/platform" ? Path === Href : Path.startsWith(Href));
	const Current = Groups.flatMap((Group) => Group.Items).find((Item) => IsActive(Item.Href));
	return (
		<>
			<Select aria-label={T("Platform section")} className="mb-5 lg:hidden" value={Current?.Href ?? "/platform"} onChange={(Event) => Router.push(Event.target.value)}>
				{Groups.map((Group) => {
					const Options = Group.Items.map((Item) => <option key={Item.Href} value={Item.Href}>{Item.Count > 0 ? `${Item.Label} (${Item.Count})` : Item.Label}</option>);
					return Group.Label ? <optgroup key={Group.Label} label={Group.Label}>{Options}</optgroup> : Options;
				})}
			</Select>
			<nav aria-label={T("Platform administration")} className="hidden lg:block">
				<div className="sticky top-8 space-y-4">
					{Groups.map((Group) => (
						<div key={Group.Label}>
							{Group.Label && <p className="mb-1 px-2.5 text-xs font-medium text-muted">{Group.Label}</p>}
							<ul>
								{Group.Items.map((Item) => (
									<li key={Item.Href}>
										<Link href={Item.Href} aria-current={IsActive(Item.Href) ? "page" : undefined} className={Cx("flex h-8 items-center justify-between gap-2 rounded-sm px-2.5 text-sm", IsActive(Item.Href) ? "bg-brand-soft font-medium text-brand-ink" : "text-muted hover:bg-hover hover:text-ink")}>
											{Item.Label}
											{Item.Count > 0 && <span className="text-xs font-semibold text-clay tabular-nums">{Item.Count}</span>}
										</Link>
									</li>
								))}
							</ul>
						</div>
					))}
				</div>
			</nav>
		</>
	);
}
