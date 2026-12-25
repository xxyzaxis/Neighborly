import type { Metadata } from "next";

import { IgnoredList, Section } from "@/features/account/settings";
import { GetT } from "@/server/i18n";
import { ListIgnored } from "@/server/services/profiles";
import { RequirePageViewer } from "@/server/session";
import { PageHeader } from "@/ui/display";

export async function generateMetadata(): Promise<Metadata> {
	return { title: (await GetT())("Blocked and muted people") };
}

export default async function BlockedPage() {
	const [Viewer, T] = await Promise.all([RequirePageViewer(), GetT()]);
	const { Blocked, Muted } = await ListIgnored(Viewer);
	return (
		<div className="max-w-2xl">
			<PageHeader Title={T("Blocked and muted people")} Back={{ Href: "/settings", Label: T("Settings") }} />
			<Section Title={T("Blocked people")} Text={T("You do not see each other and cannot write to each other. You can still open what they wrote to you, for example to report it.")}><IgnoredList Kind="block" People={Blocked.map(({ Id, Name, Image, ConversationId }) => ({ Id, Name, Image, ConversationId }))} EmptyText={T("You have not blocked anyone.")} /></Section>
			<Section Title={T("Muted people")} Text={T("You do not see their posts and get no notifications from them. They do not know.")}><IgnoredList Kind="mute" People={Muted.map(({ Id, Name, Image }) => ({ Id, Name, Image }))} EmptyText={T("You have not muted anyone.")} /></Section>
		</div>
	);
}
