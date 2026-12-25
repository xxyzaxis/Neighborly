"use client";

import { usePathname } from "next/navigation";

import { useT } from "@/i18n/client";
import { Tabs } from "@/ui/display";

export function ManageTabs(Props: { Slug: string }) {
	const T = useT();
	const Path = decodeURIComponent(usePathname());
	const Base = `/directory/${Props.Slug}/manage`;
	const Items = [["", T("Overview")], ["/details", T("Details and hours")], ["/photos", T("Photos")], ["/services", T("Services")], ["/updates", T("Updates")], ["/sponsorships", T("Sponsorships")], ["/billing", T("Billing")], ["/ownership", T("Manager")]] as const;
	return <Tabs Label={T("Manage business")} className="mb-6" Items={Items.map(([Suffix, Label]) => ({ Label, Href: Base + Suffix, IsActive: Path === Base + Suffix }))} />;
}
