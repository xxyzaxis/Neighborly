import { Newspaper, Settings2 } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { NotificationList } from "@/features/inbox/notification-list";
import { GetT } from "@/server/i18n";
import { IsNotificationFilter, ListNotifications, type NotificationFilter } from "@/server/services/notifications";
import { RequirePageViewer } from "@/server/session";
import { LinkButton } from "@/ui/button";
import { PageHeader, Tabs } from "@/ui/display";

export async function generateMetadata(): Promise<Metadata> {
	return { title: (await GetT())("Notifications") };
}

export default async function NotificationsPage(Props: { searchParams: Promise<{ filter?: string }> }) {
	const [Actor, T, Query] = await Promise.all([RequirePageViewer(), GetT(), Props.searchParams]);
	const Filter = IsNotificationFilter(Query.filter) ? Query.filter : "all";
	const Found = await ListNotifications(Actor, Filter);
	const Filters: [NotificationFilter, string][] = [["all", T("All")], ["unread", T("Unread")], ["announcements", T("Announcements")], ["discussions", T("Discussions")], ["events", T("Events")], ["exchange", T("Market and help")], ["account", T("Membership")]];
	return (
		<div className="mx-auto max-w-2xl">
			<PageHeader className="mb-2" Title={T("Notifications")} Actions={<LinkButton Kind="ghost" Size="sm" Icon={<Settings2 />} href="/settings/notifications">{T("Settings")}</LinkButton>} />
			<Tabs Label={T("Filter")} Items={Filters.map(([Value, Label]) => ({ Label, Href: Value === "all" ? "/notifications" : `/notifications?filter=${Value}`, IsActive: Value === Filter }))} />
			{Filter === "all" && (
				<Link href="/notifications/digest" className="-mx-4 flex items-center gap-3 border-b border-line px-4 py-3 text-sm transition-colors hover:bg-hover sm:mx-0 sm:px-2">
					<Newspaper className="size-[18px] shrink-0 text-brand" aria-hidden />
					<span className="flex-1"><span className="font-medium">{T("Your week nearby")}</span><span className="text-muted max-sm:block"> {T("The essentials on one page")}</span></span>
				</Link>
			)}
			<NotificationList key={Filter} Filter={Filter} Initial={Found} />
		</div>
	);
}
