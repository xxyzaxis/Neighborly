import { and, eq, isNull } from "drizzle-orm";
import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { BillingPanel } from "@/features/billing/panel";
import { Db, Tables } from "@/server/db";
import { GetT } from "@/server/i18n";
import { RequirePageViewer } from "@/server/session";

export async function generateMetadata(): Promise<Metadata> {
	return { title: (await GetT())("Billing") };
}

export default async function BusinessBillingPage(Props: { params: Promise<{ Slug: string }>; searchParams: Promise<{ checkout?: string }> }) {
	const [Viewer, T, { Slug }, Search] = await Promise.all([RequirePageViewer(), GetT(), Props.params, Props.searchParams]);
	const [Business] = await Db.select({ Id: Tables.Businesses.Id, Name: Tables.Businesses.Name }).from(Tables.Businesses).where(and(eq(Tables.Businesses.Slug, Slug), isNull(Tables.Businesses.RemovedAt)));
	if (!Business) notFound();
	return <BillingPanel Viewer={Viewer} Target={{ Kind: "business", Id: Business.Id }} IsReturning={Search.checkout === "done"} Header={<p className="mt-5 mb-6 text-muted">{T("Your listing is free. A plan never changes your reviews or their order.")}</p>} />;
}
