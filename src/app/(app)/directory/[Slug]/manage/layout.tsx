import type { ReactNode } from "react";

import { LoadOwned } from "@/features/business/load";
import { ManageTabs } from "@/features/business/manage-tabs";
import { ShareButton } from "@/features/events/event-menus";
import { LinkButton } from "@/ui/button";
import { Badge, Notice, PageHeader } from "@/ui/display";
import { FormatDate } from "@/ui/time";

export default async function ManageLayout(Props: { params: Promise<{ Slug: string }>; children: ReactNode }) {
	const { T, Business } = await LoadOwned(Props.params);
	return (
		<>
			<PageHeader className="mb-3" Title={<>{Business.Name}{Business.Plan === "business_pro" && <Badge Tone="brand" className="ml-2 align-middle">{Business.PilotUntil ? T("Pilot, free until {date}", { date: FormatDate(Business.PilotUntil, T.Language, { dateStyle: "long" }) }) : T("Business Pro")}</Badge>}</>} Description={T("Neighbors find it in the directory. Anyone with the link can open the public page.")} Actions={<><ShareButton Title={Business.Name} Path={`/b/${Business.Slug}`} IsPublic CommunityName="" /><LinkButton href={`/b/${Business.Slug}`}>{T("Public page")}</LinkButton><LinkButton href={`/directory/${Business.Slug}`}>{T("View page")}</LinkButton></>} />
			<ManageTabs Slug={Business.Slug} />
			{!Business.HasPlace && <Notice Tone="amber" className="mb-5" Title={T("Where is the business?")} Action={<LinkButton Size="sm" href={`/directory/${Business.Slug}/manage/details`}>{T("Choose the place")}</LinkButton>}>{T("Without a town or neighborhood, people nearby find it only at the end of the list.")}</Notice>}
			{Props.children}
		</>
	);
}
