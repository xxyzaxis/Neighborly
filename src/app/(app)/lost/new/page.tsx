import { UsersRound } from "lucide-react";
import type { Metadata } from "next";

import { First, LoadWriterScope } from "@/features/market/load";
import { LostForm } from "@/features/market/lost-form";
import { GetT } from "@/server/i18n";
import { LinkButton } from "@/ui/button";
import { Empty, PageHeader } from "@/ui/display";

export async function generateMetadata(): Promise<Metadata> {
	return { title: (await GetT())("Lost or found") };
}

export default async function NewLostPage(Props: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
	const Query = await Props.searchParams;
	const [Scope, T] = await Promise.all([LoadWriterScope(Query.community), GetT()]);
	return (
		<>
			<PageHeader Title={T("Lost or found")} Back={{ Href: "/lost", Label: T("Lost & found") }} />
			{Scope.CommunityId ? <LostForm Communities={Scope.Communities} CommunityId={Scope.CommunityId} Kind={First(Query.kind) === "found" ? "found" : "lost"} Subject={First(Query.subject) === "item" ? "item" : "pet"} /> : <Empty Icon={<UsersRound />} Title={T("Join a community first")} Text={T("Posts are shared with the neighbors in your community.")} Action={<LinkButton href="/communities" Kind="primary">{T("Find or start a community")}</LinkButton>} />}
		</>
	);
}
