import type { Metadata } from "next";

import { ExportButton, Section } from "@/features/account/settings";
import { GetT } from "@/server/i18n";
import { RequirePageViewer } from "@/server/session";
import { LinkButton } from "@/ui/button";
import { PageHeader } from "@/ui/display";

export async function generateMetadata(): Promise<Metadata> {
	return { title: (await GetT())("Your data") };
}

export default async function DataPage() {
	const [, T] = await Promise.all([RequirePageViewer(), GetT()]);
	return (
		<div className="max-w-2xl">
			<PageHeader Title={T("Your data")} Back={{ Href: "/settings", Label: T("Settings") }} />
			<Section Title={T("Download a copy")} Text={T("One file with everything we keep about you: your profile, posts, comments, messages you sent, listings, event answers, bookings, votes, sign-ins, and more. It is in JSON, a format other services can read. Photos are links that work while you are signed in, so save them before you delete your account.")}><ExportButton /></Section>
			<Section Title={T("Delete your account")} Text={T("Removes your profile, posts, and photos for good. We show you exactly what happens first.")}><LinkButton href="/settings/delete">{T("See what will be deleted")}</LinkButton></Section>
		</div>
	);
}
