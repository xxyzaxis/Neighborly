import { Download } from "lucide-react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { LoadManaged } from "@/features/community/load";
import { CommunitySettings, OwnerTools } from "@/features/community/settings-forms";
import { UpgradeNote } from "@/features/community/upgrade-note";
import { GetT } from "@/server/i18n";
import { GetSettings } from "@/server/services/communities";
import { ButtonClass } from "@/ui/button";
import { PageHeader } from "@/ui/display";

type PageProps = { params: Promise<{ Slug: string }> };

export async function generateMetadata(Props: PageProps): Promise<Metadata> {
	return { title: `${(await GetT())("Settings")}, ${(await LoadManaged((await Props.params).Slug)).Community.Name}` };
}

export default async function CommunitySettingsPage(Props: PageProps) {
	const [{ Slug }, T] = await Promise.all([Props.params, GetT()]);
	const { Viewer, Community } = await LoadManaged(Slug);
	if (!Community.IsAdmin) notFound();
	const Settings = await GetSettings(Viewer, Community.Id);
	const Exports = [{ Kind: "members", Label: T("Members") }, { Kind: "announcements", Label: T("Announcements") }, { Kind: "activity", Label: T("Weekly activity") }, { Kind: "audit", Label: T("Activity log") }];
	return (
		<>
			<PageHeader Title={T("Settings")} className="mb-7" />
			<CommunitySettings Settings={Settings} />
			{!Settings.HasBranding && <UpgradeNote Slug={Slug} Title={T("Make it look like yours")} Text={T("With Community Pro you can add a cover photo, an accent color, and shortcuts to links your members need.")} />}
			<section aria-labelledby="exports" className="grid gap-x-10 gap-y-4 border-t border-line py-7 xl:grid-cols-[13rem_minmax(0,1fr)]">
				<div><h2 id="exports" className="text-base">{T("Exports")}</h2><p className="mt-1 text-sm text-muted">{T("CSV files for your records. They never contain email addresses.")}</p></div>
				{Community.Entitlements.Exports ? <div className="flex flex-wrap items-start gap-2">{Exports.map((Item) => <a key={Item.Kind} href={`/c/${Slug}/manage/export/${Item.Kind}`} download className={ButtonClass({})}><Download aria-hidden />{Item.Label}</a>)}</div> : <p className="text-sm text-muted">{T("Exports are part of Community Pro. Every member can always download their own data in their settings.")}</p>}
			</section>
			{Settings.IsOwner && <OwnerTools CommunityId={Community.Id} Name={Community.Name} Organization={Settings.Organization} />}
		</>
	);
}
