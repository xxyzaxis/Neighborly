import type { Metadata } from "next";

import { NotificationSettings } from "@/features/inbox/notification-settings";
import { GetT } from "@/server/i18n";
import { ReadPreferences } from "@/server/services/notifications";
import { RequirePageViewer } from "@/server/session";
import { PageHeader } from "@/ui/display";

export async function generateMetadata(): Promise<Metadata> {
	return { title: (await GetT())("Notification settings") };
}

export default async function NotificationSettingsPage() {
	const [Actor, T] = await Promise.all([RequirePageViewer(), GetT()]);
	return (
		<div className="max-w-2xl">
			<PageHeader Title={T("Notification settings")} Back={{ Href: "/settings", Label: T("Settings") }} />
			<NotificationSettings Initial={await ReadPreferences(Actor)} />
		</div>
	);
}
