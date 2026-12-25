import { UsersRound } from "lucide-react";
import type { Metadata } from "next";

import { HelpForm } from "@/features/market/help-form";
import { First, LoadWriterScope } from "@/features/market/load";
import { GetT } from "@/server/i18n";
import { LinkButton } from "@/ui/button";
import { Empty, PageHeader } from "@/ui/display";

export async function generateMetadata(): Promise<Metadata> {
	return { title: (await GetT())("Ask for or offer help") };
}

export default async function NewHelpPage(Props: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
	const Query = await Props.searchParams;
	const [Scope, T] = await Promise.all([LoadWriterScope(Query.community), GetT()]);
	return (
		<>
			<PageHeader Title={T("Ask for or offer help")} Back={{ Href: "/help", Label: T("Help") }} />
			{Scope.CommunityId ? <HelpForm Communities={Scope.Communities} CommunityId={Scope.CommunityId} Direction={First(Query.kind) === "offer" ? "offer" : "request"} /> : <Empty Icon={<UsersRound />} Title={T("Join a community first")} Text={T("Requests are shared with the neighbors in your community.")} Action={<LinkButton href="/communities" Kind="primary">{T("Find or start a community")}</LinkButton>} />}
		</>
	);
}
