import type { ReactNode } from "react";

import { LoadManaged } from "@/features/community/load";
import { ManageNav } from "@/features/community/manage-nav";
import { GetT } from "@/server/i18n";
import { CountWaiting } from "@/server/services/community-analytics";
import { BackLink } from "@/ui/display";

export default async function ManageLayout(Props: { params: Promise<{ Slug: string }>; children: ReactNode }) {
	const [{ Slug }, T] = await Promise.all([Props.params, GetT()]);
	const { Viewer, Community } = await LoadManaged(Slug);
	const Waiting = await CountWaiting(Viewer, Community.Id);
	return (
		<div data-accent="green" className="grid grid-cols-[minmax(0,1fr)] gap-x-9 lg:grid-cols-[176px_minmax(0,1fr)]">
			<div className="print:hidden lg:col-span-2"><BackLink Href={`/c/${Slug}`} Label={Community.Name} /></div>
			<div className="mb-6 print:hidden lg:mt-1 lg:mb-0"><ManageNav Slug={Slug} CommunityId={Community.Id} IsAdmin={Community.IsAdmin} Requests={Waiting.Requests} Moderation={Waiting.Moderation} /></div>
			<div className="min-w-0">{Props.children}</div>
		</div>
	);
}
