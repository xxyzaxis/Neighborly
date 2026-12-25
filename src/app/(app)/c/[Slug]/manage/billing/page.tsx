import { and, eq, isNull } from "drizzle-orm";
import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { BillingPanel } from "@/features/billing/panel";
import { Db, Tables } from "@/server/db";
import { GetT } from "@/server/i18n";
import { RequirePageViewer } from "@/server/session";
import { PageHeader } from "@/ui/display";

export async function generateMetadata(): Promise<Metadata> {
	return { title: (await GetT())("Billing") };
}

export default async function CommunityBillingPage(Props: { params: Promise<{ Slug: string }>; searchParams: Promise<{ checkout?: string }> }) {
	const [Viewer, T, { Slug }, Search] = await Promise.all([RequirePageViewer(), GetT(), Props.params, Props.searchParams]);
	const [Community] = await Db.select({ Id: Tables.Communities.Id, Name: Tables.Communities.Name }).from(Tables.Communities).where(and(eq(Tables.Communities.Slug, Slug), isNull(Tables.Communities.DeletedAt)));
	if (!Community) notFound();
	return <BillingPanel Viewer={Viewer} Target={{ Kind: "community", Id: Community.Id }} IsReturning={Search.checkout === "done"} Header={<PageHeader Title={T("Billing")} Description={T("The everyday community stays free. Paid plans add tools for the people who run it.")} />} />;
}
