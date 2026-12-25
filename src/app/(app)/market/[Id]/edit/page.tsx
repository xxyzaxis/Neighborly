import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";

import { ListingForm } from "@/features/market/listing-form";
import { OrNotFound } from "@/features/market/load";
import { GetT } from "@/server/i18n";
import { GetListing } from "@/server/services/listings";
import { RequirePageViewer } from "@/server/session";
import { PageHeader } from "@/ui/display";

export async function generateMetadata(): Promise<Metadata> {
	return { title: (await GetT())("Edit listing") };
}

export default async function EditListingPage(Props: { params: Promise<{ Id: string }> }) {
	const [{ Id }, Viewer, T] = await Promise.all([Props.params, RequirePageViewer(), GetT()]);
	const Listing = await OrNotFound(GetListing(Viewer, Id));
	if (!Listing.IsMine) notFound();
	if (Listing.IsLeft) redirect(`/market/${Id}`);
	const Draft = { Id, Type: Listing.Type, Title: Listing.Title, Description: Listing.Description, PriceCents: Listing.PriceCents, PriceNote: Listing.PriceNote, Category: Listing.Category, Condition: Listing.Condition, Area: Listing.Area, Availability: Listing.Availability, MediaIds: Listing.Images.map((Image) => Image.Id) };
	return (
		<>
			<PageHeader Title={T("Edit listing")} Back={{ Href: `/market/${Id}`, Label: T("Back to the listing") }} />
			<ListingForm Communities={[]} CommunityId={Listing.CommunityId} Type={Listing.Type} Listing={Draft} />
		</>
	);
}
