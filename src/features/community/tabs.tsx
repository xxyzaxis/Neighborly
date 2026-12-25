"use client";

import { usePathname } from "next/navigation";

import { useT } from "@/i18n/client";
import { Tabs } from "@/ui/display";

export function CommunityTabs(Props: { Slug: string; HasNotices: boolean }) {
	const T = useT();
	const Path = usePathname();
	const Root = `/c/${Props.Slug}`;
	const Items = [
		{ Label: T("Posts"), Href: Root },
		...(Props.HasNotices ? [{ Label: T("Notice board"), Href: `${Root}/notices` }, { Label: T("Documents"), Href: `${Root}/documents` }] : []),
		{ Label: T("Events"), Href: `${Root}/events` },
		{ Label: T("Members"), Href: `${Root}/members` },
		{ Label: T("About and rules"), Href: `${Root}/about` },
	];
	return <Tabs Label={T("Community sections")} Items={Items.map((Item) => ({ ...Item, IsActive: Path === Item.Href }))} className="mb-6" />;
}
