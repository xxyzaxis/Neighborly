import type { ReactNode } from "react";

import { LoadOwned } from "@/features/business/load";
import { ManageTabs } from "@/features/business/manage-tabs";
import { LinkButton } from "@/ui/button";
import { Badge, PageHeader } from "@/ui/display";

export default async function ManageLayout(Props: { params: Promise<{ Slug: string }>; children: ReactNode }) {
	const { T, Business } = await LoadOwned(Props.params);
	return (
		<>
			<PageHeader className="mb-3" Title={<>{Business.Name}{Business.Plan === "business_pro" && <Badge Tone="brand" className="ml-2 align-middle">{T("Business Pro")}</Badge>}</>} Description={T("Manage how neighbors see your business.")} Actions={<LinkButton href={`/directory/${Business.Slug}`}>{T("View page")}</LinkButton>} />
			<ManageTabs Slug={Business.Slug} />
			{Props.children}
		</>
	);
}
