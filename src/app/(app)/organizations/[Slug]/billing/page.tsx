import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { BillingPanel } from "@/features/billing/panel";
import { AppError } from "@/server/errors";
import { GetT } from "@/server/i18n";
import { RequireOrganization } from "@/server/services/organizations";
import { RequirePageViewer } from "@/server/session";
import { PageHeader } from "@/ui/display";

export async function generateMetadata(): Promise<Metadata> {
	return { title: (await GetT())("Billing") };
}

export default async function OrganizationBillingPage(Props: { params: Promise<{ Slug: string }>; searchParams: Promise<{ checkout?: string }> }) {
	const [Viewer, T, { Slug }, Search] = await Promise.all([RequirePageViewer(), GetT(), Props.params, Props.searchParams]);
	const { Organization } = await RequireOrganization(Viewer, Slug, "admin").catch((Caught) => {
		if (Caught instanceof AppError) notFound();
		throw Caught;
	});
	return <BillingPanel Viewer={Viewer} Target={{ Kind: "organization", Id: Organization.Id }} IsReturning={Search.checkout === "done"} Header={<PageHeader Back={{ Href: `/organizations/${Slug}`, Label: Organization.Name }} Title={T("Billing")} Description={T("One plan covers every community linked to the organization.")} />} />;
}
