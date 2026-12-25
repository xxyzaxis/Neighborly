import { Landmark, UsersRound } from "lucide-react";
import type { Metadata } from "next";

import { IssueForm } from "@/features/market/issue-form";
import { LoadWriterScope } from "@/features/market/load";
import { GetT } from "@/server/i18n";
import { GetScope } from "@/server/permissions";
import { LinkButton } from "@/ui/button";
import { Empty, Notice, PageHeader } from "@/ui/display";

export async function generateMetadata(): Promise<Metadata> {
	return { title: (await GetT())("Report an issue") };
}

export default async function NewIssuePage(Props: { searchParams: Promise<{ community?: string | string[] }> }) {
	const { community: Wanted } = await Props.searchParams;
	const [Loaded, T] = await Promise.all([LoadWriterScope(Wanted), GetT()]);
	const Scope = await GetScope(Loaded.Viewer.Id);
	const Centers = Object.fromEntries(Scope.Communities.flatMap((Community) => (Community.Lat === null || Community.Lng === null ? [] : [[Community.Id, { Lat: Community.Lat, Lng: Community.Lng }]])));
	return (
		<>
			<PageHeader Title={T("Report an issue")} Back={{ Href: "/issues", Label: T("Reported issues") }} />
			<Notice Tone="sky" Icon={<Landmark />} Title={T("Your community sees this, not the city")} className="mb-6">{T("Neighborly has no official link to authorities. Your administrators review the report and write down when and to whom they forward it. If someone is in danger, call 112.")}</Notice>
			{Loaded.CommunityId ? <IssueForm Communities={Loaded.Communities} CommunityId={Loaded.CommunityId} Centers={Centers} /> : <Empty Icon={<UsersRound />} Title={T("Join a community first")} Text={T("Reports are shared with the neighbors in your community.")} Action={<LinkButton href="/communities" Kind="primary">{T("Find or start a community")}</LinkButton>} />}
		</>
	);
}
