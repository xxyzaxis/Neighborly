import { UsersRound } from "lucide-react";
import type { Metadata } from "next";

import { ListingForm } from "@/features/market/listing-form";
import { First, LoadWriterScope } from "@/features/market/load";
import { ListingTypes } from "@/lib/catalog";
import { GetT } from "@/server/i18n";
import { LinkButton } from "@/ui/button";
import { Empty, PageHeader } from "@/ui/display";

export async function generateMetadata(): Promise<Metadata> {
	return { title: (await GetT())("New listing") };
}

export default async function NewListingPage(Props: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
	const Query = await Props.searchParams;
	const [Scope, T] = await Promise.all([LoadWriterScope(Query.community), GetT()]);
	const Asked = First(Query.type);
	const Type = Asked && Object.hasOwn(ListingTypes, Asked) ? (Asked as keyof typeof ListingTypes) : "sale";
	return (
		<>
			<PageHeader Title={T("New listing")} Back={{ Href: "/market", Label: T("Marketplace") }} />
			{Scope.CommunityId ? <ListingForm Communities={Scope.Communities} CommunityId={Scope.CommunityId} Type={Type} /> : <Empty Icon={<UsersRound />} Title={T("Join a community first")} Text={T("Listings are shared with the neighbors in your community.")} Action={<LinkButton href="/communities" Kind="primary">{T("Find or start a community")}</LinkButton>} />}
		</>
	);
}
