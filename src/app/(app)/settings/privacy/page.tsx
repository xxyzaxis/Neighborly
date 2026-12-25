import type { Metadata } from "next";
import Link from "next/link";

import { PrivacyForm, Section } from "@/features/account/settings";
import { GetT } from "@/server/i18n";
import { GetPrivacy } from "@/server/services/profiles";
import { RequirePageViewer } from "@/server/session";
import { PageHeader } from "@/ui/display";

export async function generateMetadata(): Promise<Metadata> {
	return { title: (await GetT())("Privacy") };
}

export default async function PrivacyPage() {
	const [Viewer, T] = await Promise.all([RequirePageViewer(), GetT()]);
	const Shortcut = (Label: string, Href: string) => <li><Link href={Href} className="inline-flex min-h-9 items-center font-medium text-brand-ink underline underline-offset-2 pointer-coarse:min-h-11">{Label}</Link></li>;
	return (
		<div className="max-w-2xl">
			<PageHeader Title={T("Privacy")} Back={{ Href: "/settings", Label: T("Settings") }} />
			<PrivacyForm Initial={await GetPrivacy(Viewer)} />
			<Section Title={T("More")} className="first:border-t first:pt-7"><ul>{Shortcut(T("Blocked and muted people"), "/settings/blocked")}{Shortcut(T("Your data"), "/settings/data")}{Shortcut(T("Privacy policy"), "/privacy")}</ul></Section>
		</div>
	);
}
