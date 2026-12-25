import type { Metadata } from "next";

import { LoadProfile } from "@/features/business/load";
import { BusinessProfileView } from "@/features/business/profile";
import { GetBusiness } from "@/server/services/businesses";
import { RequirePageViewer } from "@/server/session";

export async function generateMetadata(Props: { params: Promise<{ Slug: string }> }): Promise<Metadata> {
	return { title: (await GetBusiness((await Props.params).Slug))?.Name };
}

export default async function BusinessPage(Props: { params: Promise<{ Slug: string }>; searchParams: Promise<{ reviews?: string }> }) {
	const Viewer = await RequirePageViewer();
	return <BusinessProfileView {...await LoadProfile((await Props.params).Slug, Viewer, (await Props.searchParams).reviews)} />;
}
